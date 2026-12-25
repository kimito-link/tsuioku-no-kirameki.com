/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】名前・顔の控えの2つの鍵(全員の大きい控え・最近足した人の小さい控え)を1つにする読み方
 * 【この箱に入らないもの】書き方(profileCacheOwner.js)・中身の検査(userCommentProfileCache.js)
 * 【書けるstorageキー】なし
 *
 * profileCacheRaw.js — storage は書いた鍵の前と後の全文を全部の画面とタブへ配る。1人覚えるたびに数千人の控えを
 *   書かないよう、裏方は先に小さい鍵へ足し、あとでまとめて移す。片方だけ読むと、最近覚えた人の名前と顔が出ない。
 */
import { KEY_USER_COMMENT_PROFILE_CACHE, KEY_USER_COMMENT_PROFILE_NEW } from './storageKeys.js';

/** 控えを読むときに storage から取る鍵 */
export const PROFILE_CACHE_KEYS = Object.freeze([KEY_USER_COMMENT_PROFILE_CACHE, KEY_USER_COMMENT_PROFILE_NEW]);

/** @param {unknown} v @returns {Record<string, any>} */
const rows = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? /** @type {Record<string, any>} */ (v) : {});

/**
 * storage から読んだ物を1つの控え(検査前)にする。
 * @param {Record<string, unknown> | null | undefined} bag
 * @param {string} [prefix] 置き場の頭(裏方が他サービスの控えを読むとき)
 */
export function profileRawFromBag(bag, prefix = '') {
  return { ...rows(bag?.[prefix + KEY_USER_COMMENT_PROFILE_CACHE]), ...rows(bag?.[prefix + KEY_USER_COMMENT_PROFILE_NEW]) };
}

/**
 * storage の変化の知らせを、手元の控えに当てる。控えに関わる変化でなければ null。
 * @param {unknown} raw 手元の控え
 * @param {Record<string, { newValue?: unknown }> | null | undefined} changes
 */
export function profileRawAfterChanges(raw, changes) {
  const all = changes?.[KEY_USER_COMMENT_PROFILE_CACHE];
  const recent = changes?.[KEY_USER_COMMENT_PROFILE_NEW];
  if (!all && !recent) return null;
  return { ...rows(all ? all.newValue : raw), ...rows(recent?.newValue) };
}
