// ytCommentNextPage.js — YouTube のコメントの続き(/youtubei/v1/next の応答)を、横の欄・会場が使う1行の形にする純関数。
// v0.1.2303(りんく 11-30「ユーザーはすべてのこめんとがみたいはず」・会議 council/yt-all-comments-PLAN.md)。
// 形の根拠: 2026-11-30 PC の実測(REOL ヒビカセ・ログインなし)。
//   コメント本体 = frameworkUpdates.entityBatchUpdate.mutations[].payload.commentEntityPayload
//   並び       = onResponseReceivedEndpoints[].(reloadContinuationItemsCommand|appendContinuationItemsAction).continuationItems
//                [].commentThreadRenderer.commentViewModel.commentViewModel.commentKey(= commentEntityPayload.key)
//   続き       = continuationItems の最後の continuationItemRenderer.continuationEndpoint.continuationCommand.token
//   件数       = commentsHeaderRenderer.commentsCount.runs[0].text(最初の1回だけ)
//   関連動画も同じ /next で来る(targetId 'watch-next-feed')ので、targetId で見分ける。
// ★外部の形は変わる前提: 形を確かめてから使い、壊れた1件だけ捨てる。読めなければ isComments:false(呼び出し側は今までの DOM 読みのまま)。
import { isYtChannelId, parentYtCommentId, parseYtCommentAgeMs, parseYtCommentPublishedAtMs, YT_COMMENT_TEXT_MAX } from './ytVideoWatchMeta.js';
import { ytMessageFromCommentContent } from './ytChatEmote.js';
import { parseYtReplyCountLabel } from './ytReplyCount.js';
import { safeSlice } from '../htmlText.js';
import { videoPersonName } from '../videoWatch/videoPersonName.js';

/** 1 回の応答で読むコメントの上限(実測は 20 件。形が崩れて大量に来ても止める) */
const PAGE_ROW_MAX = 500;

/** @param {unknown} targetId */
function isCommentTarget(targetId) {
  const t = String(targetId || '');
  // ショートの続きは targetId が shorts-engagement-panel-comments-section（2026-12 実測）。
  // comments-section を含まないので、ここを外すと応答を失敗にして「0 件・続きを読めませんでした」で止まる。
  return t === 'comments-section'
    || t.startsWith('comment-replies-item')
    || t.startsWith('engagement-panel-comments')
    || t.includes('comments-section');
}

/**
 * 続きのトークンと、そのトークンを送る先。apiUrl が /browse なら browse、/next なら next。無ければ ''。
 * @param {any} item
 * @returns {{ token: string, api: '' | 'next' | 'browse' }}
 */
function continuationOfItem(item) {
  const r = item && typeof item === 'object' ? item.continuationItemRenderer : null;
  if (!r || typeof r !== 'object') return { token: '', api: '' };
  const ep = r.continuationEndpoint || r.button?.buttonRenderer?.command || null;
  const t = ep?.continuationCommand?.token || '';
  if (!(typeof t === 'string' && t.length > 8 && t.length < 8000)) return { token: '', api: '' };
  const url = String(ep?.commandMetadata?.webCommandMetadata?.apiUrl || '');
  const api = url.includes('/youtubei/v1/browse') ? 'browse' : (url.includes('/youtubei/v1/next') ? 'next' : '');
  return { token: t, api };
}

/** @param {any} item @returns {string} */
function tokenOfContinuationItem(item) {
  return continuationOfItem(item).token;
}

/** @param {any} item @returns {string} */
function commentKeyOfItem(item) {
  if (!item || typeof item !== 'object') return '';
  const vm = item.commentThreadRenderer?.commentViewModel?.commentViewModel || item.commentViewModel || null;
  const k = vm && typeof vm === 'object' ? vm.commentKey : '';
  return typeof k === 'string' ? k : '';
}

/** @param {unknown} v @returns {number | null} */
function plainCount(v) {
  const s = String(v ?? '').replace(/[,\s]/g, '');
  return /^\d{1,12}$/.test(s) ? Number(s) : null;
}

/**
 * 本文の中の、動画の時刻へのリンク(「1:03」)。文字だけの数字(「9:30 に起きた」)は拾わない。
 * @param {any} content properties.content
 * @returns {string[]}
 */
function timeMarksFromContent(content) {
  const text = String(content?.content || '');
  const runs = Array.isArray(content?.commandRuns) ? content.commandRuns : [];
  return runs
    .filter((/** @type {any} */ r) => r?.onTap?.innertubeCommand?.watchEndpoint?.startTimeSeconds != null)
    .map((/** @type {any} */ r) => text.slice(Number(r.startIndex) || 0, (Number(r.startIndex) || 0) + (Number(r.length) || 0)).trim())
    .filter((/** @type {string} */ t) => /^\d{1,2}(?::\d{2}){1,2}$/.test(t))
    .slice(0, 5);
}

