/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ページがすでに出しているフォロワー数の読み取りと、増えた時間の対応
 * 【この箱に入らないもの】fetch / storage / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】数は渡された文字・JSON・DOM ノードにあるものだけ。無い数は作らない。
 *
 * followerCountSample.js — 配信ページがすでに届ける人数を、数分おきの標本にする。
 * 概数(1.2万など)は概数のまま覚え、増えた人数には使わない。
 */

import { JA_COMPOUND_COUNT_SOURCE, parseJaCompoundCount } from '../jaCompoundCount.js';
import { parseYtVideoIdFromUrl } from '../youtube/ytPageMeta.js';

export const FOLLOWER_SAMPLE_INTERVAL_MS = 3 * 60 * 1000;
export const FOLLOWER_SAMPLE_CAP = 160;
const FORCE_GAP_MS = 15 * 1000;
/** 配信が終わってから、終わりの人数として足してよい時間。ページを閉じたときの読みはこの中に入る。 */
export const FOLLOWER_AFTER_END_GRACE_MS = 10 * 60 * 1000;
const COUNT_MAX = 2_000_000_000;
/** 「1万2345人」「1億2000万人」のような数(万・億と下の位が続く)。 */
const JA_COMPOUND_RE = new RegExp(JA_COMPOUND_COUNT_SOURCE, 'u');

/** 画面の言葉。サービスが使っている呼び方だけ。KPI の見出しと章は、この語から作る。 */
export const FOLLOWER_NOUN = Object.freeze({
  niconico: 'フォロワー',
  youtube: 'チャンネル登録者',
  twitch: 'フォロワー',
  kick: 'フォロワー',
  tiktok: 'フォロワー',
  showroom: 'フォロワー',
  twitcasting: 'サポーター',
  whowatch: 'フォロワー',
  mixch: 'ファン',
  abema: 'フォロワー',
  instagram: 'フォロワー',
});

/** 増えた人数の見出し。能力表の語から外れた言い方は、ここにだけ置く。 */
const FOLLOWER_GAIN_LABEL = Object.freeze({
  チャンネル登録者: '登録者の増加',
  サポーター: 'サポーターの増加',
  ファン: 'ファンの増加',
});

/**
 * KPI の見出し。人数の欄と増えた欄は、能力表の同じ語から作る。
 * @param {unknown} noun
 * @returns {{ countLabel: string, gainLabel: string }}
 */
export function followerKpiLabels(noun) {
  const n = String(noun || '').trim() || 'フォロワー';
  const gain = /** @type {Record<string, string>} */ (FOLLOWER_GAIN_LABEL)[n] || `獲得${n}数`;
  return { countLabel: `${n}数`, gainLabel: gain };
}

/**
 * 1件の標本。
 * @typedef {{
 *   at: number,
 *   count: number,
 *   rounded: boolean,
 *   source: 'exact-event' | 'page-count' | 'rounded',
 *   noun?: string,
 *   raw?: string
 * }} FollowerSample
 */

/**
 * @param {unknown} v
 * @returns {number | null}
 */
function exactInt(v) {
  let n = NaN;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\d{1,10}$/.test(v)) n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > COUNT_MAX) return null;
  return n;
}

/**
 * @param {unknown} v
 * @returns {Record<string, any> | null}
 */
function asObj(v) {
  if (v && typeof v === 'object') return /** @type {Record<string, any>} */ (v);
  if (typeof v !== 'string' || !v || v.length > 4000) return null;
  try {
    const o = JSON.parse(v);
    return o && typeof o === 'object' ? o : null;
  } catch {
    return null;
  }
}

/**
 * ページの短い表示を人数にする。概数は rounded。視聴数の文は捨てる。
 * @param {unknown} raw
 * @returns {{ count: number, rounded: boolean, raw?: string } | null}
 */
