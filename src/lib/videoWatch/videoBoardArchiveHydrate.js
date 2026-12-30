// videoBoardArchiveHydrate.js — 会場(視聴ページの中・別窓)の動画の席を、横の欄と同じ記録の箱から戻す。
// v0.1.2329(りんく「動画の会場が 80 人で止まる」): 0.1.2320(#788)から、保存する動画のカードは 80 人までに小さくし、
//   残りは記録の箱(IndexedDB の vc: 鍵)にだけ置いている。横の欄は箱から戻して描き直していたが、会場はカードの 80 人だけを
//   読んでいたため、それ以上増えなかった。会場も同じ箱を同じ読み口(YT_READ_VIDEO_COMMENT_ARCHIVE)で読む。
//   新しい取得・タイマー・Observer は無い。会場が席の材料を聞いたときだけ読み、同じ中身なら読み直さない。
import { videoWatchCardArchiveKey } from './videoCommentArchive.js';
import { hydrateVideoWatchCardBehavior } from './videoWatchCardStorage.js';

/** 箱への書き込みがカードより遅れたとき、読み直すまでの間(ミリ秒) */
export const VIDEO_BOARD_ARCHIVE_REREAD_MS = 4000;
/** 読んだ後に箱が増えていないか、件数だけを数えるまでの間(ミリ秒)。行が多い動画は読み直しが重いので、行数に合わせて延ばす */
export const VIDEO_BOARD_ARCHIVE_RECOUNT_MS = 10_000;
/** 箱の返事をここまで待つ(ミリ秒)。過ぎたらカードの分(先頭 80 人)を先に出し、残りは次の読み取りで足す */
export const VIDEO_BOARD_ARCHIVE_WAIT_MS = 500;

/**
 * v0.1.2375: 同じ動画(記録の鍵)の席は減らさない。箱の読みが失敗した・空だった・前より少なかったときは、
 *   前に戻せた一番多い結果を使い続ける(Twitch 録画の会場が約 60 人へ落ちた報告。落ちる瞬間の再現はできていない)。
 *   鍵(動画)が変わったときだけ捨てる。持つのは 1 件だけ(メモリを増やさない)。
 * @returns {{ take: (key: string, behavior: any) => { key: string, behavior: any, rows: number } | null, peek: (key: string) => { key: string, behavior: any, rows: number } | null }}
 */
export function createVideoRosterKeeper() {
  /** @type {{ key: string, behavior: any, rows: number } | null} */
  let best = null;
  return {
    take(key, behavior) {
      if (best && best.key !== key) best = null;
      const n = behavior && Array.isArray(behavior.rows) ? behavior.rows.length : 0;
      if (n > 0 && (!best || n >= best.rows)) best = { key, behavior, rows: n };
      return best;
    },
    peek(key) {
      return best && best.key === key ? best : null;
    },
  };
}

/**
 * v0.1.2376(りんく 12-04「ニコ動の横の欄が会場より少ない」): 横の欄が箱を読んだ返事の扱い。
 *   箱の読みは長いと 45 秒かかり、その間に横の欄の見回りが次の描き直しを始めると、以前は返事を丸ごと捨てていた。
 *   そのため横の欄だけ名簿が古いまま(会場 309 人に対し横の欄 約 230 人)になっていた。
 *   返事が古い描き直しの分でも、同じ動画(鍵)なら控えには入れる。描くのは今の描き直しの分だけ
 *   (古い分は、次の描き直しが控えから多い方を塗る)。
 * @param {{ keeper: ReturnType<typeof createVideoRosterKeeper>, key: string, hydrated: any, held: any, stale: boolean }} a
 * @returns {any | null} 今描く behavior。描かなくてよいときは null
 */
export function videoRosterArchiveReply(a) {
  const h = a && a.hydrated;
  const kept = a.keeper.take(a.key, h && Array.isArray(h.rows) && h.rows.length ? h : null);
  if (a.stale || !kept || kept.rows <= 0 || kept === a.held) return null;
  return kept.behavior;
}

/** この件数までは間をあけずに読む。録画の読み込みで普段の大きさなら、前と同じ速さで人が増える */
export const VIDEO_ROSTER_PACE_FROM_ROWS = 3000;
/** 読み直しの間(ミリ秒)の上限 */
export const VIDEO_ROSTER_PACE_MAX_MS = 20_000;

