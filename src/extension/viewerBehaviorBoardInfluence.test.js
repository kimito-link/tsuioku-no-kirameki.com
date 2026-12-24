/** @vitest-environment happy-dom */
// 2026-12-25: 会社PC の本物の YouTube 動画で、POP の動画の欄(nlsb-viewer-behavior-board)だけ、人数が分かっているのに札が無い人が9人いた。
//   席の札はカードを文字に直すときの人数で付くので、カードが変わらないまま人数だけ後から届くと描き直されなかった。
import { afterEach, expect, it, vi } from 'vitest';
import { parseYtCommentNextPage } from '../lib/youtube/ytCommentNextPage.js';
import { ytAuthorsFromCommentRows } from '../lib/youtube/ytCommentFeedStore.js';
import { buildYtVideoWatchCardModel } from '../lib/youtube/ytVideoWatchCard.js';
import { YT_NEXT_APPEND } from '../lib/youtube/fixtures/ytNextComments2026-11-30.js';
import { KEY_YT_VIDEO_WATCH_CARD } from '../lib/storageKeys.js';
import { INFLUENCE_CACHE_KEY } from '../lib/influentialViewer.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('カードが変わらなくても、あとから届いた人数で横の欄の会場の席に札が付く', async () => {
  /** @type {Array<(changes: any, area: string) => void>} */
  const listeners = [];
  vi.stubGlobal('chrome', {
    storage: {
      local: { get: async () => ({}) },
      onChanged: { addListener: (/** @type {any} */ fn) => listeners.push(fn), removeListener() {} },
    },
  });
  const { installViewerBehaviorBoardFromStorage } = await import('./viewerBehaviorBoardPaint.js');

  const rows = parseYtCommentNextPage(YT_NEXT_APPEND, { nowMs: Date.parse('2026-12-25T00:00:00Z') }).comments;
  const videoId = 'qDrbNNuRuHI';
  const card = buildYtVideoWatchCardModel({ videoId, viewCount: 1000, videoAuthors: ytAuthorsFromCommentRows(rows), videoComments: rows });
  const bag = { [KEY_YT_VIDEO_WATCH_CARD]: { videoId, card } };
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const ui = installViewerBehaviorBoardFromStorage({
    document, getUrl: () => url, mountParent: document.body,
    storage: { local: { get: async () => bag } },
  });
  ui.notePageTab({ id: 1, url });
  await vi.advanceTimersByTimeAsync(50);
  const seat = () => document.querySelector(`.nlsb-nvv__seat:has(a[href$="${rows[0].channelId}"])`);
  expect(seat()).not.toBeNull();
  expect(seat()?.querySelector('.nl-tl-influence')).toBeNull();

  // 人数だけが後から届く(カードは変わらない)
  const at = Date.now();
  for (const fn of listeners) fn({ [INFLUENCE_CACHE_KEY]: { newValue: { [`yt:${rows[0].channelId}`]: { count: 5300, at } } } }, 'local');
  await vi.advanceTimersByTimeAsync(1500);
  expect(seat()?.querySelector('.nl-tl-influence')?.textContent).toBe('5300');
});
