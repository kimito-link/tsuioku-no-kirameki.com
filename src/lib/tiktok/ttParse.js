// ttParse.js — TikTok LIVE の配信・コメント・ギフトを、YouTube 版の記録と同じ形にする(純関数)
// @layer L0 — 純粋計算
//
// ★council/tiktok-support-PLAN.md。形は 2026-11-09 の PC 実測(本物・ログイン済みの内蔵ブラウザ・値抜き)から作った。
//   公式の API は無い。ページ自身の WebSocket(webcast-ws.tiktok.com・X-Bogus 署名つき)の受信をメイン世界で写して読む。
//   - 受信1通 = PushFrame{1 seq, 2 logId, 3 service, 4 method, 6 "pb", 7 "msg"|"hb", 8 本体(msg は gzip)}
//   - 本体 = Response{1[] Message{1 型の名前, 2 中身, 3 msgId}}
//   - Chat{1 common(1.4 = 時刻 ms), 2 user, 3 本文} / User{1 userId, 3 nickname, 9.1[] 顔, 38 uniqueId}
//   - Gift{2 giftId, 5 repeatCount, 7 user, 9 repeatEnd(1 のときだけ来る), 11 groupId,
//          15 details{1.1[] 絵, 5 giftId, 11 type, 12 diamondCount(一覧と 8/8 一致), 16 英語の名前らしい(未確認)}}
//   - RoomUserSeq{2[] {1 score, 2 user, 3 rank}, 3 視聴数} / Member{2 user, 3 視聴数}
//   - ギフトの日本語の名前は gift/list(data.gifts[]{id, name, diamond_count, combo, type, image.url_list})。
//   - ログインしていないとコメントのソケット自体が開かない(映像だけ流れる)。
//   形が違う・欠けている1件は null を返して捨てる(AGENTS.md §3.6)。

import { PbMsg, isGzip, pbFields, utf8 } from './ttProto.js';

export const TT_ORIGIN = 'https://www.tiktok.com';
/** ギフトのコイン(diamondCount × 個数)。数のまま数える */
export const TT_CURRENCY = 'TTCOIN';
/** 連打の途中で終わりの印(repeatEnd)が来ないとき、最後の数で数えるまでの待ち */
export const TT_COMBO_WAIT_MS = 8000;

/** TikTok の名前(@ の後ろ)として正しいか @param {unknown} s */
export function isTtUniqueId(s) {
  const v = String(s ?? '');
  return /^[A-Za-z0-9_.]{2,24}$/.test(v) && !/^\.+$/.test(v);
}

/** ページの URL → 名前(TikTok の配信ページ /@<名前>/live でなければ '') @param {unknown} url */
export function parseTtUniqueIdFromUrl(url) {
  let u;
  try {
    u = new URL(String(url || ''));
  } catch {
    return '';
  }
  if (!/^(?:www\.)?tiktok\.com$/i.test(u.hostname)) return '';
  const m = /^\/@([A-Za-z0-9_.]{2,24})\/live\/?$/.exec(u.pathname);
  return m && isTtUniqueId(m[1]) ? m[1].toLowerCase() : '';
}

/** 配信の情報の口(ページと同じ・ログイン済みの Cookie で読む) @param {string} uniqueId */
export function ttRoomInfoUrl(uniqueId) {
  return isTtUniqueId(uniqueId) ? `${TT_ORIGIN}/api-live/user/room/?aid=1988&sourceType=54&uniqueId=${encodeURIComponent(uniqueId)}` : '';
}

/** @param {unknown} url */
export function ttLiveUrl(url) {
  const s = String(url || '').toLowerCase();
  return isTtUniqueId(s) ? `${TT_ORIGIN}/@${s}/live` : '';
}

/** 視聴者の公開プロフィールページの URL @param {unknown} uniqueId */
export function ttUserProfileUrl(uniqueId) {
  const s = String(uniqueId || '').trim().replace(/^@/, '').toLowerCase();
  return isTtUniqueId(s) ? `${TT_ORIGIN}/@${s}` : '';
}