export function parseFollowerCountText(raw) {
  const text = String(raw ?? '')
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/．/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text || text.length > 80) return null;
  const viewerish = /視聴|コメント|comment|viewer/i.test(text);
  const followerish = /フォロワー|登録者|ファン|サポーター|follower|subscriber/i.test(text);
  if (viewerish && !followerish) return null;
  // 「1万2345人」は頭の「1万」だけで読まない。一の位まであれば正確な人数、万で終われば概数。
  const compoundToken = JA_COMPOUND_RE.exec(text)?.[0];
  const compound = compoundToken ? parseJaCompoundCount(compoundToken) : null;
  // 2026-12-22: 丸ごと読んで大きすぎる数(「3兆人」「12,345億6789万人」)は、下の位(6789万)や頭の数字(3)で読み直さない。
  if (compound && compound.value > COUNT_MAX) return null;
  if (compound) {
    return compound.exact
      ? { count: compound.value, rounded: false }
      : { count: compound.value, rounded: true, raw: compoundToken };
  }
  // 「1,234万」のように桁区切りのコンマがあるときは区切りとして読む(1.234万 と読まない)。それ以外のコンマは小数(1,2K)
  const compactRe = /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*(億|万|千|[kKmM])(?![a-zA-Z])/gu;
  /** @type {{ count: number, rounded: boolean, raw?: string } | null} */
  let bestCompact = null;
  for (const compact of text.matchAll(compactRe)) {
    const n = Number(/^\d{1,3}(?:,\d{3})+/.test(compact[1]) ? compact[1].replace(/,/g, '') : compact[1].replace(',', '.'));
    const unit = compact[2];
    const mul = unit === '億' ? 100000000 : unit === '万' ? 10000 : unit === '千' ? 1000 : unit.toLowerCase() === 'k' ? 1000 : 1000000;
    const count = Math.round(n * mul);
    if (!Number.isFinite(n) || count < 0 || count > COUNT_MAX) continue;
    bestCompact = preferPreciseCompact(bestCompact, { count, rounded: true, raw: `${compact[1]}${unit}` });
  }
  if (bestCompact) return bestCompact;
  const nums = text.match(/[\d,，]+/g);
  if (!nums || nums.length !== 1) return null;
  const count = exactInt(nums[0].replace(/[,，]/g, ''));
  if (count == null) return null;
  return { count, rounded: false };
}

/**
 * 概数の桁と小数を落としただけの整数（139K や 13.9万 を 139 と読んだもの）か。
 * 正確な人数どうしは比べない。
 * @param {Array<{ count?: number, rounded?: boolean, raw?: string }>} samples
 * @param {number} count
 * @param {boolean} rounded
 */
export function isMisparsedExactCount(samples, count, rounded) {
  if (rounded || !Number.isInteger(count)) return false;
  for (const sample of samples) {
    if (!sample || sample.rounded !== true) continue;
    const roundedCount = Number(sample.count);
    if (roundedCount >= 1000 && count > 0 && count < roundedCount / 50) return true;
    const digits = String(sample.raw || '').replace(/\D/g, '');
    if (digits && Number(digits) === count && count !== roundedCount) return true;
  }
  return false;
}

/**
 * ノード自身と、その短い親の文から人数を読む。概数があるときは、桁を落とした整数よりそちらを採る。
 * ただし一の位までの数が概数と同じ人数を指す(丸めると概数になる)ときは、桁の多いその数を採る
 * (aria-label の「1.2万」と本文の「1万2345」「12,345」)。食い違う数は別の数とみなして概数を残す。
 * @param {Element} el
 * @returns {{ count: number, rounded: boolean, raw?: string } | null}
 */
function parseFollowerElement(el) {
  /** @type {Array<{ count: number, rounded: boolean, raw?: string }>} */
  const exacts = [];
  /** @type {string[]} */
  const bits = [];
  try {
    const aria = String(el.getAttribute?.('aria-label') || '');
    const title = String(el.getAttribute?.('title') || '');
    if (aria) bits.push(aria);
    if (title) bits.push(title);
  } catch {
    /* 属性が無くても本文は見る */
  }
  /** @type {Element | null} */
  let node = el;
  for (let depth = 0; depth < 4 && node; depth += 1) {
    const text = String(node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text && text.length <= 80) bits.push(text);
    node = node.parentElement;
  }
  /** @type {{ count: number, rounded: boolean, raw?: string } | null} */
  let rounded = null;
  for (const bit of bits) {
    const parsed = parseFollowerCountText(bit);
    if (!parsed) continue;
    if (parsed.rounded) rounded = preferPreciseCompact(rounded, parsed);
    else exacts.push(parsed);
  }
  if (!rounded) return exacts[0] || null;
  return exacts.find((e) => isSameCountAsCompact(e.count, rounded)) || rounded;
}

/**
 * 概数の表記の最後の桁の幅。「1.2万」→ 1000、「139K」→ 1000、「1,234万」→ 10000、「1億2000万」→ 10000。読めなければ null。
 * @param {unknown} raw
 * @returns {number | null}
 */
function compactStep(raw) {
  const m = String(raw || '').replace(/\s+/g, '').match(/(?:\d{1,3}(?:,\d{3})+(?:\.(\d+))?|\d+(?:[.,](\d+))?)(億|万|千|[kKmM])$/u);
  if (!m) return null;
  const unit = m[3];
  const mul = unit === '億' ? 100000000 : unit === '万' ? 10000 : unit === '千' || unit.toLowerCase() === 'k' ? 1000 : 1000000;
  return mul / 10 ** (m[1] ?? m[2] ?? '').length;
}

/**
 * 一の位までの数が、概数と同じ人数を指すか。ページは切り捨て(12,999 → 1.2万)も四捨五入(11,950 → 1.2万)もするので、
 * 概数から半桁下〜1桁上の手前までを同じとみなす。表記が読めない概数とは比べない(同じとみなさない)。
 * @param {number} count
 * @param {{ count: number, raw?: string }} rounded
 */
