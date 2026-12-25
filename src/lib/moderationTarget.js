/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】横の欄の人(uid)→ その場の BAN の相手(サービス・ログイン名・ページ)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】横の欄の uid をどのサービスの誰として扱うかの決め手はここで受け取る
 *
 * moderationTarget.js — 横の欄の人を BAN の相手(moderationActions の ModerationTarget)にする。
 * ニコ生は uid そのまま。ほかのサービスは ytNicoShim が決め手を登録する(内部の数字 ID → tw:/kk:/UC… → ログイン名)。
 */

import { isNiconicoAnonymousUserId } from './nicoAnonymousDisplay.js';

/** @typedef {import('./moderationActions.js').ModerationTarget} ModerationTarget */
/** @typedef {(uid: string, name: string) => ModerationTarget | null} ModerationTargetResolver */

/** @type {ModerationTargetResolver | null} */
let resolver = null;

/** @param {ModerationTargetResolver | null} fn */
export function setModerationTargetResolver(fn) {
  resolver = typeof fn === 'function' ? fn : null;
}

/**
 * @param {unknown} uid
 * @param {unknown} [name]
 * @returns {ModerationTarget | null}
 */
export function moderationTargetOf(uid, name = '') {
  const u = String(uid ?? '').trim();
  const n = String(name ?? '').trim();
  if (!u) return null;
  if (resolver) {
    const t = resolver(u, n);
    if (t) return t;
  }
  if (/^\d{1,14}$/.test(u)) return { platform: 'niconico', login: u, name: n, url: `https://www.nicovideo.jp/user/${u}` };
  if (isNiconicoAnonymousUserId(u)) return { platform: 'niconico', name: n, anonymous: true };
  return null;
}