/**
 * 横の欄が箱を読む順番。箱は毎回全部の行を読むので、件数の多い録画を読み込んでいる間に、カードが書かれるたびに読むと
 *   横の欄の返事が何秒も止まり、同じ所で動くマーケHTML の保存まで遅れる(2026-12-23 Kick 録画 2 万件で実測)。
 *   同じ動画の読みは重ねず、多いときは件数に合わせて間をあける(1 万件で 10 秒)。待つ間の分は最後の 1 回にまとめる。
 * @template T
 * @param {{ read: (job: T, done: (rows: number) => void) => void, now?: () => number, later?: (fn: () => void, ms: number) => void }} deps
 */
export function createArchiveReadPacer(deps) {
  const now = deps.now || (() => Date.now());
  const later = deps.later || ((/** @type {() => void} */ fn, /** @type {number} */ ms) => { setTimeout(fn, ms); });
  let slot = { key: '', busy: false, waiting: false, nextAt: 0, latest: /** @type {T | null} */ (null), dirty: false };
  /** @param {typeof slot} s */
  const run = (s) => {
    if (s !== slot || !s.dirty || s.busy || s.waiting) return;
    const wait = s.nextAt - now();
    if (wait > 0) {
      s.waiting = true;
      later(() => { s.waiting = false; run(s); }, wait);
      return;
    }
    s.busy = true;
    s.dirty = false;
    deps.read(/** @type {T} */ (s.latest), (rows) => {
      s.busy = false;
      s.nextAt = rows > VIDEO_ROSTER_PACE_FROM_ROWS ? now() + Math.min(rows, VIDEO_ROSTER_PACE_MAX_MS) : 0;
      run(s);
    });
  };
  return {
    /** @param {string} key @param {T} job 最後に頼まれた 1 つだけを覚える */
    request(key, job) {
      if (slot.key !== key) slot = { key, busy: false, waiting: false, nextAt: 0, latest: null, dirty: false };
      slot.latest = job;
      slot.dirty = true;
      run(slot);
    },
    /** 返事を塗る相手。読みの途中で描き直しが来ていれば、その新しい方 @param {string} key */
    latest: (key) => (slot.key === key ? slot.latest : null),
  };
}

/**
 * @param {{
 *   readArchive: (key: string) => Promise<any[] | null>,
 *   countArchive?: (key: string) => Promise<number>,
 *   now?: () => number,
 * }} deps
 * @returns {(wrap: any, toBoard: (card: any) => any) => Promise<any>}
 *   wrap: 動画のカードの包み、toBoard: カードから会場のボードを作る関数(videoBoardFromWatchCard)
 */