function isSameCountAsCompact(count, rounded) {
  const step = compactStep(rounded.raw);
  if (step == null || !(step > 0) || !Number.isInteger(count)) return false;
  return count >= rounded.count - step / 2 && count < rounded.count + step;
}

/**
 * 配信が終わって時間が経ってから読んだ人数か。配信中(終わって10分まで)の標本がすでにあるときだけ true。
 * あとからタイムシフト・アーカイブを開いたときの人数を、その配信の「増えた人数」に混ぜない。
 * 配信中の標本が無い(終わってから初めて開いた)ときと、終わりの時刻が分からないときは false。
 * @param {unknown} existing
 * @param {number} at
 * @param {unknown} endedAtMs
 */
export function isFollowerSampleLongAfterEnd(existing, at, endedAtMs) {
  const end = Number(endedAtMs);
  if (!Number.isFinite(end) || end <= 0) return false;
  const limit = end + FOLLOWER_AFTER_END_GRACE_MS;
  if (!(at > limit)) return false;
  const prev = Array.isArray(existing) ? existing : [];
  return prev.some((s) => {
    const t = Number(/** @type {{ at?: unknown }} */ (s || {}).at);
    return t > 0 && t <= limit;
  });
}

/**
 * 読むときの同じ判定。#1406 より前に保存した標本には、終わってから開いた日の人数が残っている。
 * 配信中(終わって10分まで)の標本があるときだけ、終わって10分を過ぎた標本を外す。保存した配列は変えない。
 * @param {unknown} samples
 * @param {unknown} endedAtMs 配信が終わった時刻(分かるときだけ)
 * @returns {unknown[]}
 */
export function followerSamplesWithinBroadcast(samples, endedAtMs) {
  const list = Array.isArray(samples) ? samples : [];
  return list.filter((s) => !isFollowerSampleLongAfterEnd(list, Number(/** @type {{ at?: unknown }} */ (asObj(s) || {}).at), endedAtMs));
}

/**
 * @param {unknown} existing
 * @param {unknown} sample
 * @param {number} [nowMs]
 * @param {{ endedAtMs?: number | null }} [opts] endedAtMs: 配信が終わった時刻(分かるときだけ)
 * @returns {FollowerSample[]}
 */
export function appendFollowerSample(existing, sample, nowMs = Date.now(), opts = {}) {
  const prev = Array.isArray(existing) ? /** @type {FollowerSample[]} */ (existing) : [];
  const row = asObj(sample);
  if (!row) return prev;
  const count = exactInt(row.count);
  if (count == null) return prev;
  const atRaw = Number(row.at);
  const at = Number.isFinite(atRaw) && atRaw > 0 ? Math.floor(atRaw) : Math.floor(nowMs);
  if (!(at > 0)) return prev;
  if (isFollowerSampleLongAfterEnd(prev, at, opts?.endedAtMs)) return prev;
  const rounded = row.rounded === true;
  if (isMisparsedExactCount(prev, count, rounded)) return prev;
  const source = row.source === 'exact-event' ? 'exact-event' : rounded ? 'rounded' : 'page-count';
  const last = prev.length ? prev[prev.length - 1] : null;
  const force = row.force === true;
  if (source === 'exact-event') {
    if (last && last.rounded !== true && last.count === count && !force) return prev;
  } else if (!force) {
    if (last && at - last.at < FOLLOWER_SAMPLE_INTERVAL_MS) return prev;
  } else if (last && at - last.at < FORCE_GAP_MS) {
    return prev;
  }
  const noun = typeof row.noun === 'string' ? row.noun : '';
  const raw = rounded && typeof row.raw === 'string' ? row.raw.slice(0, 20) : '';
  /** @type {FollowerSample} */
  const next = {
    at,
    count,
    rounded,
    source,
    ...(noun ? { noun } : {}),
    ...(raw ? { raw } : {}),
  };
  const out = prev.concat(next);
  return out.length > FOLLOWER_SAMPLE_CAP ? out.slice(out.length - FOLLOWER_SAMPLE_CAP) : out;
}

/**
 * @param {{ count: number, rounded: boolean, raw?: string }} parsed
 * @param {string} noun
 * @param {'page-count' | 'exact-event'} [source]
 * @returns {Omit<FollowerSample, 'at'>}
 */
function sampleOf(parsed, noun, source) {
  const src = parsed.rounded ? 'rounded' : (source || 'page-count');
  return {
    count: parsed.count,
    rounded: parsed.rounded,
    source: src,
    noun,
    ...(parsed.raw ? { raw: parsed.raw } : {}),
  };
}

/**
 * Kick の /api/v2/channels/<slug>（ページがすでに取っている応答）の followers_count。
 * @param {unknown} json
 */
export function followerSampleFromKickChannel(json) {
  const o = asObj(json);
  if (!o) return null;
  const user = asObj(o.user);
  const n = exactInt(o.followers_count) ?? exactInt(o.followersCount) ?? exactInt(user?.followers_count);
  if (n == null) return null;
  return sampleOf({ count: n, rounded: false }, FOLLOWER_NOUN.kick, 'page-count');
}