/**
 * TikTok 公開プロフィール HTML（https://www.tiktok.com/@<uniqueId>）の __UNIVERSAL_DATA_FOR_REHYDRATION__ から
 * 本人照合のうえフォロワー数を読む。
 *   - 正常に取れたら非負整数。ユーザー不在・統計欠落なら null。
 *   - スクリプト自体が無い（WAF チャレンジ等の短い応答）なら undefined（24時間キャッシュを null で汚さない）。
 * @param {unknown} html
 * @param {unknown} expectedUniqueId
 * @param {unknown} [expectedUserId]
 * @returns {{ userId: string, uniqueId: string, followerCount: number | null } | null | undefined}
 */
export function parseTtUserProfileHtml(html, expectedUniqueId, expectedUserId = '') {
  const body = typeof html === 'string' ? html : '';
  const wantUnique = String(expectedUniqueId || '').trim().replace(/^@/, '').toLowerCase();
  if (!body || !isTtUniqueId(wantUnique)) return null;
  const m = /<script\b[^>]*\bid=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i.exec(body);
  if (!m) return undefined;
  let parsed;
  try {
    parsed = JSON.parse(m[1]);
  } catch {
    return undefined;
  }
  const detail = obj(obj(obj(parsed)?.__DEFAULT_SCOPE__)?.['webapp.user-detail']);
  if (!detail) return undefined;
  const userInfo = obj(detail.userInfo);
  const user = obj(userInfo?.user);
  const stats = obj(userInfo?.stats);
  if (!user) return null;
  const resUnique = str(user.uniqueId).toLowerCase();
  if (!resUnique || resUnique !== wantUnique) return null;
  const rawUid = str(user.id);
  const resUid = /^\d{1,20}$/.test(rawUid) && rawUid !== '0' ? rawUid : '';
  const wantUid = String(expectedUserId || '').trim();
  if (/^\d{1,20}$/.test(wantUid) && wantUid !== '0' && (!resUid || resUid !== wantUid)) return null;
  const fcRaw = stats?.followerCount;
  const fc = typeof fcRaw === 'number'
    ? fcRaw
    : (typeof fcRaw === 'string' && /^\d{1,10}$/.test(fcRaw.trim()) ? Number(fcRaw.trim()) : NaN);
  const followerCount = Number.isInteger(fc) && fc >= 0 && fc <= 2_000_000_000 ? fc : null;
  return { userId: resUid, uniqueId: resUnique, followerCount };
}

/** 画像の URL として使ってよいか(https・TikTok の画像置き場) @param {unknown} url */
export function safeTtImageUrl(url) {
  const s = String(url || '').trim();
  let u;
  try {
    u = new URL(s);
  } catch {
    return '';
  }
  if (u.protocol !== 'https:') return '';
  if (!/(^|\.)tiktokcdn(?:-[a-z]{2})?\.com$|(^|\.)ibyteimg\.com$|(^|\.)ibytedtos\.com$/i.test(u.hostname)) return '';
  return s.length <= 2000 ? s : '';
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
/** 秒でも ms でも ms(読めなければ 0) @param {unknown} v */
function timeMs(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n > 1e12) return Math.floor(n);
  if (n > 1e9) return Math.floor(n * 1000);
  return 0;
}
/** url_list の最初の使える絵 @param {unknown} img */
function firstUrl(img) {
  const list = Array.isArray(obj(img)?.url_list) ? obj(img)?.url_list : [];
  for (const u of list || []) {
    const s = safeTtImageUrl(u);
    if (s) return s;
  }
  return '';
}

/**
 * GET /api-live/user/room/ → 配信の情報。形が違えば null。
 *   実測で確かめたのは data.user.roomId・data.liveRoom.status(2=配信中・4=配信なし)・data.liveRoom.liveRoomStats.userCount。
 *   題・開始・顔・名前の位置は未実測なので、無くても壊れないように拾う。
 * @param {unknown} json
 */
