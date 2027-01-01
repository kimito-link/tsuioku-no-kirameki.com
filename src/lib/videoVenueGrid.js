// videoVenueGrid.js — 会場モードの「動画のページ」だけに出す、席+吹き出しの並び(純関数・DOM なし・通信なし)。
// v0.1.2270(TNKC-50・りんく 11-27 承認の見た目の案 v3): 動画では、全員の吹き出しを最初から出す(漫画のように読める)。
//   並びは横の欄と同じ新しい順(compareVideoRows・2026-12-07)。1段。ライブの会場は使わない。
import { compareVideoRows } from './viewerBehavior.js';
import { commentSentiment } from './commentSentiment.js';
import { classifyCommentEmotion, summarizeVenueMood, compareEmotionWarmFirst } from './commentEmotionHeatmap.js';
import { parseLikeText, sumCommentLikes } from './likeText.js';
import { commentMetaLineOf } from './commentMetaLine.js';
import { withoutHiddenNegative } from './negativeVisibility.js';
import { isVideoReplyOnlyAuthor, videoRepliesReceivedBy } from './videoWatch/videoReplyAuthor.js';
import { videoReplyCountOf } from './videoWatch/videoReplyTally.js';
import { videoPersonName } from './videoWatch/videoPersonName.js';
import { videoFeedPhase, VIDEO_FEED_COMMENTS_OFF } from './videoWatch/videoCommentFeedBar.js';
import { safeSlice } from './htmlText.js';
import { copyPersonIdentityFields } from './influentialViewer.js';
import { personFaceKey } from './personFaceKey.js';

/** 「新しい」の段に入れる古さの上限(7日) */
export const VIDEO_GRID_NEW_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** 「少し前」の段に入れる古さの上限(60日) */
export const VIDEO_GRID_RECENT_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
/** 一度に出す席の上限(会場の重さを増やしすぎない) */
export const VIDEO_GRID_MAX_SEATS = 120;

export const VIDEO_GRID_LEGEND = '枠の色と印はコメントの気持ちです。赤が前向き、灰がふつう、青がきつい言葉です';
/** コメント欄がまだ読み込まれていないときの案内(横の欄のカードと同じ言葉)。ライブ空会場の文言は使わない */
// v0.1.2329(りんく「何をすれば並ぶのか分からない」): 何をすれば並ぶかを先に言う
// 2026-12-06(りんく「待っていれば自動で増えていく、に変えて」): 横の欄を開いているあいだ自動で続きを読むようになったので、スクロールを頼まない
export const VIDEO_GRID_EMPTY_HINT = '待っていると、コメントを書いた人が自動でここに並びます。';
/** 0.1.2388 までに保存したカードの案内(いまの言い方に直す) */
export const VIDEO_GRID_EMPTY_HINT_LEGACY_SCROLL = '下へスクロールすると、コメントを書いた人がここに並びます。';
/** 録画のチャットを読むサービス(Twitch・Kick)と、再生するまで並ばない録画があるツイキャス(2026-12-29 本物のページで確認) */
export const VIDEO_GRID_EMPTY_HINT_REPLAY = '再生すると、チャットを書いた人がここに並びます。';
/** v0.1.2329: まだコメントを読めない録画・動画 */
export const VIDEO_GRID_EMPTY_HINT_UNREAD = 'この動画のコメントは、まだ読めません。';
/**
 * ツイキャスのメンバーシップ限定の録画(ページに「メンバーシップ限定」の鍵が出ていて、入会していないと動画もコメントも見えない)。
 *   「まだ読めません」だと、待てば読めるように聞こえるので、本当の理由を言う(2026-12-04 実測: 824111653・843382496)。
 */