/**
 * Kick の購読済みソケット FollowersUpdated。人数の合計であり、誰がフォローしたかではない。
 * @param {unknown} eventName
 * @param {unknown} data
 */
export function followerSampleFromKickEvent(eventName, data) {
  const name = String(eventName || '').replace(/^App\\Events\\/, '');
  if (name !== 'FollowersUpdated') return null;
  const o = asObj(data);
  const n = exactInt(o?.followersCount) ?? exactInt(o?.followers_count);
  if (n == null) return null;
  return sampleOf({ count: n, rounded: false }, FOLLOWER_NOUN.kick, 'exact-event');
}

/**
 * TikTok の GET /api-live/user/room/ の配信者オブジェクトだけを見る。無いときは null。
 * @param {unknown} json
 */
export function followerSampleFromTikTokRoom(json) {
  const data = asObj(asObj(json)?.data);
  const user = asObj(data?.user);
  if (!user) return null;
  const info = asObj(user.followInfo);
  const stats = asObj(user.stats);
  // 2026-12-05 PC 実測: /api-live/user/room/ のフォロワー数は data.stats.followerCount(user と同じ段)にある
  const n = exactInt(info?.followerCount) ?? exactInt(stats?.followerCount) ?? exactInt(user.followerCount) ?? exactInt(asObj(data?.stats)?.followerCount);
  if (n == null) return null;
  return sampleOf({ count: n, rounded: false }, FOLLOWER_NOUN.tiktok, 'page-count');
}

/**
 * ふわっちの GET /lives/<id> の配信者オブジェクトだけを見る。無いときは null。
 * @param {unknown} json
 */
export function followerSampleFromWhowatch(json) {
  const root = asObj(json);
  const live = asObj(root?.live) || root;
  const user = asObj(live?.user);
  if (!user) return null;
  const n = exactInt(user.follower_count) ?? exactInt(user.followers_count) ?? exactInt(user.followerCount);
  if (n == null) return null;
  return sampleOf({ count: n, rounded: false }, FOLLOWER_NOUN.whowatch, 'page-count');
}

/**
 * ふわっちの GET /users/<番号>/profile。follower_count だけ。follow_count（自分がフォローしている数）は使わない。
 * @param {unknown} json
 */
export function followerSampleFromWhowatchProfile(json) {
  const root = asObj(json);
  if (!root) return null;
  const n = exactInt(root.follower_count);
  if (n == null) return null;
  return sampleOf({ count: n, rounded: false }, FOLLOWER_NOUN.whowatch, 'page-count');
}

/**
 * ミクチャの /api-web/users/<n>/live の broadcasterInfo.fan（画面のファン数）。
 * @param {unknown} json
 */
export function followerSampleFromMixch(json) {
  const n = exactInt(asObj(asObj(json)?.broadcasterInfo)?.fan);
  if (n == null) return null;
  return sampleOf({ count: n, rounded: false }, FOLLOWER_NOUN.mixch, 'page-count');
}

/**
 * SHOWROOM の follower_num だけ。view_num（入室者数）はフォロワーにしない。
 * room/status には無く、/api/room/profile にある（2026-11-18 実測）。
 * @param {unknown} json
 */
export function followerSampleFromShowroom(json) {
  const root = asObj(json);
  if (!root) return null;
  const roots = [root, asObj(root.data), asObj(root.room), asObj(root.live_info)].filter(Boolean);
  for (const o of roots) {
    const n = exactInt(o?.follower_num) ?? exactInt(o?.followerNum);
    if (n != null) return sampleOf({ count: n, rounded: false }, FOLLOWER_NOUN.showroom, 'page-count');
  }
  return null;
}

/** @type {Readonly<Record<string, readonly string[]>>} */
const DOM_SELECTORS = Object.freeze({
  youtube: Object.freeze(['#owner-sub-count', 'ytd-video-owner-renderer #owner-sub-count']),
  twitch: Object.freeze(['[data-a-target="followers-count"]', '[data-a-target*="follower-count"]', '[aria-label*="follower" i]', '[aria-label*="フォロワー"]']),
  kick: Object.freeze(['[data-testid="followers-count"]', '[data-testid*="follower-count"]']),
  tiktok: Object.freeze(['[data-e2e="live-follower-count"]', '[data-e2e*="follower-count"]', '[data-e2e="user-info-follower"]']),
  showroom: Object.freeze(['[class*="follower-num"]', '[class*="follower_num"]', '[class*="Follower"]']),
  whowatch: Object.freeze(['[class*="follower-count"]', '[class*="FollowerCount"]', '.follower > .number']),
  abema: Object.freeze(['[class*="FollowerCount"]', '[class*="follower-count"]', '[aria-label*="フォロワー"]', '[aria-label*="フォロー数"]']),
});

