// ytVideoAutoFeed.js — POP を開いて YouTube 動画を見ているあいだ、ライブ配信と同様にコメントの続きを自動で進める制御(純関数)。
// 決まり:
//  - 同じ動画を見ているあいだは 1 回だけ 'all' を送る(連続送信・多重起動しない)。別の動画を見て戻ったら・ページを読み込み直したら、もう一度送る
//  - ユーザーが「止める」を押した動画は自動で再開しない
//  - POP が非表示のあいだ・読み込み中・完了・上限・エラー時は送らない
//  - 実際の取得は視聴ページ側の ytCommentFeedPage.js(2秒間隔・429/2回失敗停止・最大20,000件)に委ねる

const YT_VID_RE = /^[A-Za-z0-9_-]{11}$/;
const MAX_TRACKED_VIDS = 50;

/** @param {Set<string>} set @param {string} val */
function addBounded(set, val) {
  if (set.size >= MAX_TRACKED_VIDS) {
    const first = set.values().next().value;
    if (first !== undefined) set.delete(first);
  }
  set.add(val);
}

/**
 * @param {{
 *   sendSignal: (videoId: string, mode: 'all') => void,
 *   isVisible?: () => boolean,
 * }} deps
 */
export function createYtVideoAutoFeedController(deps) {
  let autoStarted = '';
  /** @type {Set<string>} */
  const userStopped = new Set();
  const isVisible = typeof deps?.isVisible === 'function' ? deps.isVisible : () => true;

  return {
    /**
     * ユーザーがボタンを押した操作を記録する。'stop' の動画は以後自動開始しない。
     * @param {string} videoId
     * @param {string} mode
     */
    onUserSignal(videoId, mode) {
      const vid = String(videoId || '').trim();
      if (!YT_VID_RE.test(vid)) return;
      if (mode === 'stop') {
        addBounded(userStopped, vid);
      } else if (mode === 'all' || mode === 'more') {
        userStopped.delete(vid);
      }
    },

    /** 視聴ページが読み込み直された。ページは読みかけを捨てているので、もう一度送れるようにする @param {string} videoId */
    onPageReload(videoId) {
      if (videoId === autoStarted) autoStarted = '';
    },

    /**
     * 条件を満たす YouTube 動画なら、1 回だけ 'all' の合図を送る。
     * @param {{
     *   videoId?: string,
     *   hasActionAll?: boolean,
     *   loading?: boolean,
     *   done?: boolean,
     *   full?: boolean,
     *   error?: boolean,
     * }} state
     * @returns {boolean} 今回自動送信したら true
     */
    maybeAutoStart(state) {
      if (!state || typeof state !== 'object') return false;
      const vid = String(state.videoId || '').trim();
      if (!YT_VID_RE.test(vid)) return false;
      if (!isVisible()) return false;
      if (userStopped.has(vid) || autoStarted === vid) return false;
      if (state.loading === true || state.done === true || state.full === true || state.error === true) return false;
      if (state.hasActionAll !== true) return false;
      autoStarted = vid;
      deps.sendSignal(vid, 'all');
      return true;
    },
  };
}
