/**
 * Twitch の公開顔画像の取得（ライブと録画で同じ安全な口）。
 *   問い合わせと応答の形は twGql.js。書く場所は liveIconStore.js（yt_tw_icons・上限 3000）。
 *   ページ上のコンテンツスクリプトから gql.twitch.tv へ送る（credentials: 'omit'）。
 *   host_permissions には gql.twitch.tv を足さない。
 *   タイマーと MutationObserver は持たない。呼び出し側の既存の走査に乗る。
 */

import { TW_GQL_URL, TW_WEB_CLIENT_ID, buildTwUsersIconQuery, parseTwUsersFollowerCounts, parseTwUsersIcons } from './twGql.js';
import { platformFetchTimeoutSignal } from '../platform/fetchTimeout.js';
import { rememberLiveIcon, mergeLiveIconStore } from '../platform/liveIconStore.js';
import { TW_LIVE_ICONS_KEY } from '../videoWatch/twVodLiveIcons.js';

export { TW_LIVE_ICONS_KEY };
export const TW_LIVE_ICONS_MAX = 3000;

/**
 * まだ持っていない・待ちでもない login だけを問い合わせ文にする（純関数）。
 * @param {string[]} logins
 * @param {(login: string) => boolean} [skip]
 * @returns {{ query: string, logins: string[] }}
 */
export function planTwUsersIconQuery(logins, skip) {
  const want = (Array.isArray(logins) ? logins : []).filter((l) => {
    const k = String(l || '').trim().toLowerCase();
    return !!k && !(typeof skip === 'function' && skip(k));
  });
  return buildTwUsersIconQuery(want);
}

/** 1回で聞ける人数(buildTwUsersIconQuery の上限) */
const TW_USERS_PER_ASK = 100;

/**
 * 100人を超えたら分けて全員ぶん聞く。開いた直後にまとめて届く過去の発言は100人を超え、残りの人は次に書くまで顔が無かった(2026-12-24)。
 * @param {string[]} logins
 * @returns {string[][]}
 */
export function chunkTwLogins(logins) {
  const out = [];
  for (let i = 0; i < logins.length; i += TW_USERS_PER_ASK) out.push(logins.slice(i, i + TW_USERS_PER_ASK));
  return out;
}

/**
 * 録画カードの人から、顔が無くキャッシュにも無い tw:<login> を集める（純関数）。
 * @param {{ id?: string, avatarUrl?: string }[] | null | undefined} authors
 * @param {Record<string, unknown> | null | undefined} icons
 * @param {(login: string) => boolean} [skip]
 * @returns {string[]}
 */
export function twVodLoginsMissingIcons(authors, icons, skip) {
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  const list = Array.isArray(authors) ? authors : [];
  for (const a of list) {
    if (!a || String(a.avatarUrl || '').trim()) continue;
    const m = /^tw:(.+)$/.exec(String(a.id || ''));
    const login = m ? m[1].trim().toLowerCase() : '';
    if (!login || seen.has(login)) continue;
    if (typeof skip === 'function' && skip(login)) continue;
    if (icons && String(icons[login] || '').trim()) continue;
    seen.add(login);
    out.push(login);
  }
  return out;
}

/**
 * 2026-12-17: 顔が無い人に加えて、フォロワー数を控える録画ではコメントした人全員を 1 度ずつ聞く
 * （同じ公開の users 応答に顔とフォロワー数が入っている）。
 * @param {{ id?: string, avatarUrl?: string }[] | null | undefined} authors
 * @param {Record<string, unknown>} icons
 * @param {(login: string) => boolean} skip
 * @param {boolean} all
 */
export function twVodCommenterLogins(authors, icons, skip, all) {
  const missing = twVodLoginsMissingIcons(authors, icons, skip);
  if (!all) return missing;
  const out = [...missing];
  const seen = new Set(out);
  for (const a of Array.isArray(authors) ? authors : []) {
    const m = /^tw:(.+)$/.exec(String(a?.id || ''));
    const login = m ? m[1].trim().toLowerCase() : '';
    if (!login || seen.has(login) || skip(login)) continue;
    seen.add(login);
    out.push(login);
  }
  return out;
}

/**
 * 公開 Client-ID で gql.twitch.tv に1回送る（ライブの gql() と同じ口）。
 * @param {any} body
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<any>}
 */