/**
 * 開いているページの、人数専用の短いノードだけを読む。全文書は走査しない。
 * @param {ParentNode | null | undefined} doc
 * @param {string} platformId
 */
export function followerSampleFromDom(doc, platformId) {
  const sels = DOM_SELECTORS[platformId];
  if (!doc || typeof doc.querySelectorAll !== 'function' || !sels) return null;
  const noun = /** @type {Record<string, string>} */ (FOLLOWER_NOUN)[platformId] || 'フォロワー';
  if (platformId === 'youtube') {
    const marked = youtubeMarkedFollowerSample(doc, noun);
    if (marked !== undefined) return marked;
  }
  for (const sel of sels) {
    /** @type {Element[]} */
    let nodes = [];
    try {
      nodes = Array.from(doc.querySelectorAll(sel)).slice(0, 8);
    } catch {
      continue;
    }
    for (const el of nodes) {
      const aria = String(el.getAttribute?.('aria-label') || '');
      const title = String(el.getAttribute?.('title') || '');
      const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      const blob = `${aria} ${title} ${text}`.replace(/\s+/g, ' ').trim();
      if (!blob || blob.length > 80) continue;
      if (platformId === 'abema' && !/フォロワー|フォロー数|follower/i.test(`${sel} ${blob}`)) continue;
      if (platformId === 'twitch' && !/follower|フォロワー/i.test(`${sel} ${blob}`)) continue;
      // ふわっちのコラボ中は、相手の欄(<collabo-user-list>)にも同じ形の数がある(2026-12-29 実測: 配信者 5,549・相手 1,140)
      if (platformId === 'whowatch' && el.closest('collabo-user-list')) continue;
      const parsed = parseFollowerElement(el);
      if (!parsed) continue;
      return sampleOf(parsed, noun, 'page-count');
    }
  }
  if (platformId === 'youtube') return youtubeOwnerFollowerSample(doc, noun);
  return null;
}

/**
 * 動画を移ったあと、画面の人数は 2〜3 秒ほど前のチャンネルのまま(2026-12-28 本物のページで実測)。
 * ページの世界が「どの動画の数か」の印を付けているときは、今の動画の数だけを使い、画面は読まない。
 * @param {ParentNode} doc
 * @param {string} noun
 * @returns {ReturnType<typeof sampleOf> | null | undefined} 印が無ければ undefined(画面を読む)
 */
function youtubeMarkedFollowerSample(doc, noun) {
  const page = /** @type {{ documentElement?: Element, URL?: string }} */ (doc);
  const writtenFor = String(page.documentElement?.getAttribute?.('data-nl-yt-subscribers-video-id') || '');
  const nowVideo = writtenFor ? parseYtVideoIdFromUrl(String(page.URL || '')) : '';
  if (!nowVideo) return undefined;
  if (writtenFor !== nowVideo) return null;
  const own = parseFollowerCountText(String(page.documentElement?.getAttribute?.('data-nl-yt-subscribers') || ''));
  return own ? sampleOf(own, noun, 'page-count') : null;
}

/**
 * いまの視聴ページは #owner-sub-count が無いことがある。
 * 配信者欄の短い「チャンネル登録者数 13.9万人」と、ページ世界が置いた data 属性だけを見る。
 * @param {ParentNode | null | undefined} doc
 * @param {string} noun
 */
function youtubeOwnerFollowerSample(doc, noun) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null;
  /** @type {{ count: number, rounded: boolean, raw?: string } | null} */
  let bestRounded = null;
  /** @type {{ count: number, rounded: boolean, raw?: string } | null} */
  let exact = null;
  /** @type {ParentNode[]} */
  const roots = [];
  try {
    for (const el of Array.from(doc.querySelectorAll('#owner, ytd-watch-metadata, ytd-video-owner-renderer')).slice(0, 4)) {
      roots.push(el);
      const shadow = /** @type {{ shadowRoot?: ParentNode | null }} */ (el).shadowRoot;
      if (shadow) roots.push(shadow);
    }
  } catch {
    /* 欄が無くても data 属性は見る */
  }
  for (const root of roots) {
    /** @type {Element[]} */
    let nodes = [];
    try {
      nodes = Array.from(root.querySelectorAll('span, yt-formatted-string, #owner-sub-count')).slice(0, 24);
    } catch {
      continue;
    }
    for (const el of nodes) {
      const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 40 || !/登録者|subscriber/i.test(text)) continue;
      const parsed = parseFollowerElement(el);
      if (!parsed) continue;
      if (parsed.rounded) bestRounded = preferPreciseCompact(bestRounded, parsed);
      else if (!exact) exact = parsed;
    }
  }
  const rootEl = /** @type {{ documentElement?: Element, getAttribute?: (n: string) => string | null }} */ (doc);
  const published = String(rootEl.documentElement?.getAttribute?.('data-nl-yt-subscribers') || rootEl.getAttribute?.('data-nl-yt-subscribers') || '');
  const fromAttr = parseFollowerCountText(published);
  if (fromAttr?.rounded) bestRounded = preferPreciseCompact(bestRounded, fromAttr);
  if (exact && !(bestRounded && isMisparsedExactCount([bestRounded], exact.count, false))) {
    return sampleOf(exact, noun, 'page-count');
  }
  if (bestRounded) return sampleOf(bestRounded, noun, 'page-count');
  return fromAttr ? sampleOf(fromAttr, noun, 'page-count') : null;
}