export function parseTtRoomInfo(json) {
  const d = obj(obj(json)?.data);
  if (!d) return null;
  const user = obj(d.user);
  const room = obj(d.liveRoom);
  if (!user && !room) return null;
  const roomId = str(user?.roomId ?? room?.roomId ?? room?.id_str);
  const status = Math.floor(num(room?.status ?? user?.status));
  const stats = obj(room?.liveRoomStats);
  const viewers = stats && Number.isFinite(Number(stats.userCount)) ? Math.floor(num(stats.userCount)) : null;
  const userId = str(user?.id);
  return {
    // 配信者の userId(コメントの人キー tt:<userId> とそろえる)
    userId: /^\d{1,20}$/.test(userId) && userId !== '0' ? userId : '',
    roomId: /^\d{5,20}$/.test(roomId) ? roomId : '',
    status,
    isLive: status === 2 && /^\d{5,20}$/.test(roomId),
    title: str(room?.title).slice(0, 200),
    name: str(user?.nickname).slice(0, 120),
    uniqueId: isTtUniqueId(user?.uniqueId) ? String(user?.uniqueId).toLowerCase() : '',
    iconUrl: safeTtImageUrl(user?.avatarThumb ?? user?.avatarMedium ?? '') || firstUrl(user?.avatarThumb),
    viewers,
    startedAtMs: timeMs(room?.startTime ?? room?.create_time),
  };
}

/**
 * ページ埋込の `<script id="SIGI_STATE">` から配信情報を取り出す（`/api-live/user/room/` が 403 のときのフォールバック）。
 * SPA 遷移直後に前配信の SIGI_STATE を誤採用しないよう、`expectedUniqueId` が指定されたときは一致を確認する。
 * @param {unknown} rawJson
 * @param {string} [expectedUniqueId]
 */
