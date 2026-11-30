// videoCommentFeedBar.js — 動画のコメントを「全部読む」ときの1行(会場・横の欄で同じ文)。純関数。
// v0.1.2303(council/yt-all-comments-PLAN.md)。数は作らない: 全体の件数はページの見出しの数、読み込んだ数は実際にためた行の数。

/**
 * @typedef {{ loaded?: unknown, total?: unknown, loading?: unknown, mode?: unknown, done?: unknown, error?: unknown, hasMore?: unknown, full?: unknown }} VideoCommentFeedState
 * @typedef {{ text: string, action: '' | 'all' | 'stop', actionLabel: string, busy: boolean }} VideoCommentFeedLine
 */

/** @param {unknown} v */
function count(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/**
 * @param {VideoCommentFeedState | null | undefined} state
 * @param {{ pageTotal?: unknown }} [opts] ページの見出しの「N 件のコメント」(state に無いとき)
 * @returns {VideoCommentFeedLine | null}
 */
export function videoCommentFeedLine(state, opts = {}) {
  const s = state && typeof state === 'object' ? state : null;
  const loaded = s ? count(s.loaded) : null;
  const total = (s ? count(s.total) : null) ?? count(opts.pageTotal);
  if (!s) return null;
  // まだ何も読んでいない(コメント欄を開く前): 数は出さず、ボタンだけ
  if (loaded == null && total == null) return { text: '', action: 'all', actionLabel: 'コメントを全部読む', busy: false };
  const n = loaded || 0;
  const head = total != null && total > 0
    ? `全 ${total.toLocaleString('ja-JP')} 件のうち ${n.toLocaleString('ja-JP')} 件を読み込みました`
    : `${n.toLocaleString('ja-JP')} 件を読み込みました`;
  if (s && s.full === true) {
    return { text: `${head}（1 本の動画で読み込めるのはここまでです）`, action: '', actionLabel: '', busy: false };
  }
  if (s && s.loading === true && s.mode === 'all') {
    return { text: `${head}（続きを読み込み中）`, action: 'stop', actionLabel: '止める', busy: true };
  }
  if (s && s.loading === true) {
    return { text: `${head}（続きを読み込み中）`, action: '', actionLabel: '', busy: true };
  }
  if (s && s.error === 'busy') {
    return { text: `${head}。YouTube が混み合っているので止めました。少し待ってからもう一度押してください`, action: 'all', actionLabel: 'もう一度読む', busy: false };
  }
  if (s && s.error) {
    return { text: `${head}。続きを読めませんでした`, action: 'all', actionLabel: 'もう一度読む', busy: false };
  }
  if (s && s.done === true) {
    return { text: `${head}。続きはもうありません`, action: '', actionLabel: '', busy: false };
  }
  return { text: head, action: 'all', actionLabel: 'コメントを全部読む', busy: false };
}

/**
 * 会場の一番下と同じ「コメントの続きを読む」(全部読むとは別のボタン)。
 * 上の階の続きが無いと分かったあと、読み込み中の全部読む、上限・失敗のあとは出さない。
 * まだ何も無い {} は出す(会場がコメント欄を開く前にボタンだけ出すのと同じ)。
 * @param {VideoCommentFeedState | null | undefined} state
 * @returns {{ action: 'more', label: string } | null}
 */
export function videoCommentFeedMore(state) {
  if (!state || typeof state !== 'object') return null;
  if (state.done === true || state.error || state.full === true || state.mode === 'all') return null;
  if (state.loading === true) return { action: 'more', label: 'コメントの続きを読み込み中…' };
  const loaded = count(state.loaded);
  // hasMore は上の階の続きだけ。false かつ一度は読んだなら、返信が残っていても「続きを読む」は出さない(返信は全部読む)
  if (state.hasMore === false && loaded != null && loaded > 0) return null;
  return { action: 'more', label: 'コメントの続きを読む' };
}
