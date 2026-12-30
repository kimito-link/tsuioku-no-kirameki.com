// vodAutoFeed.js — POP 表示中の VOD ページ(Twitch/Kick/ツイキャス/TikTok 等)で、
// 既存の定期見回り(3秒)に合わせてコメントの続きを 1 ページずつ自動読み込みするかの純粋判定。
// - ユーザーが「止める」を押した動画は自動で再開しない
// - 読み込み中・完了・上限・エラー・続きなし時は進めない

const MAX_STOPPED_VIDS = 50;

/** @param {Set<string>} set @param {string} key */
function addBounded(set, key) {
  if (set.size >= MAX_STOPPED_VIDS) {
    const first = set.values().next().value;
    if (first !== undefined) set.delete(first);
  }
  set.add(key);
}

/**
 * @returns {{
 *   onUserStop: (videoId: string) => void,
 *   onUserResume: (videoId: string) => void,
 *   isStopped: (videoId: string) => boolean,
 *   shouldAutoStep: (input: { videoId?: string, readerState?: { loading?: boolean, done?: boolean, full?: boolean, error?: string, hasMore?: boolean, auto?: boolean } | null }) => boolean,
 * }}
 */
export function createVodAutoFeedGuard() {
  /** @type {Set<string>} */
  const stopped = new Set();

  return {
    onUserStop(videoId) {
      const id = String(videoId || '').trim();
      if (id) addBounded(stopped, id);
    },
    onUserResume(videoId) {
      const id = String(videoId || '').trim();
      if (id) stopped.delete(id);
    },
    isStopped: (videoId) => stopped.has(String(videoId || '').trim()),
    shouldAutoStep(input) {
      const id = String(input?.videoId || '').trim();
      if (!id || stopped.has(id)) return false;
      const st = input?.readerState && typeof input.readerState === 'object' ? input.readerState : null;
      if (!st) return false;
      if (st.loading === true || st.done === true || st.full === true) return false;
      if (st.auto === false || st.error) return false;
      if (st.hasMore === false) return false;
      return true;
    },
  };
}