/**
 * commentEntityPayload 1 件 → 1 行(ytVideoCommentsFromDom と同じ形)。読めなければ null。
 * @param {any} entity
 * @param {number} nowMs
 * @param {string} [heartState] engagementToolbarStateEntityPayload.heartState(toolbarStateKey でつなぐ)
 */
export function ytCommentRowFromEntity(entity, nowMs = Date.now(), heartState = '') {
  if (!entity || typeof entity !== 'object') return null;
  const props = entity.properties && typeof entity.properties === 'object' ? entity.properties : null;
  const author = entity.author && typeof entity.author === 'object' ? entity.author : null;
  if (!props || !author) return null;
  const commentId = typeof props.commentId === 'string' ? props.commentId.trim() : '';
  if (!/^[A-Za-z0-9_.-]{8,120}$/.test(commentId)) return null;
  const name = String(author.displayName || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const fromUrl = String(author.channelCommand?.innertubeCommand?.browseEndpoint?.canonicalBaseUrl || '').replace(/^\//, '');
  let handle = name.startsWith('@') ? name : (fromUrl.startsWith('@') ? fromUrl : '');
  try { handle = decodeURIComponent(handle); } catch { /* そのまま */ }
  const channelId = isYtChannelId(author.channelId) ? String(author.channelId) : '';
  if (!channelId && !handle && !name) return null;
  let avatarUrl = String(author.avatarThumbnailUrl || '').trim();
  if (avatarUrl.startsWith('//')) avatarUrl = `https:${avatarUrl}`;
  if (!/^https:\/\//.test(avatarUrl)) avatarUrl = '';
  const rawLevel = Number(props.replyLevel);
  const parentId = parentYtCommentId(commentId);
  const replyLevel = Number.isFinite(rawLevel) && rawLevel > 0 ? 1 : (parentId ? 1 : 0);
  const timeText = String(props.publishedTime || '').replace(/\s+/g, ' ').trim();
  const message = ytMessageFromCommentContent(props.content);
  const text = safeSlice(message.text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(), YT_COMMENT_TEXT_MAX);
  const toolbar = entity.toolbar && typeof entity.toolbar === 'object' ? entity.toolbar : {};
  /** @type {Record<string, any>} */
  const row = {
    commentId,
    parentId: replyLevel > 0 ? parentId : '',
    channelId,
    id: channelId || handle || (name ? `name:${name}` : ''),
    name: videoPersonName(name),
    handle,
    avatarUrl,
    isCreator: author.isCreator === true,
    // 2026-12-09(りんく「本人のサムネ・アカウント情報も」): ページのデータの「確認済み」(✓)。返信の行で名前の横に出す
    ...(author.isVerified === true ? { verified: true } : {}),
    ...(author.isArtist === true ? { artist: true } : {}),
    replyLevel,
    postedAtMs: parseYtCommentPublishedAtMs(timeText, nowMs),
  };
  const ageMs = parseYtCommentAgeMs(timeText);
  if (ageMs != null) row.pageAgeMs = ageMs;
  if (text) row.text = text;
  if (message.emotes.length) row.emotes = message.emotes;
  const timeMarks = timeMarksFromContent(props.content);
  if (timeMarks.length) row.timeMarks = timeMarks;
  if (timeText) {
    row.timeText = timeText.replace(/\s*[（(](?:編集済み|edited)[）)]\s*/i, '').trim();
    if (/編集済み|edited/i.test(timeText)) row.edited = true;
  }
  // いいね: 押していないときの数(実測は "1944")。数字だけなら正確な数、そうでなければ画面の表示のまま
  const likeRaw = String(toolbar.likeCountNotliked ?? '').trim();
  const likeExact = plainCount(likeRaw);
  if (likeExact != null) {
    if (likeExact > 0) {
      row.likeCount = likeExact;
      row.likes = likeExact.toLocaleString('ja-JP');
    }
  } else if (likeRaw && /\d/.test(likeRaw)) row.likes = likeRaw.slice(0, 20);
  if (replyLevel === 0) {
    const rc = plainCount(toolbar.replyCount) ?? parseYtReplyCountLabel(String(toolbar.replyCountA11y || ''));
    if (rc != null && rc > 0) row.replyCount = rc;
  }
  // ★ハート: toolbar.heartActiveTooltip は全部のコメントに付く説明文(実測)で、付いているかどうかではない。
  //   本当の状態は engagementToolbarStateEntityPayload.heartState(TOOLBAR_HEART_STATE_HEARTED)。
  if (heartState === 'TOOLBAR_HEART_STATE_HEARTED') row.heart = true;
  return row;
}

/**
 * /youtubei/v1/next の応答 1 つを読む。
 * @param {any} data
 * @param {{ nowMs?: number }} [opts]
 * @returns {{ isComments: boolean, comments: Record<string, any>[], nextToken: string, nextApi: '' | 'next' | 'browse', total: number | null, isReplies: boolean, replyTokens: string[] }}
 */
export function parseYtCommentNextPage(data, opts = {}) {
  /** @type {{ isComments: boolean, comments: Record<string, any>[], nextToken: string, nextApi: '' | 'next' | 'browse', total: number | null, isReplies: boolean, replyTokens: string[] }} */
  const empty = { isComments: false, comments: [], nextToken: '', nextApi: '', total: null, isReplies: false, replyTokens: [] };
  if (!data || typeof data !== 'object') return empty;
  const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
  const endpoints = Array.isArray(data.onResponseReceivedEndpoints) ? data.onResponseReceivedEndpoints : [];
  /** @type {string[]} */
  const order = [];
  let nextToken = '';
  /** @type {'' | 'next' | 'browse'} */
  let nextApi = '';
  /** @type {number | null} */
  let total = null;
  let sawComments = false;
  let isReplies = false;
  /** @type {string[]} */
  const replyTokens = [];
  for (const ep of endpoints) {
    if (!ep || typeof ep !== 'object') continue;
    const cmd = ep.reloadContinuationItemsCommand || ep.appendContinuationItemsAction || null;
    if (!cmd || typeof cmd !== 'object' || !isCommentTarget(cmd.targetId)) continue;
    sawComments = true;
    if (String(cmd.targetId || '').startsWith('comment-replies-item')) isReplies = true;
    const items = Array.isArray(cmd.continuationItems) ? cmd.continuationItems : [];
    for (const item of items) {
      const header = item && typeof item === 'object' ? item.commentsHeaderRenderer : null;
      if (header && typeof header === 'object' && total == null) {
        const runs = Array.isArray(header.commentsCount?.runs) ? header.commentsCount.runs : [];
        total = plainCount(runs[0]?.text);
        if (total == null) {
          const ct = Array.isArray(header.countText?.runs) ? header.countText.runs : [];
          total = plainCount(ct[0]?.text);
        }
      }
      const key = commentKeyOfItem(item);
      if (key) order.push(key);
      // v0.1.2308: たたまれた返信の続き。実測(2026-11-30)は subThreads、別の応答は contents
      const replies = item?.commentThreadRenderer?.replies?.commentRepliesRenderer;
      for (const list of [replies?.subThreads, replies?.contents]) {
        if (!Array.isArray(list)) continue;
        for (const c of list) {
          const rt = tokenOfContinuationItem(c);
          if (rt && !replyTokens.includes(rt) && replyTokens.length < 2000) replyTokens.push(rt);
        }
      }
      const cont = continuationOfItem(item);
      if (cont.token) { nextToken = cont.token; nextApi = cont.api; } // 最後の続きが次のページ。送り先もトークンと一緒に覚える
    }
  }
  const mutations = data.frameworkUpdates?.entityBatchUpdate?.mutations;
  /** @type {Map<string, any>} */
  const byKey = new Map();
  /** @type {any[]} */
  const loose = [];
  /** @type {Map<string, string>} */
  const heartBy = new Map();
  if (Array.isArray(mutations)) {
    for (const m of mutations) {
      const st = m && typeof m === 'object' ? m.payload?.engagementToolbarStateEntityPayload : null;
      if (st && typeof st === 'object' && typeof st.key === 'string') heartBy.set(st.key, String(st.heartState || ''));
      const p = m && typeof m === 'object' ? m.payload?.commentEntityPayload : null;
      if (!p || typeof p !== 'object') continue;
      const k = typeof p.key === 'string' ? p.key : (typeof m.entityKey === 'string' ? m.entityKey : '');
      if (k && !byKey.has(k)) byKey.set(k, p);
      else if (!k) loose.push(p);
    }
  }
  // 関連動画だけの応答(コメントの並びが無く、コメントの中身も無い)は相手にしない
  if (!sawComments && !byKey.size) return empty;
  /** @type {Record<string, any>[]} */
  const comments = [];
  const seen = new Set();
  const take = (/** @type {any} */ entity) => {
    if (comments.length >= PAGE_ROW_MAX) return;
    try {
      const stKey = String(entity?.properties?.toolbarStateKey || '');
      const row = ytCommentRowFromEntity(entity, nowMs, stKey ? heartBy.get(stKey) || '' : '');
      if (row && !seen.has(row.commentId)) {
        seen.add(row.commentId);
        comments.push(row);
      }
    } catch {
      /* 壊れた1件だけ捨てる */
    }
  };
  for (const k of order) {
    const e = byKey.get(k);
    if (e) {
      take(e);
      byKey.delete(k);
    }
  }
  for (const e of byKey.values()) take(e); // 並びに無い分は後ろ(形が変わっても捨てない)
  for (const e of loose) take(e);
  return { isComments: sawComments || comments.length > 0, comments, nextToken, nextApi, total, isReplies, replyTokens };
}

/**
 * v0.1.2359(レビュー⑤): YouTube 本体の通信のうち、コメントの続きが入りうる応答か。
 *   通常動画は /youtubei/v1/next。ショートはコメントの続きが /youtubei/v1/browse で届くので、ショートのページだけ browse も見る
 *   (ほかのページの browse はホームやチャンネルの一覧で大きいため読まない)。
 * @param {string} url
 * @param {string} [pathname] いまのページのパス(location.pathname)
 */
export function isYtCommentResponseUrl(url, pathname = '') {
  const u = String(url || '');
  if (u.includes('/youtubei/v1/next')) return true;
  return u.includes('/youtubei/v1/browse') && String(pathname || '').startsWith('/shorts/');
}

/** YouTube のヘルプ「コメントがオフになっている」 */
const COMMENTS_OFF_HELP = 'support.google.com/youtube/answer/9706180';

/**
 * 最初のページの続き(コメント欄の先頭)を探す。通常の動画は /next、ショートは /browse で取りに行く(v0.1.2354 実測:
 *   ショートの ytInitialData の engagementPanels にある comment-item-section の続きは apiUrl が /youtubei/v1/browse)。
 * @param {any} data ytInitialData か、移動後の応答
 * @returns {{ token: string, api: 'next' | 'browse', off?: true }} off=投稿した人がコメントをオフにしている
 */
export function ytFirstCommentContinuationFromInitialData(data) {
  /** @type {{ token: string, api: 'next' | 'browse', target: string }[]} */
  const found = [];
  let budget = 0;
  let stop = false;
  let off = false;
  const walk = (/** @type {any} */ node, /** @type {number} */ depth) => {
    if (stop || !node || typeof node !== 'object' || depth > 30 || budget > 60000) return;
    budget += 1;
    const sec = node.itemSectionRenderer;
    if (sec && typeof sec === 'object' && String(sec.sectionIdentifier || '') === 'comment-item-section') {
      const contents = Array.isArray(sec.contents) ? sec.contents : [];
      const target = String(sec.targetId || '');
      // 続きの代わりに「コメントはオフになっています。詳細」だけが入る(2026-12-29 本物のページ)。文は表示の言語で変わるので、詳細のリンク先で見分ける
      if (contents.some((/** @type {any} */ c) => JSON.stringify(c?.messageRenderer || '').includes(COMMENTS_OFF_HELP))) off = true;
      for (const c of contents) {
        const t = tokenOfContinuationItem(c);
        if (!t || found.some((f) => f.token === t)) continue;
        const url = String(c?.continuationItemRenderer?.continuationEndpoint?.commandMetadata?.webCommandMetadata?.apiUrl || '');
        const api = /** @type {'next' | 'browse'} */ (url.includes('/youtubei/v1/browse') ? 'browse' : 'next');
        found.push({ token: t, api, target });
        // 通常動画と同じ、ページ送りのある comments-section(/next)が見つかったらそこで打つ切る
        if (target === 'comments-section' && api === 'next') {
          stop = true;
          return;
        }
      }
    }
    const vals = Array.isArray(node) ? node : Object.values(node);
    for (const v of vals) {
      if (v && typeof v === 'object') walk(v, depth + 1);
      if (stop) return;
    }
  };
  walk(data, 0);
  const best = found.find((f) => f.target === 'comments-section' && f.api === 'next')
    || found.find((f) => f.api === 'next')
    || found[0];
  return best ? { token: best.token, api: best.api } : { token: '', api: 'next', ...(off ? { off: true } : {}) };
}

/**
 * @param {any} data
 * @returns {string}
 */
export function ytFirstCommentTokenFromInitialData(data) {
  return ytFirstCommentContinuationFromInitialData(data).token;
}
