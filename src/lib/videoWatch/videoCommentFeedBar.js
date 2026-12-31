// videoCommentFeedBar.js — 動画のコメントを「全部読む」ときの1行(会場・横の欄で同じ文)。純関数。
// v0.1.2303(council/yt-all-comments-PLAN.md)。数は作らない: 全体の件数はページの見出しの数、読み込んだ数は実際にためた行の数。
// v0.1.2321: 「全 N 件のうち M 件を読み込みました」を「M / N 件 読み込み済み」+ 細い進捗に。横の欄の「記録」と同じ数字。
//   主ボタンは「全部読む」、副ボタンは「続きを読む」。たたまれた返信の注記は短く進捗の下へ。

import { loadingAttrHtml } from '../loadingMark.js';

/**
 * @typedef {{ loaded?: unknown, total?: unknown, loading?: unknown, mode?: unknown, done?: unknown, error?: unknown, hasMore?: unknown, full?: unknown, retrying?: unknown, unreadReplies?: unknown, needsOpen?: unknown }} VideoCommentFeedState needsOpen = ページのコメント欄を開いても届かなかった(人がページで開く)
 * @typedef {{
 *   text: string,
 *   status: string,
 *   action: '' | 'all' | 'stop',
 *   actionLabel: string,
 *   busy: boolean,
 *   loaded: number | null,
 *   total: number | null,
 *   ratio: number | null
 * }} VideoCommentFeedLine
 */