export async function postTwGql(body, fetchFn = globalThis.fetch) {
  if (typeof fetchFn !== 'function') throw new Error('gql_no_fetch');
  const res = await fetchFn(TW_GQL_URL, {
    method: 'POST',
    headers: { 'Client-Id': TW_WEB_CLIENT_ID, 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify(body),
    credentials: 'omit',
    signal: platformFetchTimeoutSignal(),
  });
  if (!res.ok) throw new Error(`gql_${res.status}`);
  return res.json();
}

/**
 * login 配列の顔を公開 GQL から読む。失敗は呼び出し側が捕まえる。
 * @param {string[]} logins
 * @param {(body: any) => Promise<any>} gqlFn
 * @returns {Promise<Map<string, string>>}
 */
export async function fetchTwUsersIcons(logins, gqlFn) {
  const bundle = await fetchTwUsersFaceBundle(logins, gqlFn);
  return bundle.icons;
}

/**
 * 顔とフォロワー数を、同じ問い合わせ1回で読む。
 * @param {string[]} logins
 * @param {(body: any) => Promise<any>} gqlFn
 * @returns {Promise<{ icons: Map<string, string>, followers: Map<string, { id: string, login: string, count: number | null }>, logins: string[] }>} 聞いた人が載っていなければ退会・停止
 */
export async function fetchTwUsersFaceBundle(logins, gqlFn) {
  const q = buildTwUsersIconQuery(logins);
  if (!q.logins.length) return { icons: new Map(), followers: new Map(), logins: q.logins };
  const json = await gqlFn({ query: q.query });
  // 200 でも一覧が無い応答は失敗にする(「顔が無い人」と覚えると、聞き直されない)
  if (!Array.isArray(json?.data?.users)) throw new Error('gql_no_users');
  return { icons: parseTwUsersIcons(json), followers: parseTwUsersFollowerCounts(json), logins: q.logins };
}

/**
 * 取れた顔だけ覚える。既定画像・空・壊れた URL は rememberLiveIcon が無視する。
 * @param {Record<string, string>} store
 * @param {Map<string, string> | Record<string, string> | null | undefined} found
 * @returns {number}
 */
export function rememberTwUsersIcons(store, found) {
  let n = 0;
  if (!found) return 0;
  const entries = found instanceof Map ? found.entries() : Object.entries(found);
  for (const [login, url] of entries) {
    if (rememberLiveIcon(store, login, String(url || ''))) n += 1;
  }
  return n;
}

/**
 * Twitch 録画の走査に乗せて、未キャッシュの login だけを一度にまとめて取る。
 *   同じ login は in-flight / attempted で重ねて叩かない。新しいタイマーは持たない。
 *   取れた顔は yt_tw_icons に置き、onApplied でカードを描き直す。
 * @param {{
 *   getStore?: () => Promise<unknown>,
 *   setStore?: (merged: Record<string, string>) => Promise<unknown> | unknown,
 *   onApplied?: (merged: Record<string, string>) => void,
 *   gqlFn?: (body: any) => Promise<any>,
 *   max?: number,
 *   onFollowers?: (followers: Map<string, { id: string, login: string, count: number | null }>) => void,
 * }} [opts]
 */
export function createTwVodIconLookup(opts = {}) {
  const attempted = new Set();
  let inflight = false;
  /** @type {Record<string, unknown>} */
  let store = {};
  const max = Number.isFinite(Number(opts.max)) ? Math.max(0, Math.floor(Number(opts.max))) : TW_LIVE_ICONS_MAX;

  /** @param {Record<string, unknown> | null | undefined} icons */
  function setIcons(icons) {
    store = icons && typeof icons === 'object' && !Array.isArray(icons) ? icons : {};
  }

  /**
   * @param {{ id?: string, avatarUrl?: string }[] | null | undefined} authors
   * @returns {Promise<{ started: boolean, filled: number }>}
   */
  async function request(authors) {
    if (inflight) return { started: false, filled: 0 };
    const q = planTwUsersIconQuery(twVodCommenterLogins(authors, store, (l) => attempted.has(l), typeof opts.onFollowers === 'function'));
    if (!q.logins.length) return { started: false, filled: 0 };
    inflight = true;
    for (const l of q.logins) attempted.add(l);
    try {
      const gqlFn = typeof opts.gqlFn === 'function' ? opts.gqlFn : (/** @type {any} */ body) => postTwGql(body);
      const bundle = await fetchTwUsersFaceBundle(q.logins, gqlFn);
      const found = bundle.icons;
      // 2026-12-17: 録画のコメントした人のフォロワー数も、ライブと同じ応答から控える（数は作らない）
      if (typeof opts.onFollowers === 'function' && bundle.followers.size) {
        try { opts.onFollowers(bundle.followers); } catch { /* 控えられなくても顔は埋める */ }
      }
      /** @type {Record<string, string>} */
      const mine = {};
      const filled = rememberTwUsersIcons(mine, found);
      if (!filled) return { started: true, filled: 0 };
      let saved = store;
      if (typeof opts.getStore === 'function') {
        try {
          const v = await opts.getStore();
          if (v && typeof v === 'object') saved = /** @type {Record<string, unknown>} */ (v);
        } catch { saved = store; }
      }
      const merged = mergeLiveIconStore(saved, mine, max);
      store = merged;
      if (typeof opts.setStore === 'function') {
        try { await opts.setStore(merged); } catch { /* 書けなくても画面は埋める */ }
      }
      if (typeof opts.onApplied === 'function') {
        try { opts.onApplied(merged); } catch { /* 描き直しは次の走査 */ }
      }
      return { started: true, filled };
    } catch {
      return { started: true, filled: 0 };
    } finally {
      inflight = false;
    }
  }

  return { request, setIcons, attempted };
}