export function createVideoBoardArchiveHydrator(deps) {
  const now = typeof deps?.now === 'function' ? deps.now : () => Date.now();
  /** @type {{ memo: string, at: number, behavior: any, rows: number, retried: boolean, saved: number, countAt: number, grown: boolean } | null} */
  let last = null;
  const keeper = createVideoRosterKeeper();
  /** @type {{ key: string, done: Promise<void> } | null} 読みかけの箱。同じ動画では重ねて読まない */
  let reading = null;
  /** カードが変わらないまま保存だけ進むことがある。件数が増えていたら、次に聞かれたときに読み直す */
  const checkGrowth = (/** @type {string} */ key, /** @type {number} */ t) => {
    const seen = last;
    if (!deps.countArchive || !seen || seen.grown || t < seen.countAt) return;
    seen.countAt = t + Math.max(VIDEO_BOARD_ARCHIVE_RECOUNT_MS, Math.min(seen.saved, VIDEO_ROSTER_PACE_MAX_MS));
    void deps.countArchive(key).then((n) => {
      if (n > seen.saved) { seen.saved = n; seen.grown = true; }
    }, () => {});
  };
  return async (wrap, toBoard) => {
    const card = wrap && typeof wrap === 'object' ? wrap.card : null;
    const base = toBoard(card);
    if (!base || !card || !card.rosterInArchive) return base;
    const key = videoWatchCardArchiveKey(card, wrap);
    if (!key) return base;
    const baseRows = Array.isArray(card.behavior?.rows) ? card.behavior.rows.length : 0;
    const want = Number(card.rosterCount) > 0 ? Math.floor(Number(card.rosterCount)) : 0;
    const memo = `${key}|${want}|${baseRows}|${card.recordRevision || 0}|${card.rosterFaceCount || 0}`;
    const t = now();
    // 同じ中身なら読み直さない。箱の方が少なかったとき(書き込みがカードより遅れた)だけ、4 秒あけて 1 回だけ読み直す
    const fresh = last && last.memo === memo && !last.grown && (last.rows >= want || last.retried || t - last.at < VIDEO_BOARD_ARCHIVE_REREAD_MS);
    if (!fresh) {
      if (!reading || reading.key !== key) {
        const retried = !!last && last.memo === memo;
        const counted = retried && last ? last.saved : 0;
        const read = async () => {
          let rows = null;
          try { rows = await deps.readArchive(key); } catch { rows = null; }
          if (reading !== mine) return; // 待つ間に別の動画へ移った
          reading = null;
          const hydrated = Array.isArray(rows) && rows.length ? hydrateVideoWatchCardBehavior(card, rows) : null;
          const n = hydrated && Array.isArray(hydrated.rows) ? hydrated.rows.length : 0;
          // 箱の方が少ない(まだ書き終わっていない)ときはカードのまま。人数を減らさない
          // v0.1.2375: 読めなかった・少なかったときは、同じ動画で前に戻せた一番多い結果を使い続ける
          const kept = keeper.take(key, n > 0 ? hydrated : null);
          const keptRows = kept ? kept.rows : 0;
          last = { memo, at: t, behavior: kept && keptRows > baseRows ? kept.behavior : null, rows: Math.max(n, keptRows), retried,
            saved: Math.max(counted, Array.isArray(rows) ? rows.length : 0), countAt: t + VIDEO_BOARD_ARCHIVE_RECOUNT_MS, grown: false };
        };
        /** @type {{ key: string, done: Promise<void> }} */
        const mine = { key, done: Promise.resolve() };
        reading = mine;
        mine.done = read();
      }
      // 箱の読みは PC が重いと数秒かかる。待ちきると、その間は席が出ず応援者トップだけ別の集計の順で並ぶ(2026-12-22)
      const mineNow = reading;
      await Promise.race([mineNow.done, new Promise((r) => { setTimeout(r, VIDEO_BOARD_ARCHIVE_WAIT_MS); })]);
      if (reading === mineNow) {
        const kept = keeper.peek(key);
        return kept && kept.rows > baseRows ? toBoard({ ...card, behavior: { ...card.behavior, ...kept.behavior } }) || base : base;
      }
    }
    if (fresh) checkGrowth(key, t);
    if (!last || !last.behavior || last.rows <= baseRows) return base;
    return toBoard({ ...card, behavior: { ...card.behavior, ...last.behavior } }) || base;
  };
}

/**
 * 拡張の中(内容スクリプト・別窓)から、記録の箱の行を読む。読めなければ null。
 * @param {any} chromeApi
 * @returns {(key: string) => Promise<any[] | null>}
 */
export function readVideoArchiveViaRuntime(chromeApi) {
  return (key) => new Promise((resolve) => {
    const rt = chromeApi && chromeApi.runtime;
    if (!rt || typeof rt.sendMessage !== 'function') { resolve(null); return; }
    try {
      rt.sendMessage({ type: 'YT_READ_VIDEO_COMMENT_ARCHIVE', key }, (/** @type {any} */ res) => {
        void rt.lastError; // 受け手がいない(拡張の更新直後)ときの警告を出さない
        resolve(res && res.ok && Array.isArray(res.rows) ? res.rows : null);
      });
    } catch { resolve(null); }
  });
}

/**
 * 記録の箱の件数だけを聞く(行は受け取らない)。聞けなければ 0。
 * @param {any} chromeApi
 * @returns {(key: string) => Promise<number>}
 */
export function countVideoArchiveViaRuntime(chromeApi) {
  return async (key) => {
    const res = await chromeApi.runtime.sendMessage({ type: 'YT_COUNT_VIDEO_COMMENT_ARCHIVE', key });
    return Number(res?.count) || 0;
  };
}
