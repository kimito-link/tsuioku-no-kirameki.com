/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画ページで読んだコメントを、配信の記録の行(ytIdbStore の行)と同じ形にすること
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー
 * 【書けるstorageキー】なし(呼び出し側がカードの videoRows に入れる)
 * 【正本宣言】動画のコメントを会場モード・マーケHTML・コメビュに渡す行の形はこのファイル
 *
 * v0.1.2263(りんく 11-27「会場モードでもコメント確認できるようにしたい」・マーケHTMLが「コメントが0件です」):
 *   動画は配信ではないので記録(IndexedDB)の行が無い。横の欄のサムネイルと同じページの行を、記録の行の形にして
 *   同じ読み口(ytNicoShim の fetchStreamRows・書き出しの読み口)から返す。記録が1件でもある配信は、これまでどおり記録を使う。
 *   過去のコメントなので skipVoice(読み上げ・吹き出しで「いま来た」にしない)を付ける。
 */
import { safeSlice } from '../htmlText.js';

/** 動画1本で渡す行の上限(ページの読み取りの上限と同じ) */
export const VIDEO_ROWS_CAP = 200;

/**
 * v0.1.2319(りんく 12-01「記録が — のまま」): このPCに読み込んだコメントの件数(親コメントと返信・本文のある行・同じ commentId は1件)。
 *   横の欄の「記録」の正本。投稿者ごとの合計(behavior.commentsTotal)は 80 人で止まり、同じ人が二重に入ると倍になっていた。
 *   数え方は videoCommentRowsForStore と同じ(上限なし)。
 * @param {readonly any[] | null | undefined} comments
 * @returns {number}
 */
export function videoCommentReadCount(comments) {
  const list = Array.isArray(comments) ? comments : [];
  const seen = new Set();
  let n = 0;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    if (!c || typeof c !== 'object' || !String(c.text || '').trim()) continue;
    const cid = String(c.commentId || '').trim();
    if (cid) {
      if (seen.has(cid)) continue;
      seen.add(cid);
    }
    n += 1;
  }
  return n;
}

/**
 * 2026-12-22: 読み込んだコメントのうち返信の件数(videoCommentReadCount と同じ数え方・上限なし)。返信かどうかは videoCommentRowsForStore と同じ決め方。
 *   横の欄の一番上の「コメント N 件・返信 M 件」の返信の正本。前は 200 行で切った videoRows から数えていたので、201 行目より後の返信が抜けていた。
 * @param {readonly any[] | null | undefined} comments
 * @returns {number}
 */
export function videoCommentReadReplyCount(comments) {
  const list = Array.isArray(comments) ? comments : [];
  const seen = new Set();
  let n = 0;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    if (!c || typeof c !== 'object' || !String(c.text || '').trim()) continue;
    const cid = String(c.commentId || '').trim();
    if (cid) {
      if (seen.has(cid)) continue;
      seen.add(cid);
    }
    if (Number(c.replyLevel) > 0 || c.replyToName || c.replyTo || c.parentId) n += 1;
  }
  return n;
}

/** ページが出した数(0 以上の整数)だけ残す。無い・数でないときは null(作った数を入れない) @param {unknown} v */
function likeCountOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** ページが出した時期か(「2 週間前」「2 weeks ago」)。再生位置(1:05)や空は false @param {string} t */
const isAgeText = (t) => /前$|\bago$/i.test(t);

const DAY_MS = 86_400_000;
/** 時期の単位と、その単位を使い始める古さ。大きい順。長さは parseYtCommentAgeMs(ytVideoWatchMeta.js)と同じ。
 *   YouTube は 13 日前まで日で出す(実ページ kKl0E22tU78)ので、週は 14 日から。読んですぐ戻すとページと同じ文字になる
 * @type {readonly [Intl.RelativeTimeFormatUnit, number, number][]} */
const AGE_UNITS = [
  ['year', 365 * DAY_MS, 365 * DAY_MS],
  ['month', 30 * DAY_MS, 30 * DAY_MS],
  ['week', 7 * DAY_MS, 14 * DAY_MS],
  ['day', DAY_MS, DAY_MS],
  ['hour', 3_600_000, 3_600_000],
  ['minute', 60_000, 60_000],
  ['second', 1000, 0],
];
const AGE_FORMAT = new Intl.RelativeTimeFormat('ja');