/**
 * ツイキャスの配信ページで「サポーター / Fans」と表示された行だけ。
 * Archive や Community の数は使わない。API の supporter_count は取りに行かない。
 * @param {ParentNode | null | undefined} doc
 */
export function followerSampleFromTcDocument(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null;
  /** @type {Element[]} */
  let nodes = [];
  try {
    nodes = Array.from(doc.querySelectorAll('.tw-user-nav-stat li, .tw-user-nav2-secondary-item')).slice(0, 12);
  } catch {
    return null;
  }
  for (const el of nodes) {
    const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 40 || !/(?:サポーター|\bfans?(?=\s|[\d,]|$))/i.test(text) || text.includes('サポート中')) continue;
    const parsed = parseFollowerCountText(text);
    // 多い配信者は「44.2k」と縮めて書いてある(2026-12-29 実測)。概数のまま覚える(増えた人数には使わない)
    if (!parsed) continue;
    return sampleOf(parsed, FOLLOWER_NOUN.twitcasting, 'page-count');
  }
  return null;
}

/**
 * 桁を落とした整数を除いた標本。時刻順。章と KPI はこれを分けて読まない。
 * @param {unknown} samples
 */
export function usableFollowerSamples(samples) {
  return (Array.isArray(samples) ? samples : [])
    .map((s) => {
      const o = asObj(s);
      return {
        at: Math.floor(Number(o?.at)),
        count: Math.floor(Number(o?.count)),
        rounded: o?.rounded === true,
        noun: typeof o?.noun === 'string' ? o.noun : '',
        raw: typeof o?.raw === 'string' ? o.raw : '',
        source: typeof o?.source === 'string' ? o.source : '',
      };
    })
    .filter((s) => s.at > 0 && Number.isInteger(s.count) && s.count >= 0 && s.count <= COUNT_MAX)
    .sort((a, b) => a.at - b.at)
    .filter((s, _i, all) => !isMisparsedExactCount(all, s.count, s.rounded));
}

/**
 * @param {unknown} samples
 * @param {{ noun?: string, supportAts?: number[], commentAts?: number[] }} [opts]
 */
export function analyzeFollowerGrowth(samples, opts = {}) {
  const list = usableFollowerSamples(samples);
  if (!list.length) return null;
  const noun = list.find((s) => s.noun)?.noun || opts.noun || 'フォロワー';
  const usable = list.filter((s) => !s.rounded);
  if (usable.length < 2) {
    const rounded = list.filter((s) => s.rounded);
    if (!rounded.length) return null;
    const shown = (/** @type {typeof rounded[number]} */ s) => formatFollowerSampleText(s, 'ja-compact') || s.raw || s.count.toLocaleString('ja-JP');
    const start = rounded[0];
    const end = rounded[rounded.length - 1];
    const span = rounded.length === 1 ? shown(end) : `${shown(start)} → ${shown(end)}`;
    return {
      noun,
      roundedOnly: true,
      label: `${noun} ${span}（概数）。増えた人数は出していません。`,
      windows: /** @type {{ t0: number, t1: number, delta: number, supportCount: number, commentCount: number }[]} */ ([]),
    };
  }
  const start = usable[0];
  const end = usable[usable.length - 1];
  /** @type {{ t0: number, t1: number, delta: number }[]} */
  const pairs = [];
  for (let i = 1; i < usable.length; i += 1) {
    const delta = usable[i].count - usable[i - 1].count;
    if (delta > 0) pairs.push({ t0: usable[i - 1].at, t1: usable[i].at, delta });
  }
  pairs.sort((a, b) => b.delta - a.delta || a.t0 - b.t0);
  const supportAts = Array.isArray(opts.supportAts) ? opts.supportAts : [];
  const commentAts = Array.isArray(opts.commentAts) ? opts.commentAts : [];
  const countIn = (/** @type {number[]} */ ats, /** @type {number} */ t0, /** @type {number} */ t1) =>
    ats.reduce((n, t) => n + (t >= t0 && t <= t1 ? 1 : 0), 0);
  return {
    noun,
    roundedOnly: false,
    startCount: start.count,
    endCount: end.count,
    net: end.count - start.count,
    startAt: start.at,
    endAt: end.at,
    windows: pairs.slice(0, 3).map((w) => ({
      ...w,
      supportCount: countIn(supportAts, w.t0, w.t1),
      commentCount: countIn(commentAts, w.t0, w.t1),
    })),
  };
}

