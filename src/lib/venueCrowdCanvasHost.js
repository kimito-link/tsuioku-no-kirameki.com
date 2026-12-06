/**
 * 【層】L2 配線層(Worker を持つ・chrome.* には触れない。Worker の作り方は deps で注入)
 * 【この箱に入るもの】会場の群衆 canvas を「別スレッド(OffscreenCanvas の Worker)で描くか、今のスレッドで描くか」の窓口
 * 【この箱に入らないもの】群衆の描き方(crowdRasterizer.js)・いつ描くか(venueBar.js の crowdMotion)
 * 【書けるstorageキー】なし
 * 【正本宣言】群衆 canvas の寸法と描き先の切り替えはこのファイルのみ
 *
 * venueCrowdCanvasHost.js — 2026-12-06 遅い PC
 *
 * ■ なぜ
 *   会場と隠れた横の欄は同じ拡張プロセスの1本のスレッドを取り合う(4倍遅い条件で群衆の絵だけで 45秒に約1秒)。
 *   群衆の絵は canvas の 2D 描画だけなので、OffscreenCanvas に渡せば別のコアで描ける(GPU 頼みではない)。
 *
 * ■ 守ること
 *   - Worker が「描ける」と返事するまで canvas を渡さない。渡す前に壊れたら、今のスレッドで描き続ける(見た目を失わない)。
 *   - 返事を待つ間は今のスレッドでも描かない(一度でも getContext すると transferControlToOffscreen が例外になる)。
 *     最新の1枚だけ取っておき、渡したら Worker に、壊れた/1.5秒返事が無ければ今のスレッドで描く。
 *   - 渡した後は canvas.width を直接書けない(例外)ので、寸法は必ず setSize を通す。
 *   - 描く頼みは1枚ずつ: 返事待ちの間に来た頼みは最新の1つだけ残す(Worker に列を積まない)。
 *     返事が 1 秒来なければ待たずに次を送る(固まった Worker で群衆が止まりっぱなしにしない)。
 *   - Worker も OffscreenCanvas も無い環境(試験・古いブラウザ・content script)は今のスレッドで描く=従来どおり。
 *
 * @module venueCrowdCanvasHost
 */

export const VENUE_CROWD_WORKER_ACK_STALE_MS = 1000;
export const VENUE_CROWD_WORKER_READY_WAIT_MS = 1500;

/**
 * @typedef {{ timeMs?: number, heatLevel?: number } | null} CrowdAnim
 * @param {{
 *   canvas: any,
 *   width: number,
 *   height: number,
 *   draw: (canvas: any, count: number, seed: number, anim: CrowdAnim) => void,
 *   makeWorker?: (() => any) | null,
 *   now?: () => number,
 *   setTimer?: (fn: () => void, ms: number) => any,
 * }} deps
 */
export function createVenueCrowdCanvasHost(deps) {
  const { canvas, draw } = deps;
  const now = deps.now || (() => Date.now());
  let w = deps.width;
  let h = deps.height;
  /** @type {any} */
  let worker = null;
  let offloaded = false;
  let waitingReady = false;
  let dead = false;
  let busy = false;
  let busySince = 0;
  /** @type {{ count: number, seed: number, anim: CrowdAnim } | null} */
  let pending = null;

  const giveUp = () => {
    dead = true;
    const job = pending;
    pending = null;
    if (worker && !offloaded) {
      try { worker.terminate(); } catch { /* noop */ }
      worker = null;
    }
    if (waitingReady) {
      waitingReady = false;
      if (job && canvas) draw(canvas, job.count, job.seed, job.anim); // 待っている間の最新の1枚を今のスレッドで
    }
  };

  const send = (/** @type {{ count: number, seed: number, anim: CrowdAnim }} */ job) => {
    busy = true;
    busySince = now();
    try { worker.postMessage({ type: 'draw', count: job.count, seed: job.seed, anim: job.anim }); } catch { giveUp(); }
  };

  const onMessage = (/** @type {any} */ ev) => {
    const msg = ev && ev.data;
    if (!msg || dead) return;
    if (msg.type === 'ready' && !offloaded) {
      try {
        const off = canvas.transferControlToOffscreen();
        worker.postMessage({ type: 'init', canvas: off, width: w, height: h }, [off]);
        offloaded = true;
        waitingReady = false;
      } catch { giveUp(); return; }
      if (pending) { const job = pending; pending = null; send(job); }
      return;
    }
    if (msg.type === 'unsupported' && !offloaded) { giveUp(); return; }
    if (msg.type === 'drawn') {
      busy = false;
      if (pending) { const job = pending; pending = null; send(job); }
    }
  };

  if (typeof deps.makeWorker === 'function' && canvas && typeof canvas.transferControlToOffscreen === 'function') {
    try {
      worker = deps.makeWorker();
      if (worker) {
        worker.onmessage = onMessage;
        worker.onerror = () => giveUp();
        waitingReady = true;
        const setTimer = deps.setTimer || ((fn, ms) => setTimeout(fn, ms));
        setTimer(() => { if (waitingReady && !dead) giveUp(); }, VENUE_CROWD_WORKER_READY_WAIT_MS);
      }
    } catch { worker = null; }
  }

  return {
    /** 群衆を描く。別スレッドへ渡し済みなら頼むだけ、まだなら今のスレッドで描く。 */
    draw(/** @type {number} */ count, /** @type {number} */ seed, /** @type {CrowdAnim} */ anim) {
      const job = { count, seed, anim: anim ? { timeMs: anim.timeMs, heatLevel: anim.heatLevel } : null };
      if (waitingReady) { pending = job; return; }
      if (!offloaded) { if (canvas) draw(canvas, count, seed, anim); return; }
      if (dead) return; // 渡した後に Worker が壊れた=今のスレッドでは描けない(最後の絵のまま)
      if (busy && now() - busySince < VENUE_CROWD_WORKER_ACK_STALE_MS) { pending = job; return; }
      send(job);
    },
    /** 寸法を変える(0 でバックストアを解放)。同じ寸法なら何もしない(代入は canvas を消す副作用があるため)。 */
    setSize(/** @type {number} */ nw, /** @type {number} */ nh) {
      if (nw === w && nh === h) return;
      w = nw; h = nh;
      if (nw === 0) pending = null;
      if (offloaded) {
        if (dead) return;
        try { worker.postMessage({ type: 'size', width: nw, height: nh }); } catch { giveUp(); }
        return;
      }
      try { if (canvas) { canvas.width = nw; canvas.height = nh; } } catch { /* canvas 不在でも会場は止めない */ }
    },
    width: () => w,
    /** 状態速報・試験用 */
    snapshot: () => ({ offloaded, waitingReady, dead, pending: pending !== null, workerStarted: worker !== null }),
  };
}