export const VIDEO_GRID_EMPTY_HINT_MEMBERS = 'メンバーシップ限定の録画なので、入会していないとコメントは読めません。';
/** 合言葉つきのツイキャスの録画 */
export const VIDEO_GRID_EMPTY_HINT_PASSCODE = '合言葉つきの録画なので、合言葉を入れるまでコメントは読めません。';
/** v0.1.2329: ニコニコ動画(ページを開いた時点で読める分は読み込み済み) */
export const VIDEO_GRID_EMPTY_HINT_NICO = 'この動画には、まだコメントがありません。';
/** Instagram の投稿(コメントの数が 0 と分かっているとき) */
export const VIDEO_GRID_EMPTY_HINT_POST = 'この投稿には、まだコメントがありません。';
const REPLAY_PLATFORMS = new Set(['twitch', 'kick', 'twitcasting']);
const UNREAD_PLATFORMS = new Set(['abema', 'tiktok', 'showroom', 'mixch', 'whowatch']);
/** コメントを読む仕組みがまだ無いサービス。待っても並ばないので「読み込み中」と言わない */
const NEVER_READ_PLATFORMS = new Set(['abema', 'showroom', 'mixch']);
/** @param {unknown} platform @returns {boolean} */
export const isVideoCommentsNeverRead = (platform) => NEVER_READ_PLATFORMS.has(String(platform || ''));
/** Shorts（/shorts/）でコメントパネルがまだ開いていないときの案内 */
export const VIDEO_GRID_EMPTY_HINT_SHORTS = '右のコメントボタンを押すと、ここに書いた人が並びます。';

/**
 * 空の動画会場・横の欄の案内。Shorts のページだけ Shorts 用の言葉。通常動画・ライブは従来のまま。
 * @param {{ sourceUrl?: unknown, isShorts?: unknown, emptyHint?: unknown, platform?: unknown }} [input]
 * @returns {string}
 */
export function videoGridEmptyHint(input) {
  const src = input && typeof input === 'object' ? input : {};
  const preset = String(src.emptyHint || '').trim();
  if (preset === VIDEO_GRID_EMPTY_HINT_LEGACY_SCROLL && src.isShorts !== true) return VIDEO_GRID_EMPTY_HINT;
  if ([VIDEO_GRID_EMPTY_HINT_SHORTS, VIDEO_GRID_EMPTY_HINT, VIDEO_GRID_EMPTY_HINT_MEMBERS, VIDEO_GRID_EMPTY_HINT_PASSCODE, VIDEO_GRID_EMPTY_HINT_POST].includes(preset)) return preset;
  if (src.isShorts === true) return VIDEO_GRID_EMPTY_HINT_SHORTS;
  const platform = String(src.platform || '').trim().toLowerCase();
  if (platform === 'niconico') return VIDEO_GRID_EMPTY_HINT_NICO;
  if (REPLAY_PLATFORMS.has(platform)) return VIDEO_GRID_EMPTY_HINT_REPLAY;
  if (UNREAD_PLATFORMS.has(platform)) return VIDEO_GRID_EMPTY_HINT_UNREAD;
  try {
    const u = new URL(String(src.sourceUrl || ''), 'https://www.youtube.com');
    if (/^\/shorts\/[A-Za-z0-9_-]{11}(?:\/|$)/.test(u.pathname)) return VIDEO_GRID_EMPTY_HINT_SHORTS;
  } catch {
    /* URL が取れなければ通常の案内 */
  }
  return VIDEO_GRID_EMPTY_HINT;
}

/**
 * 読めずに止まっているあいだは、「待っていると並びます」「まだ読めません」を出さない(理由と「もう一度読む」は読み込みの状態の行が言う)。
 *   コメントボタンを押す・メンバーシップ限定のように、その人がすることや本当の理由を言う案内は残す。
 * @param {string} hint
 * @param {import('./videoWatch/videoCommentFeedBar.js').VideoCommentFeedState | null | undefined} feed
 */
export function videoGridHintWhileFeed(hint, feed) {
  if (feed?.error === VIDEO_FEED_COMMENTS_OFF) return ''; // オフなら、ボタンを押しても待っても並ばない
  const generic = hint === VIDEO_GRID_EMPTY_HINT || hint === VIDEO_GRID_EMPTY_HINT_UNREAD;
  return generic && ['failed', 'wall'].includes(videoFeedPhase(feed)) ? '' : hint;
}

