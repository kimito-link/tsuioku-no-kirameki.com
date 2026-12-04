import { describe, expect, it, vi } from 'vitest';
import { sendYtCommentFeedSignal } from './ytCommentFeedTabSignal.js';
import { YT_COMMENT_FEED_TAB_MSG } from './ytCommentFeedStore.js';

const VID = 'abcdefghijk';

function chromeOf(tabs) {
  const sendMessage = vi.fn(async () => {});
  return {
    sendMessage,
    chrome: { tabs: { query: async () => tabs, sendMessage } },
  };
}

describe('sendYtCommentFeedSignal', () => {
  it('v0.1.2359: /shorts/ と /live/ と m.youtube.com の同じ動画には続きを送り、別の動画や YouTube 以外には送らない', async () => {
    const { chrome, sendMessage } = chromeOf([
      { id: 1, url: `https://www.youtube.com/shorts/${VID}` },
      { id: 2, url: `https://www.youtube.com/live/${VID}` },
      { id: 3, url: `https://m.youtube.com/watch?v=${VID}` },
      { id: 4, url: 'https://www.youtube.com/shorts/zzzzzzzzzzz' },
      { id: 5, url: 'https://www.youtube.com/watch?v=zzzzzzzzzzz' },
      { id: 6, url: 'https://www.twitch.tv/videos/2947967992' },
      { id: 7, url: `https://music.youtube.com/watch?v=${VID}` },
    ]);
    const n = await sendYtCommentFeedSignal(chrome, VID, 'more');
    expect(n).toBe(3);
    const ids = sendMessage.mock.calls.map((c) => c[0]);
    expect(ids).toEqual([1, 2, 3]);
    expect(sendMessage.mock.calls.every((c) => c[1].type === YT_COMMENT_FEED_TAB_MSG && c[1].detail === `more:${VID}`)).toBe(true);
    expect(sendMessage.mock.calls.every((c) => c[2]?.frameId === 0)).toBe(true);
  });
});
