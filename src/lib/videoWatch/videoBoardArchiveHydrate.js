// videoBoardArchiveHydrate.js — 会場(視聴ページの中・別窓)の動画の席を、横の欄と同じ記録の箱から戻す。
// v0.1.2329(りんく「動画の会場が 80 人で止まる」): 0.1.2320(#788)から、保存する動画のカードは 80 人までに小さくし、
//   残りは記録の箱(IndexedDB の vc: 鍵)にだけ置いている。横の欄は箱から戻して描き直していたが、会場はカードの 80 人だけを
//   読んでいたため、それ以上増えなかった。会場も同じ箱を同じ読み口(YT_READ_VIDEO_COMMENT_ARCHIVE)で読む。
//   新しい取得・タイマー・Observer は無い。会場が席の材料を聞いたときだけ読み、同じ中身なら読み直さない。
import { videoWatchCardArchiveKey } from './videoCommentArchive.js';
import { hydrateVideoWatchCardBehavior } from './videoWatchCardStorage.js';

/** 箱への書き込みがカードより遅れたとき、読み直すまでの間(ミリ秒) */
export const VIDEO_BOARD_ARCHIVE_REREAD_MS = 4000;

/**
 * @param {{
 *   readArchive: (key: string) => Promise<any[] | null>,
 *   now?: () => number,
 * }} deps
 * @returns {(wrap: any, toBoard: (card: any) => any) => Promise<any>}
 *   wrap: 動画のカードの包み、toBoard: カードから会場のボードを作る関数(videoBoardFromWatchCard)
 */
export function createVideoBoardArchiveHydrator(deps) {
  const now = typeof deps?.now === 'function' ? deps.now : () => Date.now();
  /** @type {{ memo: string, at: number, behavior: any, rows: number, retried: boolean } | null} */
  let last = null;
  return async (wrap, toBoard) => {
    const card = wrap && typeof wrap === 'object' ? wrap.card : null;
    const base = toBoard(card);
    if (!base || !card || !card.rosterInArchive) return base;
    const key = videoWatchCardArchiveKey(card, wrap);
    if (!key) return base;
    const baseRows = Array.isArray(card.behavior?.rows) ? card.behavior.rows.length : 0;
    const want = Number(card.rosterCount) > 0 ? Math.floor(Number(card.rosterCount)) : 0;
    const memo = `${key}|${want}|${baseRows}|${card.recordRevision || 0}`;
    const t = now();
    // 同じ中身なら読み直さない。箱の方が少なかったとき(書き込みがカードより遅れた)だけ、4 秒あけて 1 回だけ読み直す
    const fresh = last && last.memo === memo && (last.rows >= want || last.retried || t - last.at < VIDEO_BOARD_ARCHIVE_REREAD_MS);
    if (!fresh) {
      const retried = !!last && last.memo === memo;
      let rows = null;
      try { rows = await deps.readArchive(key); } catch { rows = null; }
      const hydrated = Array.isArray(rows) && rows.length ? hydrateVideoWatchCardBehavior(card, rows) : null;
      const n = hydrated && Array.isArray(hydrated.rows) ? hydrated.rows.length : 0;
      // 箱の方が少ない(まだ書き終わっていない)ときはカードのまま。人数を減らさない
      const keep = retried && last && last.behavior && (!hydrated || n <= (last.rows || 0)) ? last.behavior : null;
      last = { memo, at: t, behavior: keep || (n > baseRows ? hydrated : null), rows: Math.max(n, keep ? last.rows : 0), retried };
    }
    if (!last || !last.behavior) return base;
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
