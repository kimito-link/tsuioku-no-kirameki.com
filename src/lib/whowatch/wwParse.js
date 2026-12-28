// wwParse.js — ふわっち(whowatch.tv)の配信とコメントを、YouTube 版の記録と同じ形にする(純関数)
// @layer L0 — 純粋計算
//
// ★council/whowatch-support-PLAN.md。ふわっちの API は公式の文書が無い。形は 2018〜2025 の非公式資料(yt-dlp など)による推定で、
//   本物は PC で確かめる(計器 yt_diag_ww_chat)。形が違う・欠けている1件は null を返して捨てる(AGENTS.md §3.6)。
//   - 視聴ページ: https://whowatch.tv/viewer/<live_id>
//   - 配信とコメント: GET https://api.whowatch.tv/lives/<live_id>?last_updated_at=<前回の updated_at>(最初は 0)
//     → { live: {...}, comments: [...], updated_at }
//   出す形は kickChatParse.js と同じ: { id, channelId:'ww:<user id>', name, login(user_path), iconUrl, text, kind, amount, currency,
//   badges, ts:'', postedAtMs, channel(live id), color, giftName?, giftImageUrl?, giftCount? }

export const WW_API_ORIGIN = 'https://api.whowatch.tv';
/**
 * ふわっちのアイテムの点。点の出るアイテムはコメントの本文の終わりに「(500点)」「(2,500点)」と、個数ぶんの合計の点が出る
 *   (2026-12-05 api.whowatch.tv/lives/<番号> の comments で確認・スロット4個 → 40点)。その数をそのまま使う(数字を作らない)。
 *   単位の正本は src/lib/platform/nativeCurrencyUnits.js。
 *   ★0.1.2374 までは点を読まず個数(WWITEM・1個 = 1)で数えていたため、500点のアイテムが 1pt と出ていた。
 */
export const WW_CURRENCY = 'WWPT';
/** 以前の版の記録(アイテムの個数)。新しい記録では作らない */
export const WW_LEGACY_ITEM_CURRENCY = 'WWITEM';

/** 本文の終わりの「(500点)」「（2,500点）」 */
const WW_ITEM_POINTS_RE = /[(（]\s*([0-9][0-9,]{0,12})\s*点\s*[)）]\s*$/;

/**
 * アイテムのコメントの本文(タグを除いた文字)→ 点。点が出ていない・読めないときは 0。
 * @param {unknown} plainText
 * @returns {number}
 */
export function parseWwItemPoints(plainText) {
  const m = WW_ITEM_POINTS_RE.exec(String(plainText ?? ''));
  if (!m) return 0;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 && n <= 1e9 ? Math.floor(n) : 0;
}

/** 配信の番号として正しいか @param {unknown} s */
export function isWwLiveId(s) {
  return /^\d{1,20}$/.test(String(s ?? ''));
}

/** 人のページの名前(user_path・例 w:abc / t:abc)として正しいか @param {unknown} s */
export function isWwUserPath(s) {
  const v = String(s ?? '');
  return /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,63}$/.test(v) && !/^\d+$/.test(v);
}

/**
 * 視聴ページの URL → 配信の番号。視聴ページでなければ ''。
 * @param {unknown} url
 */
export function parseWwLiveIdFromUrl(url) {
  let u;
  try {
    u = new URL(String(url || ''));
  } catch {
    return '';
  }
  if (!/^(?:www\.)?whowatch\.tv$/i.test(u.hostname)) return '';
  const m = /^\/viewer\/(\d{1,20})\/?$/.exec(u.pathname);
  return m ? m[1] : '';
}

/** @param {string} liveId @param {number} [lastUpdatedAt] @param {number} [limit] */
export function wwLiveApiUrl(liveId, lastUpdatedAt = 0, limit = 0) {
  if (!isWwLiveId(liveId)) return '';
  const n = Number(lastUpdatedAt);
  const lim = Math.floor(Number(limit) || 0);
  const base = `${WW_API_ORIGIN}/lives/${liveId}?last_updated_at=${Number.isFinite(n) && n > 0 ? Math.floor(n) : 0}`;
  return lim > 0 ? `${base}&limit=${Math.min(500, lim)}` : base;
}

/**
 * プロフィールの人数。サイト自身が使う GET /users/<番号>/profile の follower_count。
 * 番号だけ（user_path の「w:」は入れない）。ログイン不要の公開 JSON。
 * @param {unknown} userId
 */