/**
 * 動画の会場に席を出す人か。匿名は入れない。
 * 本文がある人に加え、名前か顔があり commentCount > 0 の人も同じ名簿に入れる
 * (本文の読み取りだけが落ちても、顔の列と席が分かれない)。
 * commentCount が無い行は、今までどおり本文が無いと席にしない。
 * @param {any} row
 * @returns {boolean}
 */
export function isVideoSeatEligibleAuthor(row) {
  if (!row || row.isAnonymous) return false;
  const id = String(row.id || '').trim();
  if (!id) return false;
  const hasText = Array.isArray(row.comments)
    && row.comments.some((/** @type {any} */ c) => String(c?.text || '').trim());
  if (hasText) return true;
  const name = String(row.name || '').trim();
  const avatar = String(row.avatarUrl || '').trim();
  return Number(row.commentCount) > 0 && !!(name || avatar);
}

/**
 * 会場・横の欄の会場に席を作る人。2026-12-09: 書いたものが全部返信の人は席を作らない
 *   (返信は親コメントの席の下に顔つきで出る・videoReplyAuthor.js)。顔の列(videoSurfacePeople)には今までどおり出る。
 * @param {any} row
 */
export function isVideoSeatAuthor(row) {
  return isVideoSeatEligibleAuthor(row) && !isVideoReplyOnlyAuthor(row) && !hasOnlyHiddenTexts(row);
}

/** 本文のあるコメントが、いまの設定では1件も出ない人か。空の席が残ると「何か隠れている」と分かるので席を作らない。 */
function hasOnlyHiddenTexts(/** @type {any} */ row) {
  const said = (Array.isArray(row.comments) ? row.comments : []).filter((/** @type {any} */ c) => String(c?.text || '').trim());
  return said.length > 0 && withoutHiddenNegative(said).length === 0;
}

/**
 * 席の数(isVideoSeatAuthor)。
 * @param {unknown} rows
 * @returns {number}
 */
export function videoSeatEligibleAuthorCount(rows) {
  return (Array.isArray(rows) ? rows : []).filter(isVideoSeatAuthor).length;
}


/**
 * @typedef {{
 *   key: string,
 *   userId: string,
 *   tileUserId: string,
 *   faceKey: string,
 *   channelId?: string,
 *   handle?: string,
 *   login?: string,
 *   name: string,
 *   avatarUrl: string,
 *   channelUrl?: string,
 *   text: string,
 *   timeLabel: string,
 *   timeKind: 'play' | 'relative' | '',
 *   likeLabel: string,
 *   likeBand: '' | 'mid' | 'high',
 *   sentiment: 'positive' | 'neutral' | 'negative',
 *   emotion: import('./commentEmotionHeatmap.js').CommentEmotion,
 *   lastAt: number,
 *   count: number,
 *   giftCount: number,
 *   recentTexts: string[],
 *   recentMetas: string[],
 *   replyCount?: number,
 *   replies?: { id: string, name: string, text: string, kind: 'creator' | 'viewer', handle?: string, avatarUrl?: string, verified?: boolean }[],
 *   likeTotal?: number,
 * }} VideoGridSeat
 * @typedef {{ band: number, hint: string, seats: VideoGridSeat[] }} VideoGridBand
 * @typedef {{ bands: VideoGridBand[], seatCount: number, legend: string, sig: string, mood: import('./commentEmotionHeatmap.js').VenueMoodSummary, moodColors: string[], topicsHtml?: string, topicsSig?: string }} VideoGridModel
 */

/**
 * 「00:21」「0:03:10」「1:05」を「0:21」「3:10」「1:05」に。再生位置でなければ ''。
 * @param {unknown} raw
 * @returns {string}
 */