/** @param {unknown} v */
function count(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** @param {unknown} s */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const VIDEO_NO_COMMENTS_TEXT = 'コメントはまだありません';
/** 読み損ねたあと、間をあけて自分で読み直すまで(止まったのではない) */
export const VIDEO_FEED_RETRYING_TEXT = '少し待って続きを読みます';
/** 続きを頼んだが、ログインしていないのでサービスが出さなかった(commentFeed.error の値と、画面の一言) */
export const VIDEO_FEED_SIGNED_OUT = 'signed-out';
export const VIDEO_FEED_SIGNED_OUT_TEXT = 'ログインすると続きも読めます';

/** 投稿した人がコメントをオフにしている。「まだありません」と言うと、待てば出るように読める(2026-12-29 りんく「これからちゃんとでるのですよね」) */
export const VIDEO_FEED_COMMENTS_OFF = 'comments-off';

/** 故障ではなく、サービスの決まりで続きを出さないときの commentFeed.error と、画面の一言。待っても読み直しても変わらない */
const VIDEO_FEED_WALL_TEXTS = new Map([
  [VIDEO_FEED_SIGNED_OUT, VIDEO_FEED_SIGNED_OUT_TEXT],
  [VIDEO_FEED_COMMENTS_OFF, 'コメントはオフになっています'],
  ['login', 'ログインすると古いコメントも読めます'], // ニコニコ動画の過去ログ(nicoVideoCommentWalk.js)
  ['premium', '古いコメントはプレミアム会員だけ読めます'],
]);

/** @param {unknown} error commentFeed.error @returns {string} 壁でないとき '' */
export function videoFeedWallErrorText(error) {
  return VIDEO_FEED_WALL_TEXTS.get(String(error || '')) || '';
}

/**
 * 読み込みの状態の正本。会場の一番下・会場と横の欄の進捗・横の欄の「記録」の札・横の欄の一番下が、全部これで決める。
 *   画面ごとに done・hasMore・error を見る順番が違うと、失敗して止まったのに「すべて表示しました」と言う画面が出る。
 * full=上限で止めた / loading=読んでいる / wall=サービスの決まりで先を読めない / retrying=間をあけて自分で読み直す /
 * failed=読めずに止まった / done=最後まで読んだ / parents-done=親コメントは最後まで(たたまれた返信だけ残る) / more=続きがある
 * @param {VideoCommentFeedState | null | undefined} state
 * @returns {'full' | 'loading' | 'wall' | 'retrying' | 'failed' | 'done' | 'parents-done' | 'more'}
 */
export function videoFeedPhase(state) {
  const s = state && typeof state === 'object' ? state : {};
  if (s.full === true) return 'full';
  if (s.loading === true) return 'loading';
  if (videoFeedWallErrorText(s.error)) return 'wall';
  if (s.retrying === true) return 'retrying';
  if (s.error) return 'failed';
  if (s.done === true) return 'done';
  return s.hasMore === false && Number(s.loaded) > 0 ? 'parents-done' : 'more';
}

/** もう続きを頼まない状態か(失敗・壁で止まったのは「読み終わった」ではない) @param {VideoCommentFeedState | null | undefined} state */
export function videoFeedExhausted(state) {
  return ['full', 'done', 'parents-done'].includes(videoFeedPhase(state));
}

export const VIDEO_FEED_END_MORE = '▼ 続きを見る（コメントの続きを読み込みます）';
/** 読み損ねて止まった。押せば読み直す */
export const VIDEO_FEED_END_FAILED = '▼ 続きを読めませんでした。もう一度読む';
/** まだ1件も読めていない */
export const VIDEO_FEED_END_FIRST_FAILED = '▼ コメントを読めませんでした。もう一度読む';
export const VIDEO_FEED_END_DONE = 'すべて表示しました';
/** 最後まで読んだが、公式の件数に足りない(非表示の分などをページが出さない) */
export const VIDEO_FEED_END_SHORT = 'ページが出すコメントはここまでです';
/** 上限で止めた(続きは残っている) */
export const VIDEO_FEED_END_FULL = '読み込めるのはここまでです';
/** 返信がたたまれていて、残りの数が分からない */
export const VIDEO_FEED_END_PARENTS = 'コメントは最後まで表示しました（返信は開くと読みます）';
export const VIDEO_FEED_END_LOADING = '読み込み中…';

/**
 * 全員を描き終えた一覧の、一番下の 1 行(会場と横の欄で同じ)。kind 'feed' は押すと続きを読む。
 * @param {VideoCommentFeedState | null | undefined} state
 * @returns {{ text: string, kind: 'feed' | 'done' }}
 */
export function videoFeedEndLine(state) {
  const phase = videoFeedPhase(state);
  if (phase === 'full') return { text: VIDEO_FEED_END_FULL, kind: 'done' };
  const left = count(state?.unreadReplies) || 0;
  if (left && phase === 'done') return { text: videoRepliesMissingText(left), kind: 'done' };
  if (left && phase === 'parents-done') return { text: `${videoRepliesLeftText(left)}（ページで開くと読みます）`, kind: 'done' };
  if (phase === 'parents-done') return { text: VIDEO_FEED_END_PARENTS, kind: 'done' };
  if (phase === 'done') return { text: Number(state?.total) > Number(state?.loaded) ? VIDEO_FEED_END_SHORT : VIDEO_FEED_END_DONE, kind: 'done' };
  if (phase === 'wall') return { text: videoFeedWallErrorText(state?.error), kind: 'done' };
  if (phase === 'loading' || phase === 'retrying') return { text: VIDEO_FEED_END_LOADING, kind: 'feed' };
  if (phase === 'failed') return { text: Number(state?.loaded) > 0 ? VIDEO_FEED_END_FAILED : VIDEO_FEED_END_FIRST_FAILED, kind: 'feed' };
  return { text: VIDEO_FEED_END_MORE, kind: 'feed' };
}

/**
 * 公式の件数が0件で、読む続きも無い(読めなかった・ログインが要る・読み直すのを待っているときは、まだ分からない)。読み終わっても commentFeed は空のまま届く(videoSurfaceRoster.js)ので、件数で見分ける。
 * @param {VideoCommentFeedState | null | undefined} state
 * @param {unknown} pageTotal ページの見出しの件数
 */
export function videoHasNoComments(state, pageTotal) {
  if (pageTotal == null || pageTotal === '' || Number(pageTotal) !== 0) return false;
  return !['loading', 'wall', 'retrying', 'failed'].includes(videoFeedPhase(state)) && state?.hasMore !== true && !(Number(state?.loaded) > 0);
}

/** @param {number} n @param {number | null} total */
export function videoCommentFeedProgressText(n, total) {
  const loaded = Math.max(0, Math.floor(n) || 0);
  if (total != null && total > 0) {
    return `${loaded.toLocaleString('ja-JP')} / ${total.toLocaleString('ja-JP')} 件 読み込み済み`;
  }
  return `${loaded.toLocaleString('ja-JP')} 件 読み込み済み`;
}

/** 最後まで読んだが、たたまれた返信が残っている @param {number} n */
const videoRepliesLeftText = (n) => `返信があと ${n.toLocaleString('ja-JP')} 件残っています`;

/** 返信の続きも全部たどって読み終わったのに、サービスが件数だけ出して中身を返さなかった分。待っても開いても増えない @param {number} n */
export const videoRepliesMissingText = (n) => `返信 ${n.toLocaleString('ja-JP')} 件は取れませんでした`;

/** @param {unknown} n */
export function videoUnreadRepliesText(n) {
  const c = count(n);
  if (c == null || c <= 0) return '';
  return `返信 ${c.toLocaleString('ja-JP')} 件はまだ（開くと読みます）`;
}

/**
 * @param {VideoCommentFeedState | null | undefined} state
 * @param {{ pageTotal?: unknown, unreadReplies?: unknown }} [opts] ページの見出しの「N 件のコメント」(state に無いとき)と未読返信件数
 * @returns {VideoCommentFeedLine | null}
 */
export function videoCommentFeedLine(state, opts = {}) {
  const s = state && typeof state === 'object' ? state : null;
  const loaded = s ? count(s.loaded) : null;
  const total = (s ? count(s.total) : null) ?? count(opts.pageTotal);
  if (!s || videoHasNoComments(s, opts.pageTotal)) return null;
  const ratio = loaded != null && total != null && total > 0 ? Math.max(0, Math.min(1, loaded / total)) : null;
  const base = {
    loaded,
    total,
    ratio,
    status: '',
  };
  // まだ何も読んでいない(コメント欄を開く前): 数は出さず、ボタンだけ
  if (loaded == null && total == null) {
    return { ...base, text: '', action: 'all', actionLabel: '全部読む', busy: false };
  }
  const n = loaded || 0;
  const text = videoCommentFeedProgressText(n, total);
  const phase = videoFeedPhase(s);
  if (phase === 'full') {
    return { ...base, text, status: '1 本の動画で読み込めるのはここまでです', action: '', actionLabel: '', busy: false };
  }
  if (phase === 'loading' && s.mode === 'all') {
    return { ...base, text, status: '続きを読み込み中', action: 'stop', actionLabel: '止める', busy: true };
  }
  if (phase === 'loading') {
    return { ...base, text, status: '続きを読み込み中', action: '', actionLabel: '', busy: true };
  }
  if (s.error === 'busy') {
    return {
      ...base,
      text,
      status: 'YouTube が混み合っているので止めました。少し待ってからもう一度押してください',
      action: 'all',
      actionLabel: 'もう一度読む',
      busy: false,
    };
  }
  if (phase === 'retrying') {
    return { ...base, text, status: `読み込み中… ${VIDEO_FEED_RETRYING_TEXT}`, action: '', actionLabel: '', busy: true };
  }
  if (phase === 'wall') {
    return { ...base, text, status: videoFeedWallErrorText(s.error), action: '', actionLabel: '', busy: false };
  }
  if (phase === 'failed') {
    return { ...base, text, status: '続きを読めませんでした', action: 'all', actionLabel: 'もう一度読む', busy: false };
  }
  if (phase === 'done') {
    const unread = Math.max(0, Math.floor(Number(opts.unreadReplies ?? s.unreadReplies) || 0));
    if (unread > 0) {
      return { ...base, text, status: videoRepliesMissingText(unread), action: '', actionLabel: '', busy: false };
    }
    if (total != null && total > 0 && n < total) {
      return { ...base, text, status: '一覧の最後まで読み込み済み（公開件数との差は返信や非表示分を含む場合があります）', action: '', actionLabel: '', busy: false };
    }
    return { ...base, text, status: '続きはもうありません', action: '', actionLabel: '', busy: false };
  }
  return { ...base, text, action: 'all', actionLabel: '全部読む', busy: false };
}

/**
 * 会場の一番下と同じ「続きを読む」(全部読むとは別のボタン)。
 * 上の階の続きが無いと分かったあと、読み込み中の全部読む、上限・失敗のあとは出さない。
 * まだ何も無い {} は出す(会場がコメント欄を開く前にボタンだけ出すのと同じ)。
 * @param {VideoCommentFeedState | null | undefined} state
 * @param {{ pageTotal?: unknown }} [opts]
 * @returns {{ action: 'more', label: string } | null}
 */
export function videoCommentFeedMore(state, opts = {}) {
  if (!state || typeof state !== 'object') return null;
  if (state.mode === 'all' || state.needsOpen === true || videoHasNoComments(state, opts.pageTotal)) return null;
  const phase = videoFeedPhase(state);
  if (phase === 'loading') return { action: 'more', label: '続きを読み込み中…' };
  // hasMore は上の階の続きだけ。false かつ一度は読んだなら、返信が残っていても「続きを読む」は出さない(返信は全部読む)
  return phase === 'more' ? { action: 'more', label: '続きを読む' } : null;
}

/**
 * 進捗バー + 文言 + 主/副ボタン + 返信の注記。会場と横の欄で同じ HTML。
 * @param {VideoCommentFeedState | null | undefined} state
 * @param {{
 *   pageTotal?: unknown,
 *   unreadReplies?: unknown,
 *   videoId?: string,
 *   actionAttr?: string,
 *   wrap?: boolean,
 *   line?: VideoCommentFeedLine | null,
 *   moreLabel?: string,
 * }} [opts]
 * @returns {string}
 */
export function videoCommentFeedBarHtml(state, opts = {}) {
  const line = opts.line !== undefined ? opts.line : videoCommentFeedLine(state, opts);
  const more = state ? videoCommentFeedMore(state, opts) : (opts.moreLabel ? { action: 'more', label: String(opts.moreLabel) } : null);
  const unread = videoUnreadRepliesText(opts.unreadReplies);
  if (!line && !unread && !opts.moreLabel) return '';
  const text = line?.text || '';
  const status = line?.status || '';
  const actionAttr = String(opts.actionAttr || 'data-yt-feed');
  const videoId = String(opts.videoId || '');
  const vidAttr = videoId ? ` data-video-id="${esc(videoId)}"` : '';
  const ratio = line?.ratio;
  const total = line?.total;
  const loaded = line?.loaded;
  const bar = total != null && total > 0 && loaded != null
    ? `<div class="nlsb-feed-progress__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${esc(total)}" aria-valuenow="${esc(loaded)}" aria-label="読み込んだコメント">` +
      `<span style="width:${esc(Math.round((ratio || 0) * 1000) / 10)}%"></span></div>`
    : '';
  const textHtml = text ? `<p class="nlsb-feed-progress__text">${esc(text)}</p>` : '';
  const statusHtml = status ? `<p class="nlsb-feed-progress__status"${loadingAttrHtml(status)}>${esc(status)}</p>` : '';
  const moreLabel = more && opts.moreLabel !== undefined && opts.moreLabel !== null && String(opts.moreLabel) !== ''
    ? String(opts.moreLabel)
    : (more?.label || '');
  // 副ボタンは、主が「全部読む/もう一度読む」のときだけ出す。止める・読み込み中は主だけ。
  const showMore = !!(moreLabel && line?.action !== 'stop' && line?.busy !== true);
  const actions = (line?.action || showMore)
    ? `<div class="nlsb-feed-progress__actions">` +
      (line?.action
        ? `<button type="button" class="nlsb-feed-progress__btn nlsb-feed-progress__btn--primary" ${esc(actionAttr)}="${esc(line.action)}"${vidAttr}>${esc(line.actionLabel)}</button>`
        : '') +
      (showMore
        ? `<button type="button" class="nlsb-feed-progress__btn nlsb-feed-progress__btn--secondary" ${esc(actionAttr)}="more"${vidAttr}>${esc(moreLabel)}</button>`
        : '') +
      `</div>`
    : '';
  const unreadHtml = unread
    ? `<p class="nlsb-feed-progress__unread" data-unread-replies="${esc(count(opts.unreadReplies))}">${esc(unread)}</p>`
    : '';
  if (!bar && !textHtml && !statusHtml && !actions && !unreadHtml) return '';
  const inner = bar + textHtml + statusHtml + actions + unreadHtml;
  return opts.wrap === false ? inner : `<div class="nlsb-feed-progress" role="group" aria-label="コメントの読み込み"${line?.busy === true ? ' aria-busy="true"' : ''}>${inner}</div>`;
}

/** 横の欄(明るい地)と会場(暗い地)で、既存の会場ボタン色を再利用する */
export const VIDEO_COMMENT_FEED_BAR_CSS = `
.nlsb-feed-progress{display:flex;flex-direction:column;gap:6px;margin:0 0 8px;padding:8px 10px;border-radius:8px;background:rgba(14,19,27,.06);color:#1d2330;box-sizing:border-box}
.nlsb-feed-progress__bar{height:6px;border-radius:99px;background:rgba(15,30,50,.14);overflow:hidden}
.nlsb-feed-progress__bar>span{display:block;height:100%;border-radius:99px;background:#3d6d9a;min-width:0}
.nlsb-feed-progress__text{margin:0;font-size:12px;font-weight:700;line-height:1.35}
.nlsb-feed-progress__status{margin:0;font-size:11px;font-weight:600;line-height:1.35;color:#5a4a32}
.nlsb-feed-progress__actions{display:flex;flex-wrap:wrap;gap:6px;align-items:stretch}
.nlsb-feed-progress__btn{box-sizing:border-box;min-height:36px;padding:8px 14px;border-radius:999px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;line-height:1.2}
.nlsb-feed-progress__btn--primary{border:1px solid rgba(80,60,20,.35);background:#fff6e4;color:#5a3a10}
.nlsb-feed-progress__btn--secondary{border:1px solid rgba(80,60,20,.28);background:transparent;color:#5a4a32}
.nlsb-feed-progress__unread{margin:0;font-size:11px;line-height:1.35;color:#6a4a10}
.nlsb-vgrid .nlsb-feed-progress,.nlsb-vgrid-feed.nlsb-feed-progress{background:rgba(14,19,27,.55);color:#e8f1ff;margin:0}
.nlsb-vgrid .nlsb-feed-progress__bar{background:rgba(255,255,255,.16)}
.nlsb-vgrid .nlsb-feed-progress__bar>span{background:#ffd88a}
.nlsb-vgrid .nlsb-feed-progress__status,.nlsb-vgrid .nlsb-feed-progress__unread{color:#ffe7b0}
.nlsb-vgrid .nlsb-feed-progress__btn--primary{border:1px solid rgba(255,216,138,.7);background:rgba(255,216,138,.18);color:#ffd88a}
.nlsb-vgrid .nlsb-feed-progress__btn--secondary{border:1px solid rgba(255,216,138,.45);background:transparent;color:#ffe7b0}
`;