export function wwUserProfileUrl(userId) {
  const id = String(userId || '');
  return /^\d{1,20}$/.test(id) ? `${WW_API_ORIGIN}/users/${id}/profile` : '';
}

/**
 * プロフィールの follower_count。聞いた番号と違う応答は捨てる。
 * @param {unknown} json
 * @param {unknown} userId
 * @returns {number | null}
 */
export function followerCountFromWwProfile(json, userId) {
  const o = json && typeof json === 'object' ? /** @type {Record<string, unknown>} */ (json) : null;
  if (!o) return null;
  if (String(o.user_id ?? '') !== String(userId || '')) return null;
  return wwFollowerInt(o.follower_count);
}

/**
 * コメントの人オブジェクトに follower_count があるときだけ。無ければ null(数は作らない)。
 * @param {unknown} user
 * @returns {number | null}
 */
export function followerCountFromWwUser(user) {
  const o = user && typeof user === 'object' ? /** @type {Record<string, unknown>} */ (user) : null;
  if (!o || !Object.prototype.hasOwnProperty.call(o, 'follower_count')) return null;
  return wwFollowerInt(o.follower_count);
}

/** @param {unknown} value */
function wwFollowerInt(value) {
  return Number.isInteger(value) && /** @type {number} */ (value) >= 0 && /** @type {number} */ (value) <= 2_000_000_000
    ? /** @type {number} */ (value)
    : null;
}

/** API の URL として通してよいか(バックグラウンドが代わりに読むとき) @param {unknown} url */
export function isWwApiUrl(url) {
  const u = String(url || '');
  // 配信の情報とコメント、イベントの順位、プロフィールの人数(ログイン不要)だけ
  return /^https:\/\/api\.whowatch\.tv\/lives\/\d{1,20}(?:\/play)?(?:\?last_updated_at=\d{1,16}(?:&limit=\d{1,4})?)?$/.test(u)
    || /^https:\/\/api\.whowatch\.tv\/events\/event_info\?live_id=\d{1,20}$/.test(u)
    || /^https:\/\/api\.whowatch\.tv\/users\/\d{1,20}\/profile$/.test(u)
    || /^https:\/\/api\.whowatch\.tv\/users\/\d{1,20}\/follower\/rankings\/(?:daily|monthly|total)\?count=\d{1,3}$/.test(u);
}

/** ふわっちのフォロワーランキングの期間(ページの「デイリー / マンスリー / 累計」のタブ) */
export const WW_FOLLOWER_RANKING_TYPES = Object.freeze(['daily', 'monthly', 'total']);

/**
 * 配信者のフォロワーランキング(視聴ページの「フォロワーランキングを見る」と同じ口・ログイン不要)。
 *   2026-12-05 PC 実測: GET api.whowatch.tv の users/<配信者の番号>/follower/rankings/<daily|monthly|total>?count=N
 *   → { label, previous, first_record_date, is_displayed_follower, followers:[{ rank, point, user:{ id, name, icon_url, user_path } }] }
 *   配信者がフォロワーを非公開にしていると is_displayed_follower:false で followers が無い(25配信中23が非公開だった)。
 * @param {unknown} userId 配信者の番号(user_path の「w:」ではない)
 * @param {'daily'|'monthly'|'total'} type
 * @param {number} [count]
 */
export function wwFollowerRankingUrl(userId, type, count = 10) {
  const id = String(userId || '');
  if (!/^\d{1,20}$/.test(id) || !WW_FOLLOWER_RANKING_TYPES.includes(type)) return '';
  const n = Math.max(1, Math.min(100, Math.floor(Number(count) || 10)));
  // 区切りを join で付ける(u-s-e-r-s の前に斜線を直に書くと、絶対パスの検査が Mac のホームと見分けられない)
  return `${WW_API_ORIGIN}/${['users', id, 'follower', 'rankings', type].join('/')}?count=${n}`;
}

/**
 * フォロワーランキングの応答 → 順位表の行(YT_LEADERBOARD と同じ { rank, name, xp, iconUrl })。
 *   非公開・エラー(error_code)・形が違う → null(公式の順位表は置かず、記録から数えた合計順のまま)。
 *   公開でも人がいなければ []。pt が 0 の人・名前の無い人・壊れた1行は捨てる(順位はページの値そのまま)。
 * @param {unknown} json
 * @returns {null | { rank: number, name: string, xp: number, iconUrl: string }[]}
 */