/**
 * 欄に出す人数。桁を落とした整数は使わず、正確な最後の標本、無ければ概数の最後を返す。
 * @param {unknown} samples
 * @returns {{ at: number, count: number, rounded: boolean, noun: string, raw: string, source: string } | null}
 */
export function followerSampleForDisplay(samples) {
  const list = usableFollowerSamples(samples);
  if (!list.length) return null;
  const exact = list.filter((s) => !s.rounded);
  const pick = exact.length ? exact[exact.length - 1] : list[list.length - 1];
  return pick;
}

/** @param {unknown} samples */
export function followerCountForDisplay(samples) {
  const pick = followerSampleForDisplay(samples);
  return pick ? { count: pick.count, at: pick.at, rounded: pick.rounded === true } : null;
}

/**
 * 概数を、そのサービスがページに書く形にする。K/M は日本語のページでは万・億に戻す。
 * ページの「13.9万」が残っていれば、それを人付きで使う。
 * @param {{ count: number, rounded?: boolean, raw?: string }} sample
 * @param {'exact' | 'ja-compact' | string} notation
 */
export function formatFollowerSampleText(sample, notation) {
  const count = Math.floor(Number(sample?.count));
  const safe = Number.isFinite(count) ? count : 0;
  if (notation === 'ja-compact' && sample?.rounded) {
    const token = officialCompactToken(sample?.raw);
    const fromCount = formatJaCompactCount(safe);
    const shown = chooseOfficialCompact(token, fromCount, safe);
    return shown ? `${shown.replace(/人$/, '')}人` : '';
  }
  if (!Number.isFinite(count)) return '';
  return `${count.toLocaleString('ja-JP')}人`;
}

/**
 * 概数の小数桁。末尾の 0 は桁に数えない（8.40 と 8.4 は同じ）。
 * @param {unknown} raw
 */
function compactPrecision(raw) {
  const m = String(raw || '').match(/[.,](\d+)/);
  if (!m) return 0;
  return m[1].replace(/0+$/, '').length;
}

/**
 * 同じ文に短い概数と長い概数があるとき、ページが見せている長い方を残す。
 * @param {{ count: number, rounded: boolean, raw?: string } | null} current
 * @param {{ count: number, rounded: boolean, raw?: string } | null} next
 */
function preferPreciseCompact(current, next) {
  if (!next) return current;
  if (!current) return next;
  return compactPrecision(next.raw) > compactPrecision(current.raw) ? next : current;
}

/**
 * ページに書いてあった万・億・千の表記。K/M はここでは拾わない（日本語のページでは人数から戻す）。
 * @param {unknown} raw
 */
function officialCompactToken(raw) {
  const m = String(raw || '').replace(/\s+/g, '').match(/([\d]+(?:[.,]\d+)?)(億|万|千)/);
  if (!m) return '';
  return `${m[1].replace(',', '.')}${m[2]}`;
}

/**
 * @param {string} token
 * @returns {number | null}
 */
function tokenToCount(token) {
  const m = String(token || '').match(/^([\d.]+)(億|万|千)$/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] === '億' ? 100000000 : m[2] === '万' ? 10000 : 1000;
  if (!Number.isFinite(n)) return null;
  return Math.round(n * unit);
}

/**
 * ページの表記と、保存した整数から戻した表記。ページの方が短いときだけ、整数側の桁を使う。
 * @param {string} token
 * @param {string} fromCount
 * @param {number} count
 */
function chooseOfficialCompact(token, fromCount, count) {
  if (!token) return fromCount;
  if (!fromCount) return token;
  const tokenCount = tokenToCount(token);
  if (tokenCount == null || tokenCount === count) return token;
  if (compactPrecision(fromCount) > compactPrecision(token)) return fromCount;
  return token;
}

/**
 * 整数を、ページの概数と同じ桁（小数は2桁まで、末尾の0は落とす）にする。
 * 8.43万を 8.4万 に丸めない。
 * @param {number} count
 */
function formatJaCompactCount(count) {
  if (!Number.isFinite(count) || count < 0) return '';
  // 万で丸めると 10000万 になる数(99,995,000 以上)も億で書く
  if (count >= 100000000 || Math.round(count / 100) >= 1000000) return scaleCompact(count, 100000000, '億');
  if (count >= 10000) return scaleCompact(count, 10000, '万');
  return Math.floor(count).toLocaleString('ja-JP');
}

/**
 * @param {number} count
 * @param {number} unit
 * @param {string} name
 */
function scaleCompact(count, unit, name) {
  const hundredths = Math.round(count / (unit / 100));
  const whole = Math.floor(hundredths / 100);
  const frac = hundredths % 100;
  if (frac <= 0) return `${whole}${name}`;
  if (frac % 10 === 0) return `${whole}.${frac / 10}${name}`;
  return `${whole}.${String(frac).padStart(2, '0')}${name}`;
}

/** 読んだ時刻が分からない人数の標本に入れる at(動画・録画のページの数)。時刻としては出さない。 */
export const FOLLOWER_AT_UNKNOWN = 1;

