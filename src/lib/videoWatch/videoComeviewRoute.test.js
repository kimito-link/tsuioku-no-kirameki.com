import { describe, expect, it } from 'vitest';
import {
  comeviewPathForPanelIdentity,
  explicitVideoKeyFromComeviewSearch,
} from './videoComeviewRoute.js';

describe('動画・録画のコメビュ経路', () => {
  it.each([
    ['ニコニコ動画', 'sm9'],
    ['Twitch 録画', 'twvod:2940252213'],
    ['Kick 録画', 'kkvod:sirgime/01a20e11-4ea8-7eba-b3ef-a132654bb4bf'],
  ])('%s は保存済み動画のキーを明示して yt-comeview を開く', (_label, key) => {
    const path = comeviewPathForPanelIdentity({ key });
    expect(path).toBe(`yt-comeview.html?video=${encodeURIComponent(key)}`);
    expect(explicitVideoKeyFromComeviewSearch(new URL(path, 'chrome-extension://x/').search)).toBe(key);
  });

  it('ライブは従来の追従するコメビュを開く', () => {
    expect(comeviewPathForPanelIdentity(null)).toBe('comeview.html');
    expect(comeviewPathForPanelIdentity({ key: '   ' })).toBe('comeview.html');
  });
});