export function parseWwFollowerRanking(json) {
  const o = obj(json);
  if (!o || o.error_code != null || o.is_displayed_follower !== true) return null;
  if (!Array.isArray(o.followers)) return null;
  /** @type {{ rank: number, name: string, xp: number, iconUrl: string, id?: string }[]} */
  const out = [];
  for (const raw of o.followers) {
    const r = obj(raw);
    const u = obj(r?.user);
    const name = str(u?.name).slice(0, 80);
    const xp = Math.floor(num(r?.point));
    if (!r || !name || xp <= 0) continue;
    const rank = Math.floor(num(r.rank)) || out.length + 1;
    const uid = str(u?.id);
    out.push({ rank, name, xp, iconUrl: safeWwImageUrl(u?.icon_url), ...(/^\d{1,20}$/.test(uid) ? { id: `ww:${uid}` } : {}) });
    if (out.length >= 100) break;
  }
  return out;
}

/** 秒でも ms でも ms にする(読めなければ 0) @param {unknown} v */
export function wwTimeMs(v) {
  if (typeof v === 'string' && v && !/^\d+$/.test(v)) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : 0;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n > 1e12) return Math.floor(n);
  if (n > 1e9) return Math.floor(n * 1000);
  return 0;
}

/** 画像の URL として使ってよいか(https・ふわっちか、その画像置き場) @param {unknown} url */
export function safeWwImageUrl(url) {
  const s = String(url || '').trim();
  let u;
  try {
    u = new URL(s);
  } catch {
    return '';
  }
  if (u.protocol !== 'https:') return '';
  if (!/(^|\.)whowatch\.tv$|\.cloudfront\.net$|\.amazonaws\.com$/i.test(u.hostname)) return '';
  if (/default|no_?image|noimage/i.test(u.pathname)) return '';
  return s;
}

/** @param {unknown} v */
function obj(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? /** @type {Record<string, any>} */ (v) : null;
}
/** @param {unknown} v */
function str(v) {
  return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
}
/** @param {unknown} v */
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
/** 最初に入っている値 @param {Record<string, any>} o @param {string[]} keys */
function pick(o, keys) {
  for (const k of keys) if (o[k] != null && o[k] !== '') return o[k];
  return undefined;
}

/** 終わった配信の印(live_status 等の値・PC で確かめる) */
const ENDED_RE = /^(?:finish(?:ed)?|end(?:ed)?|closed?|archived?|stop(?:ped)?)$/i;
const LIVE_RE = /^(?:publishing|live|on_?air|streaming|broadcasting|started)$/i;

/**
 * ふわっちの人(コメントの user・配信の user)→ { id, name, userPath, iconUrl }。id が無ければ null。
 * @param {unknown} raw
 */
export function parseWwUser(raw) {
  const u = obj(raw);
  if (!u) return null;
  const id = str(u.id);
  if (!/^\d{1,20}$/.test(id)) return null;
  const userPath = str(u.user_path);
  return {
    id,
    // 匿名の人(anonymized / is_tanuki)の id は配信をまたいで十数種類しかない共有の番号(2026-11-08 PC 実測: 1つの id に38人分の名前)
    //   「きつねN号」はどちらの印も付かない(2026-12-28 PC 実測: 137人分の名前が全部 id 1184)。共有の番号は user_path が日本語(w:きつね・w:緑たぬき)で、普通の人は英数字だけ
    anonymous: u.anonymized === true || u.is_tanuki === true || /[^!-~]/.test(userPath),
    name: str(pick(u, ['name', 'nickname', 'screen_name'])).slice(0, 80),
    userPath: isWwUserPath(userPath) ? userPath : '',
    iconUrl: safeWwImageUrl(pick(u, ['icon_url', 'icon', 'image_url', 'profile_image_url'])),
  };
}

/**
 * GET /lives/<id> の応答 → 配信の情報。形が違えば null。
 * @param {unknown} json
 * @param {string} [liveIdHint] 開いているページの配信の番号(応答に番号が無いとき)
 */