/**
 * 控えの行から、席に出す時刻の文字を戻す。再生位置は控えた文字のまま、時期は書かれた時刻からいまの「N 週間前」を作る。
 *   控えの postedAtMs は、時刻が不明な行には控えたときの時刻が入る。時期に直すのは、ページが時期を出していた行(postedAtKnown)だけ。
 *   postedAtKnown が無い前の版の YouTube の控えは、控えた時刻より 1 分以上前のものだけ本当の時刻とみなす(不明の行の差は並び順の最大 20 秒)。
 * @param {any} r
 * @param {number} nowMs
 * @returns {string} 分からなければ ''
 */
export function storedVideoCommentTimeText(r, nowMs) {
  if (r.replayTimeText) return String(r.replayTimeText);
  const at = Number(r.postedAtMs);
  const known = r.postedAtKnown === true || (r.platform === 'youtube' && Number(r.archivedAt) - at >= 60_000);
  if (!known || !(at > 0)) return '';
  const age = Math.max(1000, nowMs - at);
  for (const [unit, len, from] of AGE_UNITS) if (age >= from) return AGE_FORMAT.format(-Math.floor(age / len), unit);
  return '';
}

/**
 * @param {readonly any[] | null | undefined} comments ページから読んだ行(親コメントと返信)
 * @param {{ videoId?: string, platform?: string, nowMs?: number, cap?: number }} [opts]
 *   cap: 渡す行の上限(既定 VIDEO_ROWS_CAP)。v0.1.2310: マーケHTML の控え(videoCommentArchive.js)は 20,000 件まで渡す
 * @returns {any[]} 古い順(記録の行と同じ並び)
 */
export function videoCommentRowsForStore(comments, opts = {}) {
  const list = Array.isArray(comments) ? comments : [];
  const cap = Number(opts.cap) > 0 ? Math.floor(Number(opts.cap)) : VIDEO_ROWS_CAP;
  const vid = String(opts.videoId || '').trim();
  const platform = String(opts.platform || '').trim();
  const now = Number.isFinite(Number(opts.nowMs)) && Number(opts.nowMs) > 0 ? Number(opts.nowMs) : Date.now();
  // 2026-12-09: 親の番号だけ持つ返信(YouTube)にも、コメビュで「↩ 親の名前」が出るよう、同じ束の親の名前を引く
  /** @type {Map<string, string>} */
  const nameById = new Map();
  for (const c of list) {
    const cid = String(c?.commentId || '').trim();
    const nm = String(c?.name || c?.handle || '').trim();
    if (cid && nm) nameById.set(cid, nm);
  }
  /** @type {any[]} */
  const out = [];
  const seen = new Set();
  /** 同じ時刻に書かれた行の数(先の行ほど新しくする) @type {Map<number, number>} */
  const tiesAt = new Map();
  for (let i = 0; i < list.length && out.length < cap; i += 1) {
    const c = list[i];
    if (!c || typeof c !== 'object') continue;
    const text = String(c.text || '').trim();
    if (!text) continue;
    const cid = String(c.commentId || '').trim();
    const pk = cid ? `vid:${vid}:${cid}` : `vid:${vid}:${i}`;
    if (seen.has(pk)) continue;
    seen.add(pk);
    const posted = Number(c.postedAtMs ?? c.at);
    // ページに出ている順(YouTube の「新しい順」なら新しいものが先)を保つため、同じ時刻は先の行ほど新しくする
    const base = Number.isFinite(posted) && posted > 0 ? Math.floor(posted) : now;
    // 録画: その 1 件が書かれた時刻が分かる行は、その時刻のまま(並びの番号を引くと長い録画で何十秒もずれる)
    const written = Math.floor(Number(c.writtenAtMs)) || 0;
    const tie = tiesAt.get(written) || 0;
    if (written > 0) tiesAt.set(written, tie + 1);
    const at = written > 0 ? written - tie : base - i;
    const timeText = String(c.timeText || '').trim();
    const channelId = String(c.channelId || '').trim();
    const handle = String(c.handle || '').trim();
    out.push({
      pk,
      // ニコ動の行は再生位置を timeText に持つ
      replayTimeText: String(c.replayTimeText || (/^\d+:\d{2}/.test(timeText) ? timeText : '')),
      id: cid || pk,
      videoId: vid,
      text: safeSlice(text, 600),
      name: String(c.name || handle || '').trim().slice(0, 80),
      channelId: channelId || (handle ? handle : ''),
      ...(handle ? { handle } : {}),
      ...(String(c.login || '').trim() && String(c.login).trim().length <= 40 ? { login: String(c.login).trim() } : {}),
      iconUrl: /^https:\/\//i.test(String(c.avatarUrl || '')) ? String(c.avatarUrl) : '',
      recordedAt: at,
      postedAtMs: at,
      ...(written > 0 ? { writtenAtKnown: true } : {}),
      ...(posted > 0 && (c.postedAtKnown === true || isAgeText(timeText)) ? { postedAtKnown: true } : {}),
      // 本文の中の動画の時刻(「1:03」)。席では投稿の時期より先に出す
      ...(Array.isArray(c.timeMarks) && c.timeMarks.length ? { timeMarks: c.timeMarks.slice(0, 5) } : {}),
      ...(Array.isArray(c.emotes) && c.emotes.length ? { emotes: c.emotes.slice(0, 40) } : {}),
      kind: 'text',
      skipVoice: true,
      videoComment: true,
      ...(c.isCreator === true ? { isCreator: true } : {}),
      ...(c.verified === true ? { verified: true } : {}),
      ...(c.artist === true ? { artist: true } : {}),
      ...(Number(c.replyLevel) > 0 || c.replyToName || c.replyTo || c.parentId ? {
        replyLevel: 1,
        parentId: String(c.parentId || ''),
        ...(c.replyToName || c.replyTo || nameById.get(String(c.parentId || ''))
          ? { replyToName: String(c.replyToName || c.replyTo || nameById.get(String(c.parentId || ''))) }
          : {}),
      } : {}),
      ...(c.paid || c.giftName || Number(c.amount) > 0 ? {
        paid: true,
        giftName: String(c.giftName || ''),
        amount: Number(c.amount) > 0 ? Number(c.amount) : 0,
        ...(Number(c.giftCount) > 1 ? { giftCount: Number(c.giftCount) } : {}),
      } : {}),
      // 2026-12-06(りんく「顔に その人のコメントへの反応(いいね数・返信数)を出す」): 記録の箱へもページが出した数をそのまま残す。
      //   落としていたため、箱から戻した横の欄では全員 👍0・💬0 になり顔のバッジが出なかった(実ページで 318 人とも 0)
      ...(likeCountOrNull(c.likeCount) != null ? { likeCount: likeCountOrNull(c.likeCount) } : {}),
      ...(String(c.likes || '').trim() ? { likes: String(c.likes).trim().slice(0, 20) } : {}),
      ...(likeCountOrNull(c.replyCount) != null ? { replyCount: likeCountOrNull(c.replyCount) } : {}),
      ...(platform ? { platform } : {}),
    });
  }
  out.sort((a, b) => a.recordedAt - b.recordedAt);
  return out;
}

