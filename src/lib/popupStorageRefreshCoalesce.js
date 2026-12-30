/**
 * popup / inline のコメント再描画スケジューラ。
 *
 * 旧実装は「550ms のデバウンス + 2200ms の最大待機」で、コメントが連打される
 * 配信（バースト）下では setTimeout が都度リセットされるため、結果として
 * 再描画が最大で 2.2 秒単位でしか走らず、コメント数の見た目が飛び飛びに更新
 * される "スムーズに撮れてない" 体感になっていた（バグ #4）。
 *
 * 新実装は「先行 + 末尾のスロットル」に切り替える:
 *   - 先行（leading）  : 直近 paint から throttleMs 以上経っていれば即時描画
 *   - 末尾（trailing） : 抑制中の変更は lastPaintAt + throttleMs で一度だけ描画
 *
 * これによりバースト中でも throttleMs 周期で描画が走り、コメント数の見た目が
 * 滑らかに追従する。デバウンスと違い trailing タイマーは延長されないため、
 * 連打中でも必ず throttleMs 以内に再描画が行われる。
 *
 * 副作用（setTimeout / Date.now）は deps で差し替え可能にしてユニットテスト
 * できるようにしている（persistThrottle と同じ設計方針）。
 *
 * @typedef {Object} CoalesceDeps
 * @property {() => number} now
 * @property {(fn: () => void, ms: number) => unknown} setTimer
 * @property {(id: unknown) => void} clearTimer
 *
 * @typedef {Object} ScheduleContext
 * @property {boolean} allHighFreq 変更キーがすべて高頻度キーだけか
 * @property {boolean} initialDone 初回 refresh 完了後か
 * @property {boolean} [allSlow] 変更キーがすべて「遅い側(slowThrottleMs に1回で足りる)」キーだけか(設計V3b)
 *
 * @param {{
 *   throttleMs?: number,
 *   slowThrottleMs?: number,
 *   maxAdaptiveMs?: number,
 *   minIntervalMs?: () => number,
 *   deps?: Partial<CoalesceDeps>
 * }} [opts]
 */