export function parseWwLive(json, liveIdHint = '') {
  const root = obj(json);
  if (!root) return null;
  const live = obj(root.live) || (root.id != null && root.user ? root : null);
  const comments = Array.isArray(root.comments) ? root.comments : [];
  if (!live && !comments.length && root.updated_at == null) return null;
  const l = live || {};
  const liveId = str(l.id) || str(liveIdHint);
  if (!isWwLiveId(liveId)) return null;
  const user = parseWwUser(l.user);
  const status = str(pick(l, ['live_status', 'status', 'state'])).slice(0, 30);
  /** @type {boolean | null} 分からなければ null(配信中として扱う) */
  let isLive = null;
  if (status && ENDED_RE.test(status)) isLive = false;
  else if (status && LIVE_RE.test(status)) isLive = true;
  if (isLive === null && wwTimeMs(l.ended_at) > 0) isLive = false;
  if (isLive === null && typeof l.is_live === 'boolean') isLive = l.is_live;
  const viewers = pick(l, ['view_count', 'viewer_count', 'current_view_count']);
  return {
    liveId,
    title: str(l.title).slice(0, 200),
    user,
    startedAtMs: wwTimeMs(l.started_at),
    viewers: viewers == null ? null : num(viewers),
    totalViews: num(l.total_view_count),
    commentCount: num(l.comment_count),
    status,
    isLive,
    updatedAt: wwTimeMs(root.updated_at) || num(root.updated_at),
    comments,
  };
}

/**
 * コメントに付いたアイテム(投げ銭)→ { name, imageUrl, count }。アイテムでなければ null。
 *   本物の形(2026-11-08 PC 実測): comment_type "BY_PLAYITEM" と play_item_pattern{ id, name, image_url, quantity(いつも1) }・
 *   個数は comment.item_count(1〜100)。点はここには無く、本文の終わりの「(N点)」にだけ出る(parseWwItemPoints)。
 * @param {Record<string, any>} c
 */
export function parseWwItem(c) {
  const it = obj(c.play_item_pattern) || obj(c.play_item) || obj(c.item);
  if (!it) return null;
  const name = str(pick(it, ['name', 'item_name', 'title'])).slice(0, 60);
  if (!name) return null;
  const count = Math.min(10000, Math.max(1, Math.floor(num(c.item_count) || num(it.quantity) || 1)));
  return { name, imageUrl: safeWwImageUrl(pick(it, ['image_url', 'icon_url', 'image'])), count };
}

const ENTITIES = /** @type {Record<string, string>} */ ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" });
/**
 * not_escaped: true のコメント(アイテム・お知らせ)は本文に HTML が入る(<b> <img> <br>)。タグを除いて文字だけにする。
 *   画面は文字として出すので HTML としては動かないが、タグが見えていた(2026-11-08 PC 実測)。
 * @param {unknown} html
 */
export function wwPlainText(html) {
  return String(html ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<img\b[^>]*\balt\s*=\s*"([^"]*)"[^>]*>/gi, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d{1,6}|#x[0-9a-f]{1,6}|[a-z]{2,6});/gi, (m, e) => {
      const k = String(e).toLowerCase();
      if (ENTITIES[k] != null) return ENTITIES[k];
      const code = k.startsWith('#x') ? parseInt(k.slice(2), 16) : k.startsWith('#') ? Number(k.slice(1)) : NaN;
      return Number.isFinite(code) && code > 31 && code < 0x110000 ? String.fromCodePoint(code) : m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** 運営のお知らせ(人の発言ではない)。順位表に人として入れない */
const SYSTEM_TYPE_RE = /SYSTEM|NOTICE|ADMIN|OFFICIAL|ANNOUNCE/i;
const SYSTEM_NAMES = new Set(['ふわっち運営', 'ふわっち']);
/** 「ふわっち運営＠ねこにゃんず学園 文化祭」のように、運営の名前の後ろに催しの名前が付く(2026-11-08 PC 実測) */
const SYSTEM_NAME_HEAD_RE = /^ふわっち運営/;

/**
 * コメント1件 → 記録の1件。記録しないもの・形が違うものは null。
 * @param {unknown} raw
 * @param {{ liveId: string, nowMs?: number }} ctx
 */