export function parseTtRoomInfoFromSigiState(rawJson, expectedUniqueId = '') {
  if (typeof rawJson !== 'string' || !rawJson.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  const lr = obj(obj(parsed)?.LiveRoom)?.liveRoomUserInfo;
  if (!lr) return null;
  const info = parseTtRoomInfo({ data: lr });
  if (!info) return null;
  const want = String(expectedUniqueId || '').trim().toLowerCase();
  if (want && info.uniqueId && info.uniqueId !== want) return null;
  return info;
}

// ---- ソケット ----

/**
 * 受信1通(PushFrame)→ { kind, payload, gzip }。msg 以外(hb 等)や形が違うものは null。
 * @param {Uint8Array} buf
 */
export function parseTtPushFrame(buf) {
  const f = new PbMsg(buf);
  const kind = f.str(7);
  const payload = f.bytes(8);
  if (kind !== 'msg' || !payload || !payload.length) return null;
  return { kind, payload, gzip: isGzip(payload) };
}

/**
 * 本体(gzip を解いたあと)→ メッセージの並び
 * @param {Uint8Array} body
 * @returns {{ type: string, payload: Uint8Array, msgId: string }[]}
 */
export function parseTtResponse(body) {
  const out = [];
  for (const m of new PbMsg(body).allMsg(1)) {
    const type = m.str(1);
    const payload = m.bytes(2);
    if (!/^Webcast[A-Za-z0-9]{1,60}$/.test(type) || !payload) continue;
    out.push({ type, payload, msgId: m.idStr(3) });
  }
  return out;
}

/**
 * 人(User)
 * @param {PbMsg} u
 */
export function parseTtUser(u) {
  const userId = u.idStr(1);
  if (!/^\d{1,20}$/.test(userId) || userId === '0') return null;
  const uniqueRaw = u.str(38);
  let iconUrl = '';
  for (const s of u.msg(9).allStr(1)) {
    iconUrl = safeTtImageUrl(s);
    if (iconUrl) break;
  }
  let followerCount = /** @type {number | null} */ (null);
  if (u.has(22)) {
    const fi = u.msg(22);
    if (fi.has(2)) {
      const n = fi.num(2);
      if (Number.isInteger(n) && n >= 0 && n <= 2_000_000_000) followerCount = n;
    }
  }
  return {
    userId,
    nickname: u.str(3).replace(/\s+/g, ' ').trim().slice(0, 80),
    uniqueId: isTtUniqueId(uniqueRaw) ? uniqueRaw : '',
    iconUrl,
    ...(followerCount != null ? { followerCount } : {}),
  };
}

/** 共通の部分(field 1)の時刻 ms @param {PbMsg} m @param {number} nowMs */
function commonTimeMs(m, nowMs) {
  const t = timeMs(m.msg(1).num(4));
  // ありえない時刻(1日より先・30日より前)は今の時刻にする
  return t && t < nowMs + 86_400_000 && t > nowMs - 30 * 86_400_000 ? t : nowMs;
}

/**
 * @param {{ userId: string, nickname: string, uniqueId: string, iconUrl: string, followerCount?: number }} u
 * @param {number} postedAtMs
 * @param {string} uniqueIdOfStream
 */
function baseRow(u, postedAtMs, uniqueIdOfStream) {
  return {
    channelId: `tt:${u.userId}`,
    name: u.nickname || (u.uniqueId ? `@${u.uniqueId}` : `TikTok${u.userId.slice(-4)}`),
    login: u.uniqueId,
    iconUrl: u.iconUrl,
    badges: /** @type {string[]} */ ([]),
    ts: '',
    postedAtMs,
    channel: String(uniqueIdOfStream || ''),
    color: '',
    ...(typeof u.followerCount === 'number' ? { followerCount: u.followerCount } : {}),
  };
}

/** スタンプ1個の表し方(TikTok のスタンプには名前が来ない・2026-11-09 PC 実測) */
export const TT_STAMP_TEXT = '[スタンプ]';

/** 本文の中のスタンプの記号(英字で始まる英数字と _ を [ ] で囲んだもの・例 [sagemoney] [smile]) */
const TT_INLINE_STAMP_RE = /\[[A-Za-z][A-Za-z0-9_]{0,39}\]/g;

/**
 * コメントについたスタンプの数。field 13 の繰り返し1つ=スタンプ1個
 * (13.2.1 = 数字の ID・13.2.2.1 = tiktokcdn の絵。2026-11-09 PC 実測で、本文が空の行も本文つきの行も同じ道筋)
 * @param {PbMsg} m
 */
export function ttStampCount(m) {
  let n = 0;
  for (const e of m.allMsg(13)) {
    const inner = e.msg(2);
    if (/^\d{1,20}$/.test(inner.str(1)) || inner.msg(2).allStr(1).some((u) => !!safeTtImageUrl(u))) n += 1;
  }
  return Math.min(n, 20);
}

/**
 * 本文の後ろにスタンプを並べる(本文の中の位置は来ているが値を未確認なので、後ろにまとめる)
 * @param {string} text
 * @param {number} stamps
 */
export function withTtStamps(text, stamps) {
  // 本文の中のスタンプの記号([sagemoney] などサブスクのスタンプ・[smile] など TikTok の絵文字)は
  //   TikTok の画面では絵になる。記号のまま吹き出しに出さず [スタンプ] にする(2026-12-05 PC 実ページ)。
  //   field 13 で数えた分は、本文で置き換えた分を引いて後ろに足す(二重にしない)。
  let replaced = 0;
  const body = String(text || '').replace(TT_INLINE_STAMP_RE, () => {
    replaced += 1;
    return TT_STAMP_TEXT;
  });
  const rest = Math.max(0, (Number(stamps) || 0) - replaced);
  if (!rest) return body;
  const tail = TT_STAMP_TEXT.repeat(rest);
  return body ? `${body} ${tail}` : tail;
}

const TT_FOLLOW_PHRASE = 'フォローしました';

/**
 * 共通(field 1)と人(field 2)以外の短い文字列に、ページが出したフォローの文言があるか。
 * 人の名前の中の同じ文字ではフォローにしない。
 * @param {Uint8Array} buf
 * @param {number} depth
 * @param {boolean} skipUserAndCommon
 */
function bytesHaveFollowPhrase(buf, depth, skipUserAndCommon) {
  if (depth > 4 || !(buf instanceof Uint8Array) || buf.length === 0 || buf.length > 8000) return false;
  for (const f of pbFields(buf)) {
    if (skipUserAndCommon && (f.no === 1 || f.no === 2)) continue;
    if (!(f.bytes instanceof Uint8Array) || f.bytes.length === 0 || f.bytes.length > 200) continue;
    const text = utf8(f.bytes).replace(/\s+/g, ' ').trim();
    if (text.length > 0 && text.length <= 80 && text.includes(TT_FOLLOW_PHRASE)) return true;
    if (depth < 4 && pbFields(f.bytes).length > 0 && bytesHaveFollowPhrase(f.bytes, depth + 1, false)) return true;
  }
  return false;
}

/**
 * WebcastSocialMessage のうち、ページが「フォローしました」と出しているものだけ。
 * チャット本文や入室(Member)はここでは見ない。
 * @param {Uint8Array} payload
 * @param {{ msgId?: string, uniqueId?: string, nowMs?: number }} ctx
 */
export function parseTtSocialFollow(payload, ctx = {}) {
  if (!(payload instanceof Uint8Array)) return null;
  const m = new PbMsg(payload);
  const u = parseTtUser(m.msg(2));
  if (!u) return null;
  const mid = String(ctx.msgId || '');
  if (!/^\d{1,20}$/.test(mid) || mid === '0') return null;
  // 2026-12-05 PC 実測: フォローは field 4(action)=1・表示文のキー(common 8.1)が pm_main_follow_message_viewer_2、
  //   シェアは action=3・キー pm_mt_guidance_share。画面の日本語「フォローしました」はキーから引いた文で、
  //   受信の中には英語の雛形しか無い=日本語の文だけを探していたのでフォローを1件も数えていなかった(follows 0)。
  const action = m.has(4) ? m.num(4) : null;
  const key = m.msg(1).msg(8).str(1);
  const isFollow = action === 1 || /(?:^|_)follow(?:_|$)/.test(key) || bytesHaveFollowPhrase(payload, 0, true);
  if (!isFollow || action === 3 || /share/.test(key)) return null;
  const postedAtMs = commonTimeMs(m, Number(ctx.nowMs) || Date.now());
  return {
    id: `tt-f-${mid}`,
    ...baseRow(u, postedAtMs, ctx.uniqueId || ''),
    text: TT_FOLLOW_PHRASE,
    kind: 'follow',
    amount: 0,
    currency: '',
    isSystem: true,
    commentType: 'followNotice',
    skipVoice: true,
  };
}

/**
 * WebcastChatMessage → 記録の1行
 * @param {Uint8Array} payload
 * @param {{ msgId?: string, uniqueId?: string, nowMs?: number }} ctx
 */
export function parseTtChat(payload, ctx = {}) {
  const m = new PbMsg(payload);
  const u = parseTtUser(m.msg(2));
  if (!u) return null;
  const text = withTtStamps(m.str(3).replace(/\s+/g, ' ').trim(), ttStampCount(m)).slice(0, 500);
  if (!text) return null;
  const mid = String(ctx.msgId || '');
  if (!/^\d{1,20}$/.test(mid) || mid === '0') return null;
  const postedAtMs = commonTimeMs(m, Number(ctx.nowMs) || Date.now());
  return { id: `tt-${mid}`, ...baseRow(u, postedAtMs, ctx.uniqueId || ''), text, kind: 'text', amount: 0, currency: '' };
}

/**
 * 見ている本人(ログイン中の人)。ページの __UNIVERSAL_DATA_FOR_REHYDRATION__ の webapp.app-context.user(2026-12-23 実ページで項目名を確認)
 * @param {unknown} jsonText
 * @returns {{ userId: string, nickname: string, uniqueId: string, iconUrl: string } | null} ログインしていなければ null
 */
export function parseTtViewer(jsonText) {
  /** @type {any} */
  let u;
  try {
    u = obj(obj(obj(obj(JSON.parse(String(jsonText || '')))?.__DEFAULT_SCOPE__)?.['webapp.app-context'])?.user);
  } catch {
    return null;
  }
  const userId = str(u?.uid);
  if (!/^\d{1,20}$/.test(userId) || userId === '0') return null;
  const uniqueId = str(u.uniqueId);
  const avatars = Array.isArray(u.avatarUri) ? u.avatarUri : [u.avatarUri];
  return {
    userId,
    nickname: str(u.nickName).replace(/\s+/g, ' ').trim().slice(0, 80),
    uniqueId: isTtUniqueId(uniqueId) ? uniqueId : '',
    iconUrl: avatars.map((/** @type {unknown} */ a) => safeTtImageUrl(a)).find(Boolean) || '',
  };
}

/**
 * 自分が送ったコメント → 記録の1行(受信には返ってこないので、送信が受け付けられたときに作る)
 * @param {{ userId: string, nickname: string, uniqueId: string, iconUrl: string }} viewer
 * @param {{ text: string, msgId?: string, uniqueId?: string, nowMs: number }} ctx
 */
export function ttOwnChatRow(viewer, ctx) {
  const text = withTtStamps(String(ctx.text || '').replace(/\s+/g, ' ').trim(), 0).slice(0, 500);
  if (!text) return null;
  const mid = String(ctx.msgId || '');
  return {
    id: /^\d{1,20}$/.test(mid) && mid !== '0' ? `tt-${mid}` : `tt-own-${viewer.userId}-${ctx.nowMs}`,
    ...baseRow(viewer, ctx.nowMs, ctx.uniqueId || ''),
    text,
    kind: 'text',
    amount: 0,
    currency: '',
  };
}

/**
 * コメントを捨てた理由(計器で漏れの原因を見るため)
 * @param {Uint8Array} payload
 * @param {string} msgId
 * @returns {'no-user' | 'no-text' | 'no-id' | 'other'}
 */
export function ttChatDropReason(payload, msgId) {
  const m = new PbMsg(payload);
  if (!parseTtUser(m.msg(2))) return 'no-user';
  if (!m.str(3).trim() && !ttStampCount(m)) return 'no-text';
  if (!/^\d{1,20}$/.test(String(msgId || '')) || msgId === '0') return 'no-id';
  return 'other';
}

/**
 * @typedef {{ id: string, name: string, diamond: number, combo: boolean, type: number, imageUrl: string }} TtGiftInfo
 */

/**
 * gift/list → giftId → 情報(日本語の名前・コイン・連打できるか・絵)
 * @param {unknown} json
 * @returns {TtGiftInfo[]}
 */
export function parseTtGiftList(json) {
  const gifts = obj(obj(json)?.data)?.gifts;
  /** @type {TtGiftInfo[]} */
  const out = [];
  for (const g0 of Array.isArray(gifts) ? gifts : []) {
    const g = obj(g0);
    const id = str(g?.id);
    if (!g || !/^\d{1,12}$/.test(id)) continue;
    out.push({
      id,
      name: str(g.name).replace(/\s+/g, ' ').slice(0, 60),
      diamond: Math.floor(num(g.diamond_count)),
      combo: g.combo === true,
      type: Math.floor(num(g.type)),
      imageUrl: firstUrl(g.image) || firstUrl(g.icon),
    });
    if (out.length >= 3000) break;
  }
  return out;
}

/**
 * WebcastGiftMessage → ギフトの1件(連打のまとめ前)
 * @param {Uint8Array} payload
 * @param {{ gifts?: Map<string, TtGiftInfo>, nowMs?: number, msgId?: string }} [ctx]
 */
export function parseTtGift(payload, ctx = {}) {
  const m = new PbMsg(payload);
  const u = parseTtUser(m.msg(7));
  if (!u) return null;
  const det = m.msg(15);
  const giftId = m.idStr(2) || det.idStr(5);
  if (!/^\d{1,12}$/.test(giftId) || giftId === '0') return null;
  const info = ctx.gifts?.get(giftId);
  const type = det.has(11) ? det.num(11) : info?.type ?? 0;
  const diamond = det.num(12) || info?.diamond || 0;
  let imageUrl = '';
  for (const s of det.msg(1).allStr(1)) {
    imageUrl = safeTtImageUrl(s);
    if (imageUrl) break;
  }
  // 英語の名前らしい field 16 は、文字として読めるときだけ控えに使う(日本語の名前は一覧から)
  const en = det.str(16).replace(/\s+/g, ' ').trim();
  const name = info?.name || (/^[\p{L}\p{N} '’&!.-]{1,40}$/u.test(en) ? en : '') || 'ギフト';
  return {
    user: u,
    giftId,
    // 0 は「番号なし」と同じ(そのまま番号にすると、2回目の連打を1回目の続きとして捨てる)
    groupId: m.idStr(11).replace(/^0$/, ''),
    // 連打の番号(groupId)が無いギフトは、受信の番号で1件ずつ見分ける(同じ人が同じギフトを2回贈っても2件)
    msgId: /^\d{1,20}$/.test(String(ctx.msgId || '')) ? String(ctx.msgId) : '',
    count: Math.min(100000, Math.max(1, m.num(5) || 1)),
    repeatEnd: m.num(9) === 1,
    // 連打できるギフト = 一覧の combo か type 1(TikTok の連打ギフト)
    combo: info ? info.combo : type === 1,
    diamond,
    name,
    imageUrl: imageUrl || info?.imageUrl || '',
    postedAtMs: commonTimeMs(m, Number(ctx.nowMs) || Date.now()),
  };
}

/**
 * 同じギフトかどうかの見分けの番号。連打は groupId(途中の枠を1回にまとめる)。
 * 連打できないギフトで groupId が無いときだけ受信の番号を使う(連打の枠ごとに番号が変わるので連打には使わない)。
 * @param {{ groupId: string, combo: boolean, msgId?: string }} g
 */
function ttGiftSeq(g) {
  if (g.groupId) return g.groupId;
  return !g.combo && g.msgId ? `m${g.msgId}` : '';
}

/**
 * ギフト1件(数えると決まったもの)→ 記録の1行
 * @param {NonNullable<ReturnType<typeof parseTtGift>>} g
 * @param {string} uniqueIdOfStream
 */
export function ttGiftRow(g, uniqueIdOfStream) {
  const amount = g.diamond * g.count;
  // 連打の番号(groupId)が無い連打は、数えた時刻で1回ずつ見分ける(同じ人が同じギフトを2回連打しても2件)
  const seq = ttGiftSeq(g) || (g.combo && g.postedAtMs > 0 ? `c${Math.floor(g.postedAtMs)}` : '0');
  return {
    id: `tt-g-${g.user.userId}-${seq}-${g.giftId}`,
    ...baseRow(g.user, g.postedAtMs, uniqueIdOfStream),
    text: `${g.name}${g.count > 1 ? ` ×${g.count}` : ''}`,
    kind: amount > 0 ? 'superchat' : 'text',
    amount,
    currency: amount > 0 ? TT_CURRENCY : '',
    giftName: g.name,
    ...(g.imageUrl ? { giftImageUrl: g.imageUrl } : {}),
    ...(g.count > 1 ? { giftCount: g.count } : {}),
  };
}

/**
 * 連打ギフトのまとめ役。同じ人・同じ連打(groupId)・同じギフトは、終わりの印(repeatEnd)が来たとき
 * (来なければ最後の受信から TT_COMBO_WAIT_MS 後)に、最後の個数で1回だけ数える(途中の分を重ねない)。
 * 連打できないギフトはすぐ数える。
 * @param {{ waitMs?: number }} [opts]
 */
export function createTtComboTracker(opts = {}) {
  const waitMs = Number(opts.waitMs) > 0 ? Number(opts.waitMs) : TT_COMBO_WAIT_MS;
  /** @type {Map<string, { g: NonNullable<ReturnType<typeof parseTtGift>>, at: number }>} */
  const pending = new Map();
  /** @type {Set<string>} */
  const done = new Set();
  // 連打の番号(groupId)が無い連打は見分けの番号が毎回同じ(人|空|ギフト)。終わったあとずっと捨てると、
  //   同じ人が同じギフトをもう一度連打したときに数えられない。終わってから waitMs のあいだだけ、遅れて来た枠として捨てる。
  /** @type {Map<string, number>} */
  const doneAt = new Map();
  const remember = (/** @type {string} */ k, /** @type {number} */ now) => {
    if (k.includes('||')) {
      doneAt.set(k, now);
      if (doneAt.size > 5000) doneAt.delete(/** @type {string} */ (doneAt.keys().next().value));
      return;
    }
    done.add(k);
    if (done.size > 5000) done.delete(/** @type {string} */ (done.values().next().value));
  };
  return {
    /**
     * @param {NonNullable<ReturnType<typeof parseTtGift>>} g
     * @param {number} now
     * @returns {NonNullable<ReturnType<typeof parseTtGift>>[]} いま数えるもの
     */
    push(g, now) {
      const k = `${g.user.userId}|${ttGiftSeq(g)}|${g.giftId}`;
      if (done.has(k)) return [];
      const endedAt = doneAt.get(k);
      if (endedAt !== undefined) {
        if (now - endedAt < waitMs) {
          doneAt.set(k, now); // 遅れて続く枠のあいだは捨て続ける
          return [];
        }
        doneAt.delete(k); // 間が空いた=新しい連打
      }
      if (g.repeatEnd || !g.combo) {
        const prev = pending.get(k);
        pending.delete(k);
        remember(k, now);
        // 終わりの印の個数が途中より小さく来たときは、見た中で一番大きい数にする
        return [prev && prev.g.count > g.count ? { ...g, count: prev.g.count } : g];
      }
      const prev = pending.get(k);
      pending.set(k, { g: prev && prev.g.count > g.count ? { ...g, count: prev.g.count } : g, at: now });
      return [];
    },
    /** 待ちきれなかった連打を数える @param {number} now @param {boolean} [all] 全部(止めるとき) */
    flushDue(now, all = false) {
      const out = [];
      for (const [k, p] of pending) {
        if (all || now - p.at >= waitMs) {
          pending.delete(k);
          remember(k, now);
          out.push(p.g);
        }
      }
      return out;
    },
    get size() {
      return pending.size;
    },
  };
}

/**
 * WebcastRoomUserSeqMessage → 視聴数と、配信中の視聴者の順位(score つき)
 * @param {Uint8Array} payload
 */
export function parseTtRoomUserSeq(payload) {
  const m = new PbMsg(payload);
  const viewers = m.has(3) ? m.num(3) : null;
  /** @type {{ rank: number, name: string, xp: number, iconUrl: string }[]} */
  const rows = [];
  for (const r of m.allMsg(2)) {
    const u = parseTtUser(r.msg(2));
    if (!u) continue;
    const name = u.nickname || (u.uniqueId ? `@${u.uniqueId}` : '');
    if (!name) continue;
    rows.push({ rank: r.num(3) || rows.length + 1, name, xp: r.num(1), iconUrl: u.iconUrl });
    if (rows.length >= 100) break;
  }
  rows.sort((a, b) => a.rank - b.rank);
  return { viewers, rows };
}

/** WebcastMemberMessage → 視聴数(無ければ null) @param {Uint8Array} payload */
export function parseTtMemberViewers(payload) {
  const m = new PbMsg(payload);
  return m.has(3) ? m.num(3) : null;
}

/**
 * WebcastLikeMessage → 累計いいね数(無ければ null)。
 *   2026-12-05 PC 実測: field 2 = 今回押された数(15 や 1)、field 3 = 累計(16025→16040→…・画面の 16.0K と一致)。
 *   field 4 は届いていなかった(以前は 4 を読んでいて、いいねの数が一度も出ていなかった)。
 * @param {Uint8Array} payload
 */
export function parseTtLikeTotal(payload) {
  const m = new PbMsg(payload);
  return m.has(3) ? m.num(3) : null;
}

// ---- 配信キー ----

/** 配信キー: tt.<名前(小文字)>.<roomId> @param {string} uniqueId @param {{ roomId?: string | null }} [opts] */
export function buildTtStreamKey(uniqueId, opts = {}) {
  const u = String(uniqueId || '').toLowerCase();
  const r = String(opts.roomId ?? '');
  return isTtUniqueId(u) && /^\d{5,20}$/.test(r) ? `tt.${u}.${r}` : '';
}
/** @param {unknown} key */
export function isTtStreamKey(key) {
  const m = /^tt\.([a-z0-9_.]{2,24})\.(\d{5,20})$/.exec(String(key || ''));
  return !!m && isTtUniqueId(m[1]);
}
/** 配信キー → 名前 @param {unknown} key */
export function ttUniqueIdOfStreamKey(key) {
  const m = /^tt\.([a-z0-9_.]{2,24})\.(\d{5,20})$/.exec(String(key || ''));
  return m && isTtUniqueId(m[1]) ? m[1] : '';
}

/**
 * メッセージの中身の共通の部分(field 1)にある部屋の番号(1.3)。無ければ ''。
 *   ★ページのソケットは配信を移っても使い回される(URL が ws_reuse_supplement・room_id は最初の部屋のまま)。
 *   どの部屋のメッセージかは URL ではなくこれで見分ける(2026-11-12 りんくの PC: 移った先で記録0件・「ログインしていない」の誤表示)。
 * @param {Uint8Array | null | undefined} payload
 */
export function ttMessageRoomId(payload) {
  const r = new PbMsg(payload).msg(1).idStr(3);
  return /^\d{5,20}$/.test(r) ? r : '';
}

/** ソケットの URL から room_id(webcast-ws の口でなければ '') @param {unknown} url */
export function ttRoomIdOfSocketUrl(url) {
  let u;
  try {
    u = new URL(String(url || ''));
  } catch {
    return '';
  }
  if (u.protocol !== 'wss:' || !/(^|\.)tiktok\.com$/i.test(u.hostname) || !/^webcast/i.test(u.hostname)) return '';
  const r = String(u.searchParams.get('room_id') || '');
  return /^\d{5,20}$/.test(r) ? r : '';
}