export function playTimeLabel(raw) {
  const s = String(raw ?? '').trim();
  const m = s.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return '';
  let h = 0;
  let min = Number(m[1]);
  let sec = Number(m[2]);
  if (m[3] != null) {
    h = Number(m[1]);
    min = Number(m[2]);
    sec = Number(m[3]);
  }
  if (min > 59 && m[3] != null) return '';
  if (sec > 59) return '';
  if (h > 0) return `${h}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

/**
 * 吹き出しの時刻: 再生位置(録画のチャットの時刻・コメントの中の 1:05 など)が分かればそれ、無ければ「2週間前」のような時刻。
 * @param {any} c
 * @returns {{ label: string, kind: 'play' | 'relative' | '' }}
 */
export function videoCommentTimeLabel(c) {
  const t = String(c?.timeText || '').trim();
  const asPlay = playTimeLabel(t);
  if (asPlay) return { label: asPlay, kind: 'play' };
  const marks = Array.isArray(c?.timeMarks) ? c.timeMarks : [];
  for (const m of marks) {
    const p = playTimeLabel(m);
    if (p) return { label: p, kind: 'play' };
  }
  if (t) return { label: t, kind: 'relative' };
  return { label: '', kind: '' };
}

/**
 * 高評価の数(likeCount があればそれ、無ければ表示の文字を読む)。0・分からない → null。
 * @param {any} c
 * @returns {{ n: number, label: string } | null}
 */
export function videoCommentLikes(c) {
  const count = Number(c?.likeCount);
  if (Number.isFinite(count) && count > 0) return { n: Math.floor(count), label: `👍${Math.floor(count).toLocaleString('ja-JP')}` };
  const text = String(c?.likes || '').trim();
  const p = parseLikeText(text);
  if (p.state !== 'ok' || p.value == null || !(p.value > 0)) return null;
  const shown = p.exact ? p.value.toLocaleString('ja-JP') : text.replace(/\s+/g, '');
  return { n: p.value, label: `👍${shown}` };
}

/**
 * 枠の太さ(高評価が多いほど少し目立つ)。4以上 'mid'・10以上 'high'。
 * @param {number | null | undefined} n
 * @returns {'' | 'mid' | 'high'}
 */
export function likeBandOf(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '';
  if (v >= 10) return 'high';
  if (v >= 4) return 'mid';
  return '';
}

/**
 * 席の札に使う id。YouTube のチャンネル id(UC…・24 文字)は、ライブの席と同じ札の決まりでは匿名の id に見えて顔が出ないので、
 *   ライブの席と同じく @ を外したハンドル(例 KatuMa-x3g)を使う。ハンドルが無ければ元の id。
 * @param {any} r
 * @returns {string}
 */
export function tileUserIdOf(r) {
  const handle = String(r?.handle || '').trim() || (String(r?.name || '').trim().startsWith('@') ? String(r.name).trim() : '');
  const h = handle.replace(/^@/, '').trim();
  return h || String(r?.id || '').trim();
}

/**
 * その人が書いたコメントの件数(席と応援者トップで同じ数え方)。
 * @param {any} r
 */
export function videoRowCommentCount(r) {
  return Math.max(1, Math.floor(Number(r?.commentCount) || 0) || (Array.isArray(r?.comments) ? r.comments.length : 0));
}

/**
 * その人のコメントがもらった反応の合計(席の札・応援者トップ・横の欄の顔で同じ数え方)。
 * いいねの正本は sumCommentLikes(likeText.js)・返信の数の正本は videoReplyCountOf(videoReplyTally.js)
 * @param {any} r
 * @returns {{ likes: number, replies: number }}
 */
export function videoRowReactions(r) {
  return { likes: sumCommentLikes(r?.comments) ?? 0, replies: videoReplyCountOf(r) };
}

/**
 * 席に描く中身を比べるための文字列。lastAt は読み直しのたびに ms で動くので1時間単位にする。
 * @param {VideoGridSeat} seat
 * @returns {string}
 */
export function videoSeatSig(seat) {
  return JSON.stringify({ ...seat, lastAt: Math.floor(seat.lastAt / 3600000) });
}

/**
 * 横の欄と同じ動画のボード(buildViewerBehaviorBoard の結果・contentKind:'video')から、会場の席と吹き出しを作る。
 * 動画のボードでなければ null(ライブでは使わない)。
 * @param {any} board
 * @param {{ nowMs?: number, maxSeats?: number }} [opts]
 * @returns {VideoGridModel | null}
 */
export function buildVideoVenueGridModel(board, opts = {}) {
  if (!board || typeof board !== 'object' || board.contentKind !== 'video') return null;
  const max = Math.max(1, Math.floor(Number(opts.maxSeats) || VIDEO_GRID_MAX_SEATS));
  /** @type {any[]} */
  const all = Array.isArray(board.rows) ? board.rows : [];
  const rows = all
    .filter(isVideoSeatAuthor)
    .slice()
    .sort((a, b) => compareVideoRows(a, b, board.platform))
    .slice(0, max);
  /** @type {VideoGridBand[]} */
  const bands = [];
  for (const r of rows) {
    const comments = withoutHiddenNegative(Array.isArray(r.comments) ? r.comments : []);
    // 席の吹き出しは、その人が自分で書いたコメント(返信でないもの)を先に。返信は親の席の下に出ている
    const c = comments.find((/** @type {any} */ x) => String(x?.text || '').trim() && !String(x?.parentId || '').trim())
      || comments.find((/** @type {any} */ x) => String(x?.text || '').trim());
    const time = videoCommentTimeLabel(c);
    const likes = videoCommentLikes(c);
    const text = String(c?.text || '').replace(/\s+/g, ' ').trim();
    const recent = comments
      .map((/** @type {any} */ x) => ({ text: String(x?.text || '').replace(/\s+/g, ' ').trim(), meta: commentMetaLineOf(x) }))
      .filter((/** @type {{ text: string }} */ x) => x.text)
      .slice(0, 5);
    /** @type {VideoGridSeat} */
    const seat = copyPersonIdentityFields({
      key: `u:${String(r.id).trim()}`,
      userId: String(r.id).trim(),
      tileUserId: tileUserIdOf(r),
      faceKey: personFaceKey(r.id), // 札の id はハンドルなので、顔は横の欄・コメビュと同じ鍵で決める
      name: String(r.name || '').trim(),
      avatarUrl: /^https?:/i.test(String(r.avatarUrl || '')) ? String(r.avatarUrl).trim() : '',
      // v0.1.2308: 顔と名前から、その人のアカウントへ飛べるように(ライブの席と同じ。https だけ・描く側でサービスごとに安全か確かめる)
      channelUrl: /^https:\/\//i.test(String(r.channelUrl || '')) ? String(r.channelUrl).trim() : '',
      text,
      timeLabel: time.label,
      timeKind: time.kind,
      likeLabel: likes ? likes.label : '',
      likeBand: likes ? likeBandOf(likes.n) : '',
      emotion: classifyCommentEmotion(text),
      sentiment: commentSentiment(text),
      lastAt: Number(r.pageAt) > 0 ? Math.floor(Number(r.pageAt)) : 0,
      count: videoRowCommentCount(r),
      giftCount: Math.max(0, Math.floor(Number(r.giftCount) || 0)), // 応援者ランキングと人物の詳細が同じ数を出す
      recentTexts: recent.map((/** @type {{ text: string }} */ x) => x.text),
      // v0.1.2272(TNKC-49): recentTexts と同じ並びの小さな 1 行(返信先・👍)。発言パネルで本文の下に出す
      recentMetas: recent.map((/** @type {{ meta: string }} */ x) => x.meta),
      ...(() => {
        // 2026-12-09(りんく「返信は親の下にぶらさげる」「本人のサムネ・アカウント情報も」): 受けた返信を古い順に1つの一覧にし、
        //   返した人の顔・@ハンドル・✓・チャンネルの住所も持たせる(videoReplyAuthor.js が描く)
        const allReplies = withoutHiddenNegative(videoRepliesReceivedBy(r)).map((/** @type {any} */ x) => ({
          id: String(x.channelId || x.id || '').trim(),
          name: videoPersonName(x.name, x.handle) || '視聴者',
          text: safeSlice(String(x.text || '').replace(/\s+/g, ' ').trim(), 140),
          kind: /** @type {'creator' | 'viewer'} */ (x.kind === 'creator' || x.isCreator === true ? 'creator' : 'viewer'),
          ...(String(x.handle || '').trim() ? { handle: String(x.handle).trim() } : {}),
          ...(/^https:\/\//i.test(String(x.channelUrl || '')) ? { channelUrl: String(x.channelUrl).trim() } : {}),
          ...(/^https:\/\//i.test(String(x.avatarUrl || '')) ? { avatarUrl: String(x.avatarUrl) } : {}),
          ...(x.verified === true ? { verified: true } : {}),
        }));
        const { likes: likeSum, replies: replyCount } = videoRowReactions(r);
        return {
          ...(replyCount > 0 ? { replyCount } : {}),
          ...(allReplies.length ? { replies: allReplies.slice(0, 10) } : {}),
          ...(likeSum > 0 ? { likeTotal: likeSum } : {}),
        };
      })(),
    }, r);
    let cur = bands[0];
    if (!cur) {
      cur = { band: 0, hint: '', seats: [] };
      bands.push(cur);
    }
    cur.seats.push(seat);
  }
  // 新しい順の1段(段は分けない)。
  for (const b of bands) b.hint = `新しい順です。${b.seats.length.toLocaleString('ja-JP')}人`;
  const seatCount = rows.length;
  // v0.1.2271(TNKC-52): 描く項目・ホバーに渡す項目(件数・最近の発言・札の id など)を全部入れる。どれかが変われば描き直す
  //   lastAt は読み直しのたびに ms で動くことがあるので、1 時間単位で比べる(ホバーの「N日前」には十分)
  const emotions = bands.flatMap((b) => b.seats.map((s) => s.emotion));
  const mood = summarizeVenueMood(emotions);
  // 席・吹き出しの順は維持し、帯だけ新しい空気帯と同じ温度順にする。
  const moodColors = [...emotions].sort((a, b) => compareEmotionWarmFirst(a, b)).map((e) => e.color);
  // いまの話題は場の空気の帯（atmosphere compact）だけに出す。ここでは出さない（二重表示を防ぐ）。
  const sig = JSON.stringify({
    seats: bands.map((b) => ({ ...b, seats: b.seats.map(videoSeatSig) })),
    mood: mood.summaryLabel,
  });
  return { bands, seatCount, legend: VIDEO_GRID_LEGEND, sig, mood, moodColors };
}

// id の比べ方: 大文字小文字・先頭のアットマーク・サービスの印(tw: など)の違いは同じ id とみる。名前は使わない
function idNorm(/** @type {unknown} */ v) {
  return String(v ?? '').trim().toLowerCase().replace(/^u:/, '').replace(/^[a-z]{2,3}:/, '').replace(/^@/, '');
}
function nameNorm(/** @type {unknown} */ v) {
  return String(v ?? '').trim().toLowerCase().replace(/^@/, '');
}

/**
 * v0.1.2271(TNKC-52 #2): 上の顔を押したとき、どの席へ飛ぶか。-1 は飛ばない(普段のクリックのまま)。
 *   ・顔に id(内部の番号・札の id の行・title の id の部分)があれば、id が同じ席だけ(名前が同じでも id が違えば別人として飛ばない)
 *   ・顔に id が無いときだけ名前で補い、同じ名前の席が 1 つだけのときに限る
 * @param {{ uid?: unknown, ids?: readonly unknown[], names?: readonly unknown[] }} face  ids は顔の札に出ている id(ハンドルなど)
 * @param {readonly { key: string, uid: string, name: string }[]} units
 * @returns {number}
 */
export function pickVideoGridJumpTarget(face, units) {
  const list = Array.isArray(units) ? units : [];
  const ids = new Set([face?.uid, ...(Array.isArray(face?.ids) ? face.ids : [])].map(idNorm).filter(Boolean));
  if (ids.size) return list.findIndex((u) => ids.has(idNorm(u.uid)) || ids.has(idNorm(u.key)));
  const names = new Set((Array.isArray(face?.names) ? face.names : []).map(nameNorm).filter(Boolean));
  if (!names.size) return -1;
  /** @type {number[]} */
  const hits = [];
  list.forEach((u, i) => { if (names.has(nameNorm(u.name))) hits.push(i); });
  return hits.length === 1 ? hits[0] : -1;
}