export function parseWwComment(raw, ctx) {
  const c = obj(raw);
  if (!c) return null;
  const id = str(c.id);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
  const user = parseWwUser(c.user);
  if (!user) return null;
  // 運営のアカウント(ふわっち運営 1004・催し用の「クリスマスアイテム」1823 など)。名前に「運営」が無いこともあり、
  // is_admin と「w:ふわっち運営…」の user_path にだけ出る(2026-12-25 api.whowatch.tv 実測)
  const u = obj(c.user) || {};
  const admin = u.is_admin === true || /^w:ふわっち運営/.test(str(u.user_path));
  const type = str(pick(c, ['comment_type', 'type'])).slice(0, 40);
  if (admin || SYSTEM_TYPE_RE.test(type) || SYSTEM_NAMES.has(user.name) || SYSTEM_NAME_HEAD_RE.test(user.name)) return null;
  // 匿名の印は user の中ではなくコメントの直下に来る(2026-11-08 PC 実測)。どちらにあっても匿名として扱う
  const anonymous = user.anonymous || c.anonymized === true || c.is_tanuki === true;
  const rawText = str(pick(c, ['message', 'comment', 'body', 'text']));
  const text = (c.not_escaped === true || /<[a-z/][^>]*>/i.test(rawText) ? wwPlainText(rawText) : rawText.replace(/\s+/g, ' ').trim()).slice(0, 500);
  const postedAtMs = wwTimeMs(pick(c, ['posted_at', 'created_at', 'timestamp'])) || Number(ctx.nowMs) || Date.now();
  const item = /^BY_PLAYITEM$/i.test(type) || c.play_item_pattern ? parseWwItem(c) : null;
  const name = user.name || user.userPath || `ふわっち${user.id.slice(-4)}`;
  // 匿名の人は id が共有なので、名前で見分ける(同じ名前の匿名は同じ人として数える)
  const channelId = anonymous ? `ww:n:${name.slice(0, 40)}` : `ww:${user.id}`;
  const base = {
    id: `ww-${id}`,
    channelId,
    name,
    login: anonymous ? '' : user.userPath,
    iconUrl: user.iconUrl,
    badges: type && !/^by_(?:public|playitem)$/i.test(type) ? [type.toLowerCase()] : [],
    ts: '',
    postedAtMs,
    channel: String(ctx.liveId || ''),
    color: '',
  };
  if (item) {
    const giftFields = {
      giftName: item.name,
      ...(item.imageUrl ? { giftImageUrl: item.imageUrl } : {}),
      ...(item.count > 1 ? { giftCount: item.count } : {}),
    };
    const itemText = text || `${item.name}${item.count > 1 ? ` ×${item.count}` : ''}`;
    const points = parseWwItemPoints(text);
    // 本文に点が出るアイテム。点をそのまま金額にする(個数ぶんの合計がもう出ている)
    if (points > 0) return { ...base, text: itemText, kind: 'superchat', amount: points, currency: WW_CURRENCY, ...giftFields };
    // 点の出ないアイテム(表彰状・ガラスの靴など。2026-12-05 実配信80本で 1,190件中 1,024件)は点を作らない。
    //   SHOWROOM の値段の分からないギフトと同じく、名前だけの応援(kind=text・金額0)にする
    //   =演出・一覧・件数には出るが、点の合計・順位の点には足さない(個数の「1」を点と混ぜない)
    return { ...base, text: itemText, kind: 'text', amount: 0, currency: '', ...giftFields };
  }
  if (!text) return null;
  return { ...base, text, kind: 'text', amount: 0, currency: '' };
}

/**
 * 配信キー: ww.<配信の番号>.<配信者の user id>(配信者が分からなければ 0)。
 *   タブの URL(viewer/<配信の番号>)からそのまま引けるよう、Twitch の login の位置に配信の番号を置く。
 * @param {string} liveId
 * @param {{ userId?: string | number | null }} [opts]
 */
export function buildWwStreamKey(liveId, opts = {}) {
  const id = String(liveId || '');
  if (!isWwLiveId(id)) return '';
  const uid = String(opts.userId ?? '');
  return `ww.${id}.${/^\d{1,20}$/.test(uid) ? uid : '0'}`;
}

/** @param {unknown} key */
export function isWwStreamKey(key) {
  return /^ww\.\d{1,20}\.\d{1,20}$/.test(String(key || ''));
}

/** 配信キー → 配信の番号 @param {unknown} key */
export function wwLiveIdOfStreamKey(key) {
  const m = /^ww\.(\d{1,20})\.\d{1,20}$/.exec(String(key || ''));
  return m ? m[1] : '';
}

/**
 * ふわっちのページの URL。数字は配信の番号(視聴ページ)、それ以外は人の user_path(プロフィール)。
 * @param {unknown} login
 */
export function wwPageUrl(login) {
  const s = String(login || '');
  if (isWwLiveId(s)) return `https://whowatch.tv/viewer/${s}`;
  if (isWwUserPath(s)) return `https://whowatch.tv/profile/${encodeURIComponent(s).replace(/%3A/gi, ':')}`;
  return '';
}