/** @param {number} ms */
function seriesClock(ms) {
  if (!(ms > FOLLOWER_AT_UNKNOWN)) return '';
  return new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
}

/**
 * 人数の正本。保存した標本から、始まり・終わり・増減だけを返す。
 * 概数は delta を null にする（増えた人数は出さない）。標本が1件でも null にはしない。
 * endedAtMs(配信が終わった時刻)が分かれば、終わって10分を過ぎた標本は使わない(followerSamplesWithinBroadcast)。
 * @param {unknown} rawSamples
 * @param {{ noun?: string, notation?: 'exact' | 'ja-compact' | string, endedAtMs?: number | null, supportAts?: number[], commentAts?: number[] }} [opts]
 * @returns {null | {
 *   start: { count: number, at: number, text: string },
 *   end: { count: number, at: number, text: string },
 *   delta: number | null,
 *   rounded: boolean,
 *   source: string,
 *   noun: string,
 *   windows: { t0: number, t1: number, delta: number, supportCount: number, commentCount: number }[],
 * }}
 */
export function getFollowerSeries(rawSamples, opts = {}) {
  const samples = followerSamplesWithinBroadcast(rawSamples, opts.endedAtMs);
  const list = usableFollowerSamples(samples);
  if (!list.length) return null;
  const notation = opts.notation === 'ja-compact' ? 'ja-compact' : 'exact';
  const exact = list.filter((s) => !s.rounded);
  const rounded = list.filter((s) => s.rounded);
  const useRounded = exact.length < 2 && rounded.length > 0;
  const rows = useRounded ? rounded : (exact.length ? exact : list);
  const start = rows[0];
  const end = rows[rows.length - 1];
  const growth = analyzeFollowerGrowth(samples, opts);
  const fromSample = rows.find((s) => s.noun)?.noun;
  const noun = (opts.noun && String(opts.noun).trim()) || fromSample || 'フォロワー';
  const textOf = (/** @type {typeof start} */ row) => formatFollowerSampleText(row, useRounded ? notation : 'exact');
  return {
    start: { count: start.count, at: start.at, text: textOf(start) },
    end: { count: end.count, at: end.at, text: textOf(end) },
    delta: !useRounded && exact.length >= 2 ? end.count - start.count : null,
    rounded: useRounded,
    source: end.source || start.source || '',
    noun,
    windows: growth && !growth.roundedOnly ? growth.windows : [],
  };
}

/**
 * KPI の人数と、章の人数の行。見出しは能力表の語(followerKpiLabels)。同じ文字列を使う。
 * 終わりの人数には、実際に読んだ時刻を付ける。
 * @param {NonNullable<ReturnType<typeof getFollowerSeries>>} series
 */
export function followerKpiTexts(series) {
  const endAt = seriesClock(series.end.at);
  const endMark = endAt ? `（${endAt}）` : '';
  const same = series.start.at === series.end.at && series.start.text === series.end.text;
  const span = same ? `${series.end.text}${endMark}` : `${series.start.text} → ${series.end.text}${endMark}`;
  const countText = series.rounded ? `${span}（概数）` : span;
  let gainedText = '—';
  if (series.rounded) gainedText = '—（概数）';
  else if (series.delta == null) gainedText = '—';
  else if (series.delta > 0) gainedText = `＋${series.delta.toLocaleString('ja-JP')}人`;
  else if (series.delta < 0) gainedText = `${Math.abs(series.delta).toLocaleString('ja-JP')}人減`;
  else gainedText = '増減なし';
  const labels = followerKpiLabels(series.noun);
  // KPI の大きい数字は数字だけ。時刻・概数・始まりの人数は下の小さい行へ分ける(v0.1.2315)。章の行は countText のまま。
  const countValue = series.end.text;
  const countNoteBits = [];
  if (!same && series.start.text !== series.end.text) countNoteBits.push(`はじめ ${series.start.text}`);
  if (endAt) countNoteBits.push(`${endAt} 時点`);
  if (series.rounded) countNoteBits.push('概数');
  const countNote = countNoteBits.join('・');
  const gainedValue = series.rounded ? '—' : gainedText;
  const gainedNote = series.rounded ? '概数のため増減は出していません' : '';
  return { countText, gainedText, countValue, countNote, gainedValue, gainedNote, countLabel: labels.countLabel, gainLabel: labels.gainLabel };
}

/**
 * ページが縮めて書いている人数の文(44.2k を 44,200 と細かく出さない)。横の欄・会場の帯・レポートで同じ文にする正本。
 * sample が概数で、出そうとしている数 n と同じときだけ返す。細かい数が分かるときは空。
 * @param {any} sample
 * @param {number | null | undefined} n
 */
export function roundedPeopleText(sample, n) {
  if (!sample || sample.rounded !== true || n == null || Number(sample.count) !== n) return '';
  return formatFollowerSampleText(sample, 'ja-compact');
}