export function createCoalescedRefreshScheduler(opts = {}) {
  const throttleMs = Number.isFinite(opts.throttleMs)
    ? Math.max(0, /** @type {number} */ (opts.throttleMs))
    : 450;
  const slowThrottleMs = Number.isFinite(opts.slowThrottleMs)
    ? Math.max(0, /** @type {number} */ (opts.slowThrottleMs))
    : 3000;
  const nowFn = opts.deps?.now || (() => Date.now());
  /** @type {(fn: () => void, ms: number) => unknown} */
  const setT = opts.deps?.setTimer || ((fn, ms) => setTimeout(fn, ms));
  /** @type {(id: unknown) => void} */
  const clearT = opts.deps?.clearTimer || ((id) => clearTimeout(/** @type {any} */ (id)));

  // 0.1.1957: 描き直しが重いとき(行が数千ある配信・遅い PC)は、間隔を描き直しの時間の COST_FACTOR 倍まで広げる。
  //   PC 実測(Kick 9,000行): 1回約300ms の描き直しが 450ms ごとに走り、横の欄の空き時間が60秒中0.1〜0.5秒しかなかった。
  //   軽いとき(既定の配信)は throttleMs のまま=挙動は変わらない。上限 maxAdaptiveMs。
  const COST_FACTOR = 3;
  const maxAdaptiveMs = Number.isFinite(opts.maxAdaptiveMs)
    ? Math.max(0, /** @type {number} */ (opts.maxAdaptiveMs))
    : 1500;
  /** 描き直し1回の時間のならし(ms)。0 = まだ測っていない */
  let paintCostEma = 0;
  // ★v0.1.1985: 描く時間だけでなく、描き直し1回まるごと(読む・整える・描く)の時間も見る。
  //   8万行の配信では描くのは1回3秒でも、まるごとでは12秒かかり、「描く時間の3倍」の間隔(9秒)より長いので
  //   終わった直後に次が始まっていた(手元の計測・CPU 4倍遅く・生放送のまね: 空き時間 3%)。
  //   まるごとの時間は CYCLE_MIN_COST_MS 以上のときだけ数える(普通の配信の 450ms の間隔は変えない)。
  const CYCLE_MIN_COST_MS = 1000;
  /** 描き直し1回まるごとの時間のならし(ms)。0 = 軽い/まだ測っていない */
  let cycleCostEma = 0;
  // ★v0.1.2226: 外から渡す「いまの最短間隔」(横の欄は renderCadence.js の共通の決まり=文書の心拍が詰まり気味なら 400/800ms)。
  //   渡さないとき・読めないときは 0 = 今までと同じ。maxAdaptiveMs と同じく上限で頭打ち。
  const minIntervalFn = typeof opts.minIntervalMs === 'function' ? opts.minIntervalMs : null;
  const externalMinMs = () => {
    if (!minIntervalFn) return 0;
    try {
      const v = Number(minIntervalFn());
      return Number.isFinite(v) && v > 0 ? Math.min(maxAdaptiveMs, v) : 0;
    } catch {
      return 0;
    }
  };
  const highFreqMs = () => Math.max(throttleMs, externalMinMs(), Math.min(maxAdaptiveMs, Math.round(Math.max(paintCostEma, cycleCostEma) * COST_FACTOR)));

  // 未描画状態は「十分昔に描画した」と等価に扱い、初回の先行描画を必ず通す。
  let lastPaintAt = Number.NEGATIVE_INFINITY;
  /** @type {unknown} */
  let trailingTimer = null;

  function clearTrailing() {
    if (trailingTimer != null) {
      clearT(trailingTimer);
      trailingTimer = null;
    }
  }

  /**
   * @param {ScheduleContext} ctx
   * @param {() => void} runRefresh
   */
  function schedule(ctx, runRefresh) {
    if (!ctx.initialDone) {
      // 初回描画はあらゆる抑制を無視して即時反映する
      clearTrailing();
      runRefresh();
      lastPaintAt = nowFn();
      return;
    }
    // ★設計V3b: 遅い側のキーだけの変更は、高頻度側より長い間隔(既定 3 秒)で先行＋末尾のスロットル。
    const effectiveMs = ctx.allSlow === true && !ctx.allHighFreq ? slowThrottleMs : highFreqMs();
    if (!ctx.allHighFreq && ctx.allSlow !== true) {
      // 非高頻度の変更（例: 設定トグル）は遅延させない
      clearTrailing();
      runRefresh();
      lastPaintAt = nowFn();
      return;
    }
    // 高頻度キー（nls_comments_* 等）: 先行＋末尾のスロットル
    const now = nowFn();
    const sinceLast = now - lastPaintAt;
    if (sinceLast >= effectiveMs) {
      clearTrailing();
      runRefresh();
      lastPaintAt = nowFn();
      return;
    }
    // 直近に既に paint 済み: trailing を一度だけ積む（デバウンスのように延長しない）
    if (trailingTimer == null) {
      const delay = Math.max(0, effectiveMs - sinceLast);
      const effNow = () => (ctx.allSlow === true && !ctx.allHighFreq ? slowThrottleMs : highFreqMs());
      const fire = () => {
        trailingTimer = null;
        // v0.1.1985: 待っている間に重い1回が終わって間隔が延びていたら、残りを待ち直す(終わった直後に始めない)
        const remain = effNow() - (nowFn() - lastPaintAt);
        if (remain > 5) {
          trailingTimer = setT(fire, remain);
          return;
        }
        runRefresh();
        lastPaintAt = nowFn();
      };
      trailingTimer = setT(fire, delay);
    }
  }

  function cancel() {
    clearTrailing();
  }

  /**
   * comment-post-speed-DESIGN.md §B-1: 自コメ送信/revert 直後の「押下直後の即時再描画」専用
   * バイパス。通常の throttleMs(450ms 既定)を無視して即時 runRefresh() を実行する。
   *
   * 【担う責務】
   *   - ユーザー自身の送信/revert 操作を起点とする refresh の前倒し実行(スロットル無視)。
   *   - floorMs(既定150ms)による即時パス同士の最小間隔保証(連打・音声自動送信の暴発防止)。
   *   - 実行時の lastPaintAt 更新(直後に来る通常 schedule の leading 判定を trailing に畳み、
   *     1送信で refresh 2連発になるのを防ぐ)。
   *
   * 【担わない責務】
   *   - schedule() の既定挙動(throttleMs・trailing)には一切影響しない(既存テスト無変更)。
   *
   * ★注意: 高頻度キー(NDGR由来)のバイパスにこの関数を流用してはならない。発火源は
   *   人間の送信操作のみを想定(呼び出し頻度がイベント流量に比例しない前提)。
   *
   * @param {() => void} runRefresh
   * @param {{ floorMs?: number }} [opts] floorMs 既定150ms
   * @returns {boolean} 実行したら true。floor 内でスキップしたら false(既存の trailing 予約に委ねる)。
   */
  function scheduleImmediate(runRefresh, opts = {}) {
    const floorMs = Number.isFinite(opts.floorMs) ? Math.max(0, /** @type {number} */ (opts.floorMs)) : 150;
    const now = nowFn();
    if (now - lastPaintAt < floorMs) return false;
    clearTrailing();
    runRefresh();
    lastPaintAt = nowFn();
    return true;
  }

  /**
   * 描き直し1回にかかった時間を知らせる(重いときだけ間隔を広げるため)。
   * @param {number} ms
   */
  function notePaintCost(ms) {
    const v = Number(ms);
    if (!Number.isFinite(v) || v < 0) return;
    paintCostEma = paintCostEma === 0 ? v : paintCostEma * 0.7 + v * 0.3;
  }

  /**
   * 描き直し1回まるごと(読む・整える・描く)が終わった。重かったら、次までの間隔を「終わった時刻」から数え直す。
   * @param {number} ms かかった時間
   */
  function noteCycleCost(ms) {
    const v = Number(ms);
    if (!Number.isFinite(v) || v < 0) return;
    if (v < CYCLE_MIN_COST_MS) {
      cycleCostEma = 0;
      return;
    }
    cycleCostEma = cycleCostEma === 0 ? v : cycleCostEma * 0.7 + v * 0.3;
    if (Number.isFinite(lastPaintAt)) lastPaintAt = nowFn();
  }

  return {
    schedule,
    scheduleImmediate,
    cancel,
    notePaintCost,
    noteCycleCost,
    /** 直近 ms のあいだに描き直したか、もうすぐ描き直す予約があるか(0 なら常に false) @param {number} ms */
    ranWithin: (ms) => ms > 0 && (trailingTimer != null || nowFn() - lastPaintAt < ms),
    /** 読み取り専用: いまの高頻度キーの間隔(ms・計器とテスト用) */
    highFreqIntervalMs: highFreqMs,
    /** 読み取り専用: 最後に runRefresh が呼ばれた時刻（テスト用） */
    lastPaintAtForTest: () => lastPaintAt
  };
}
