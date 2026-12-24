/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ニコニコ動画の通常動画で、ページがすでに受け取った JSON(コメント・ギフト・ニコニ広告)を
 *   YouTube 通常動画と同じ「コメント1件の形」(videoCommentDetail.js)と「人の形」にそろえる読み方
 * 【この箱に入らないもの】fetch / storage / chrome.* / DOM / 新しい Observer・タイマー・通信
 * 【書けるstorageキー】なし
 * 【正本宣言】ニコ動の動画ページのコメント本文・ニコる・>>番号・ギフト・ニコニ広告の読み方はこのファイル
 *
 * v0.1.2280(りんく 11-29「ニコニコ動画を YouTube 通常動画と同じ体験に」):
 *   ・コメント本文・再生位置(vposMs)・ニコる数(→👍の枠)・>>番号(→返信先)は、ページが自分で読んだ nvcomment の応答から。
 *   ・ギフト・ニコニ広告は、ページが自分で読んだ nicoad の応答(gift/effects・pickup_supporters・totalGiftPoint)から。
 *   ・こちらから新しく取りに行かない。数字は作らない(無い項目は出さない)。
 *   ・ニコ動のコメントの投稿者 id はハッシュ(184 と同じ扱い)。画面に id の断片を出さない(AGENTS §3.5)ので、名前は「名無しさん」。
 */
import { safeSlice } from '../htmlText.js';

/** 属性に載せるコメントの上限(新しい順)。ページがすでに受け取った JSON の分だけ。新しい通信はしない。属性が大きくなりすぎないよう 2000 件まで。 */
export const NICO_VIDEO_COMMENT_ROWS_CAP = 2000;
/** 1件の本文の上限(属性と保存の大きさを抑える) */
export const NICO_VIDEO_COMMENT_TEXT_MAX = 160;
/** 属性に載せるギフトの上限(新しい順。無料の投票ギフトが何十件も並んでコメントの席が押し出されないように) */
export const NICO_VIDEO_GIFTS_CAP = 10;
/** ハッシュ id の人に付ける名前(id の断片を画面に出さない) */
export const NICO_VIDEO_ANON_NAME = '名無しさん';

/** @param {unknown} id */
function isNumericId(id) {
  return /^\d{1,16}$/.test(String(id ?? '').trim());
}

/**
 * 再生位置(ミリ秒)→「1:05」「1:02:03」。分からなければ ''。
 * @param {unknown} ms
 * @returns {string}
 */