/**
 * 記録の読み口の差し替え: 記録の行があればそのまま、無ければ同じ動画のカードの行。
 * @param {readonly any[] | null | undefined} recorded 記録(IndexedDB)の行
 * @param {any} cardWrap 動画カードの置き場の値({ videoId, card: { videoRows } })
 * @param {string} videoId
 * @returns {any[]}
 */
export function recordedRowsOrVideoRows(recorded, cardWrap, videoId) {
  const rows = Array.isArray(recorded) ? recorded : [];
  if (rows.length) return rows;
  const vid = String(videoId || '').trim();
  if (!vid || !cardWrap || typeof cardWrap !== 'object') return rows;
  const key = String(cardWrap.identityKey || cardWrap.videoId || '').trim();
  if (key !== vid) return rows;
  const vr = cardWrap.card && Array.isArray(cardWrap.card.videoRows) ? cardWrap.card.videoRows : [];
  return vr.length ? vr : rows;
}

/**
 * v0.1.2263: 記録の行が無いとき、置き場にあるどの動画のカード(YouTube・録画/動画のサービス)でも、鍵の合うカードの行を使う。
 *   background(会場の頼み)と横の欄・書き出し(shim)が同じこの1つを使う。
 * @param {readonly any[] | null | undefined} recorded
 * @param {readonly any[]} cardWraps 置き場の値の並び(無いものは null)
 * @param {string} videoId 配信・録画・動画の鍵
 * @param {string} [contentKind]
 * @returns {any[]}
 */
export function recordedRowsOrAnyVideoCardRows(recorded, cardWraps, videoId, contentKind = '') {
  const rows = Array.isArray(recorded) ? recorded : [];
  // ライブは記録の行だけ。live_replay は記録があればそれを残し、空なら下で動画カードへ落とす
  if (contentKind === 'live') return rows;
  if (rows.length && contentKind !== 'video') return rows;
  const vid = String(videoId || '').trim();
  const list = Array.isArray(cardWraps) ? cardWraps : [];
  for (const w of list) {
    const got = recordedRowsOrVideoRows([], w, vid);
    if (got.length) return got;
  }
  return contentKind === 'video' ? [] : rows;
}
