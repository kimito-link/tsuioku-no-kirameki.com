// v0.1.2304: 別窓の会場(yt-venue.html)にも「全 N 件のうち M 件」と「コメントを全部読む」を出す。
//   0.1.2303 は視聴ページの中の会場にしか渡しておらず、PC 実測で別窓に行もボタンも出なかった。
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createYtVenueStandaloneCommentFeed } from '../../../extension-youtube/src/ytVenueStandaloneCommentFeed.js';
import { computePseudoLvForVideoId } from './ytPseudoLv.js';
import { KEY_YT_VIDEO_WATCH_CARD } from '../storageKeys.js';

const VID = 'UC_qla6FQwM';

function fakeChrome(wrap, tabs) {
  /** @type {any[]} */
  const onChanged = [];
  return {
    onChanged,
    sent: /** @type {any[]} */ ([]),
    storage: {
      local: { get: async () => ({ [KEY_YT_VIDEO_WATCH_CARD]: wrap }) },
      onChanged: { addListener: (cb) => onChanged.push(cb) },
    },
    tabs: {
      query: async () => tabs,
      sendMessage: vi.fn(async function (id, msg, opts) { this.sentTo = [...(this.sentTo || []), { id, msg, opts }]; }),
    },
  };
}
const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

describe('v0.1.2304 別窓の会場の「コメントを全部読む」', () => {
  it('保存済みカードの読み込み状態をそのまま出す・まだ読んでいなければボタンだけ', async () => {
    const lv = computePseudoLvForVideoId(VID);
    const c = fakeChrome({ videoId: VID, card: { kind: 'video' } }, []);
    const feed = createYtVenueStandaloneCommentFeed(lv, { chrome: c });
    const changed = vi.fn();
    feed.onChange(changed);
    await flush();
    expect(changed).toHaveBeenCalled();
    expect(feed.getState()).toEqual({});
    c.onChanged[0]({ [KEY_YT_VIDEO_WATCH_CARD]: { newValue: { videoId: VID, card: { kind: 'video' }, commentFeed: { loaded: 40, total: 7496, loading: true, mode: 'all' } } } }, 'local');
    expect(feed.getState()).toMatchObject({ loaded: 40, total: 7496, mode: 'all' });
  });

  it('別の動画のカードは使わない', async () => {
    const lv = computePseudoLvForVideoId(VID);
    const c = fakeChrome({ videoId: 'abcdefghijk', card: { kind: 'video' }, commentFeed: { loaded: 9 } }, []);
    const feed = createYtVenueStandaloneCommentFeed(lv, { chrome: c });
    await flush();
    expect(feed.getState()).toBeNull();
  });

  it('合図はその動画を開いている YouTube のタブ(上の枠)にだけ送る', async () => {
    const lv = computePseudoLvForVideoId(VID);
    const tabs = [
      // ytNicoShim.js が url をニコ生の形に写したタブ(PC 実測)。本当の住所は __ytUrl
      { id: 1, url: `https://live.nicovideo.jp/watch/${lv}`, __ytUrl: `https://www.youtube.com/watch?v=${VID}&t=3` },
      { id: 4, url: `https://live.nicovideo.jp/watch/${lv}` },
      { id: 2, url: 'https://www.youtube.com/watch?v=abcdefghijk' },
      { id: 3, url: `https://evil.example/watch?v=${VID}` },
    ];
    const c = fakeChrome({ videoId: VID, card: { kind: 'video' } }, tabs);
    const feed = createYtVenueStandaloneCommentFeed(lv, { chrome: c });
    await flush();
    await feed.request('all');
    expect(c.tabs.sendMessage).toHaveBeenCalledTimes(1);
    expect(c.tabs.sendMessage).toHaveBeenCalledWith(1, { type: 'NLS_YT_COMMENT_FEED_LOAD', detail: `all:${VID}` }, { frameId: 0 });
  });

  it('別窓の入口が会場へ渡し、視聴ページの content script が合図をページの世界へ渡す', () => {
    const root = path.resolve(__dirname, '../../..');
    const src = fs.readFileSync(path.join(root, 'extension-youtube/src/ytVenueStandaloneSources.js'), 'utf8');
    expect(src).toMatch(/videoCommentFeed: createYtVenueStandaloneCommentFeed\(want\)/);
    const cc = fs.readFileSync(path.join(root, 'extension-youtube/src/content-chat-entry.js'), 'utf8');
    expect(cc).toMatch(/msg\.type !== YT_COMMENT_FEED_TAB_MSG/);
    expect(cc).toMatch(/m\[2\] !== resolveCurrentVideoId\(\)/);
    expect(cc).toMatch(/new CustomEvent\(YT_COMMENT_FEED_LOAD_EVENT/);
  });
});