export function nicoVposLabel(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return '';
  const total = Math.floor(n / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * 本文の「>>123」(全角も)を返信先の番号に。無ければ ''。
 * @param {unknown} body
 * @returns {string}
 */
export function nicoReplyToNo(body) {
  const s = String(body ?? '');
  const m = s.match(/(?:>>|＞＞)\s*([0-9０-９]{1,9})/);
  if (!m) return '';
  return m[1].replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

/**
 * @typedef {{
 *   no: number,
 *   userId: string,
 *   text: string,
 *   vposMs: number | null,
 *   nicoru: number,
 *   postedAtMs: number,
 *   fork: string,
 * }} NicoVideoCommentRow
 */

/**
 * ページがすでに受け取った nvcomment の応答から、コメントの行を新しい順に。投稿者コメント(owner)は除く。
 * @param {any} json
 * @param {number} [cap]
 * @returns {NicoVideoCommentRow[]}
 */
export function nicoVideoCommentRowsFromNvcommentJson(json, cap = NICO_VIDEO_COMMENT_ROWS_CAP) {
  const root = json && typeof json === 'object' ? json : {};
  const threads = Array.isArray(root?.data?.threads) ? root.data.threads : Array.isArray(root?.threads) ? root.threads : [];
  const limit = Number.isFinite(Number(cap)) && Number(cap) > 0 ? Math.floor(Number(cap)) : NICO_VIDEO_COMMENT_ROWS_CAP;
  /** @type {NicoVideoCommentRow[]} */
  const out = [];
  for (const th of threads) {
    const fork = String(th?.fork || th?.forkLabel || '').toLowerCase();
    if (fork === 'owner') continue;
    const comments = Array.isArray(th?.comments) ? th.comments : [];
    for (const c of comments) {
      const userId = String(c?.userId || '').trim();
      const text = safeSlice(String(c?.body ?? '').replace(/\s+/g, ' ').trim(), NICO_VIDEO_COMMENT_TEXT_MAX);
      if (!userId || !text) continue;
      const vpos = Number(c?.vposMs);
      out.push({
        no: Math.max(0, Math.floor(Number(c?.no) || 0)),
        userId,
        text,
        vposMs: Number.isFinite(vpos) && vpos >= 0 ? Math.floor(vpos) : null,
        nicoru: Math.max(0, Math.floor(Number(c?.nicoruCount) || 0)),
        postedAtMs: Date.parse(String(c?.postedAt || '')) || 0,
        fork: fork || 'main',
      });
    }
  }
  out.sort((a, b) => b.postedAtMs - a.postedAtMs || b.no - a.no);
  return out.slice(0, limit);
}

/**
 * @typedef {{ userId: string, name: string, avatarUrl: string, itemName: string, point: number }} NicoVideoGift
 * @typedef {{ userId: string, name: string, role: 'adTop' | 'adRecent' | 'giftTop' | 'giftRecent' }} NicoVideoSupporter
 */

/**
 * ページがすでに受け取った「動画のギフト」の応答(api.nicoad…/nage_video/<id>/gift/effects)から、贈った人とギフト。
 * @param {any} json
 * @param {number} [cap]
 * @returns {NicoVideoGift[]}
 */
export function nicoVideoGiftsFromEffectsJson(json, cap = NICO_VIDEO_GIFTS_CAP) {
  const list = Array.isArray(json?.data?.effects) ? json.data.effects : [];
  /** @type {NicoVideoGift[]} */
  const out = [];
  for (const e of list) {
    const thumb = String(e?.supporterThumbnailUrl || '');
    const m = thumb.match(/\/usericon\/(?:s\/)?\d+\/(\d+)\.(?:jpg|png|gif)/i);
    const userId = m && isNumericId(m[1]) ? m[1] : '';
    const name = String(e?.supporterName || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const itemName = String(e?.itemName || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!itemName || (!userId && !name)) continue;
    out.push({
      userId,
      name,
      avatarUrl: /^https:\/\//i.test(thumb) ? thumb.split('?')[0] : '',
      itemName,
      point: Math.max(0, Math.floor(Number(e?.point) || 0)),
    });
    if (out.length >= cap) break;
  }
  return out;
}

/**
 * ページがすでに受け取った「貢献者」の応答(pickup_supporters)から、ニコニ広告・ギフトのいちばん/最近の人。
 * @param {any} json
 * @returns {NicoVideoSupporter[]}
 */
export function nicoVideoSupportersFromPickupJson(json) {
  const s = json?.data?.supporters && typeof json.data.supporters === 'object' ? json.data.supporters : {};
  /** @type {NicoVideoSupporter[]} */
  const out = [];
  for (const [key, role] of /** @type {const} */ ([['adTopSupporter', 'adTop'], ['adRecentSupporter', 'adRecent'], ['giftTopSupporter', 'giftTop'], ['giftRecentSupporter', 'giftRecent']])) {
    const p = s[key];
    const userId = isNumericId(p?.userId) ? String(p.userId) : '';
    const name = String(p?.supporterName || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!userId && !name) continue;
    out.push({ userId, name, role });
  }
  return out;
}

/**
 * ページの総ギフトポイント(totalGiftPoint の応答)。読めなければ null。
 * @param {any} json
 * @returns {number | null}
 */
export function nicoVideoTotalGiftPoint(json) {
  const n = Number(json?.data?.totalPoint);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/**
 * 属性(data-nlsb-nico-video-comments)に載せる短い形。
 * @param {NicoVideoCommentRow[]} rows
 * @returns {string}
 */
export function packNicoVideoCommentRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return '';
  try {
    return JSON.stringify({ v: 1, c: list.map((r) => [r.no, r.userId, r.vposMs, r.nicoru, r.postedAtMs, r.text, r.fork === 'easy' ? 1 : 0]) });
  } catch {
    return '';
  }
}

/**
 * @param {string} raw
 * @returns {NicoVideoCommentRow[]}
 */
export function unpackNicoVideoCommentRows(raw) {
  const s = String(raw || '').trim();
  if (!s) return [];
  try {
    const j = JSON.parse(s);
    const rows = Array.isArray(j?.c) ? j.c : [];
    /** @type {NicoVideoCommentRow[]} */
    const out = [];
    for (const r of rows) {
      if (!Array.isArray(r)) continue;
      const userId = String(r[1] || '').trim();
      const text = String(r[5] || '').trim();
      if (!userId || !text) continue;
      const vpos = r[2] == null ? NaN : Number(r[2]);
      out.push({
        no: Math.max(0, Math.floor(Number(r[0]) || 0)),
        userId,
        text: safeSlice(text, NICO_VIDEO_COMMENT_TEXT_MAX),
        vposMs: Number.isFinite(vpos) && vpos >= 0 ? Math.floor(vpos) : null,
        nicoru: Math.max(0, Math.floor(Number(r[3]) || 0)),
        postedAtMs: Math.max(0, Math.floor(Number(r[4]) || 0)),
        fork: r[6] === 1 ? 'easy' : 'main',
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * 応援(ギフト・ニコニ広告)の属性(data-nlsb-nico-video-support)を、来た応答の分だけ書き足す。
 * @param {string} prevRaw いまの属性の値
 * @param {{ gifts?: NicoVideoGift[], supporters?: NicoVideoSupporter[], totalGiftPoint?: number | null }} add
 * @returns {string}
 */
export function mergeNicoVideoSupportAttr(prevRaw, add) {
  const prev = unpackNicoVideoSupport(prevRaw);
  const next = {
    v: 1,
    g: Array.isArray(add?.gifts) ? add.gifts : prev.gifts,
    s: Array.isArray(add?.supporters) ? add.supporters : prev.supporters,
    t: add?.totalGiftPoint != null ? add.totalGiftPoint : prev.totalGiftPoint,
  };
  try {
    return JSON.stringify(next);
  } catch {
    return String(prevRaw || '');
  }
}

/**
 * @param {string} raw
 * @returns {{ gifts: NicoVideoGift[], supporters: NicoVideoSupporter[], totalGiftPoint: number | null }}
 */
export function unpackNicoVideoSupport(raw) {
  /** @type {{ gifts: NicoVideoGift[], supporters: NicoVideoSupporter[], totalGiftPoint: number | null }} */
  const empty = { gifts: [], supporters: [], totalGiftPoint: null };
  const s = String(raw || '').trim();
  if (!s) return empty;
  try {
    const j = JSON.parse(s);
    const t = j?.t == null ? NaN : Number(j.t);
    return {
      gifts: Array.isArray(j?.g) ? j.g.filter((/** @type {any} */ g) => g && typeof g === 'object' && g.itemName).slice(0, NICO_VIDEO_GIFTS_CAP) : [],
      supporters: Array.isArray(j?.s) ? j.s.filter((/** @type {any} */ x) => x && typeof x === 'object' && (x.userId || x.name)).slice(0, 4) : [],
      totalGiftPoint: Number.isFinite(t) && t >= 0 ? Math.floor(t) : null,
    };
  } catch {
    return empty;
  }
}

const SUPPORTER_ROLE_TEXT = Object.freeze({
  adTop: '📣 ニコニ広告（この動画の貢献1位）',
  adRecent: '📣 ニコニ広告（最近の貢献）',
  giftTop: '🎁 ギフト（この動画の貢献1位）',
  giftRecent: '🎁 ギフト（最近の貢献）',
});

/** @param {string} userId */
function personIdOf(userId) {
  return String(userId || '').trim();
}

/**
 * コメント・ギフト・ニコニ広告を、横の欄と会場がそのまま使える「人」と「コメント1件」(videoCommentDetail の形)にする。
 *   人: { userId, name, avatarUrl, commentCount, giftCount, postedAtMs }
 *   コメント: { commentId, userId, text, timeText(再生位置), likeCount(ニコる), at, replyTo('>>123'), giftName, paid }
 *   並びだけに使う「表示の古さ」pageAgeMs(YouTube の v0.1.2269 と同じ項目): コメントは書かれてからの時間、
 *   ギフト・ニコニ広告はページにいま出ている貢献なので 0(先頭)。時刻そのものは作らない(at は空のまま)。
 * @param {{ rows?: NicoVideoCommentRow[], support?: ReturnType<typeof unpackNicoVideoSupport>, nowMs?: number }} input
 * @returns {{ authors: any[], comments: any[], replyCount: number, nicoruCount: number, giftCount: number, adCount: number }}
 */
export function nicoVideoPeopleAndComments(input) {
  const rows = Array.isArray(input?.rows) ? input.rows : [];
  const support = input?.support || { gifts: [], supporters: [], totalGiftPoint: null };
  const nowMs = Number(input?.nowMs) > 0 ? Math.floor(Number(input?.nowMs)) : 0;
  /** @type {Map<string, any>} */
  const people = new Map();
  /** @type {any[]} */
  const comments = [];
  let replyCount = 0;
  let nicoruCount = 0;
  let giftCount = 0;
  let adCount = 0;
  const personOf = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ avatarUrl) => {
    let p = people.get(id);
    if (!p) {
      // コメントの応答には名前が無い(数字の id の人も)。id を名前に出さない(AGENTS §3.5)。顔は数字の id から出る
      p = { userId: id, name: name || NICO_VIDEO_ANON_NAME, avatarUrl: avatarUrl || '', commentCount: 0, giftCount: 0, postedAtMs: 0 };
      people.set(id, p);
    } else {
      if (name && (!p.name || p.name === NICO_VIDEO_ANON_NAME)) p.name = name;
      if (avatarUrl && !p.avatarUrl) p.avatarUrl = avatarUrl;
    }
    return p;
  };
  for (const r of rows) {
    const id = personIdOf(r.userId);
    if (!id) continue;
    const p = personOf(id, '', '');
    p.commentCount += 1;
    if (r.postedAtMs > p.postedAtMs) p.postedAtMs = r.postedAtMs;
    if (nowMs > 0 && r.postedAtMs > 0) {
      const age = Math.max(0, nowMs - r.postedAtMs);
      if (p.pageAgeMs == null || age < p.pageAgeMs) p.pageAgeMs = age;
    }
    const to = nicoReplyToNo(r.text);
    if (to) replyCount += 1;
    if (r.nicoru > 0) nicoruCount += 1;
    comments.push({
      // main と easy は番号が別々に数えられる(同じ番号がある)ので、easy は別の名前にする
      commentId: r.fork === 'easy' ? `easy${r.no}` : `no${r.no}`,
      userId: id,
      text: r.text,
      timeText: r.vposMs == null ? '' : nicoVposLabel(r.vposMs),
      likeCount: r.nicoru > 0 ? r.nicoru : null,
      at: r.postedAtMs || null,
      ...(to ? { replyTo: `>>${to}` } : {}),
      ...(r.fork === 'easy' ? { badge: 'かんたんコメント' } : {}),
    });
  }
  support.gifts.forEach((g, i) => {
    const id = personIdOf(g.userId) || `gift:${g.name}`;
    const p = personOf(id, g.name, g.avatarUrl);
    p.giftCount += 1;
    if (nowMs > 0) p.pageAgeMs = 0;
    giftCount += 1;
    comments.push({
      commentId: `gift${i}`,
      userId: id,
      text: `🎁 ${g.itemName}`,
      giftName: g.itemName,
      ...(g.point > 0 ? { paid: `${g.point.toLocaleString('ja-JP')}pt` } : {}),
    });
  });
  // 2026-12-22: 「この動画の貢献1位」と「最近の貢献」は枠の名前で、広告の回数ではない。同じ人が両方にいる
  //   (広告した人が1人だけの動画など)ときは、ニコニ広告 1 件として1位の行だけ残す(2 件にしない)
  /** @type {Set<string>} */
  const adPeople = new Set();
  support.supporters.forEach((s) => {
    const id = personIdOf(s.userId) || `sup:${s.name}`;
    const isAd = s.role === 'adTop' || s.role === 'adRecent';
    if (isAd && adPeople.has(id)) return;
    if (isAd) adPeople.add(id);
    const p = personOf(id, s.name, '');
    if (nowMs > 0) p.pageAgeMs = 0;
    if (isAd) adCount += 1;
    if (isAd) p.giftCount += 1;
    comments.push({
      commentId: `sup-${s.role}`,
      userId: id,
      text: SUPPORTER_ROLE_TEXT[s.role],
      ...(isAd ? { giftName: 'ニコニ広告' } : {}),
    });
  });
  // 1件ごとの行にも、上で分かった名前と顔を付ける。付けないと会場が番号(nvc:…・gift:…)を名前として出す
  for (const c of comments) {
    const p = people.get(c.userId);
    c.name = p.name;
    if (p.avatarUrl) c.avatarUrl = p.avatarUrl;
  }
  return { authors: [...people.values()], comments, replyCount, nicoruCount, giftCount, adCount };
}
