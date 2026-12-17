import { describe, it, expect } from 'vitest';
import { influenceKeysForPerson } from './influentialViewer.js';
import { ytMergedStorageKey } from './youtube/ytMergedIsolation.js';
import { twVodCommenterLogins } from './twitch/twUsersIconLookup.js';
import { videoCardExportComments } from './videoWatch/videoCardMarketingSource.js';
import { mergeArchivedExportComments } from './videoWatch/videoCommentArchive.js';

describe('コメントした人の登録者数・フォロワー数 2026-12-17', () => {
  it('Twitch 録画の行 tw:<login> から tw:@login の控えも引く', () => {
    expect(influenceKeysForPerson({ userId: 'tw:kataokabrian' })).toContain('tw:@kataokabrian');
    expect(influenceKeysForPerson({ userId: 'tw:12345' })).not.toContain('tw:@12345');
  });
  it('人数の控えは仕切りの内でも外でも素のキー 1 つ', () => {
    expect(ytMergedStorageKey('nls_influence_v1')).toBe('nls_influence_v1');
  });
  it('Twitch 録画は顔があるコメントした人もフォロワー数のために聞く', () => {
    const authors = [{ id: 'tw:aaa', avatarUrl: 'https://x/a.png' }, { id: 'tw:bbb', avatarUrl: '' }];
    expect(twVodCommenterLogins(authors, {}, () => false, true).sort()).toEqual(['aaa', 'bbb']);
    expect(twVodCommenterLogins(authors, {}, () => false, false)).toEqual(['bbb']);
  });
  it('ニコニコ動画の videoRows の名前を人ごとの行から引き当てる', () => {
    const wrap = { at: 1, card: {
      platform: 'niconico', videoId: 'sm1',
      videoRows: [
        { id: 'no1', channelId: '111', name: '', text: 'a', postedAtMs: 10 },
        { id: 'no2', channelId: 'nvc:xyz', name: '', text: 'b', postedAtMs: 11 },
      ],
      behavior: { rows: [{ id: '111', name: 'ハンマ～', comments: [{ id: 'no1', text: 'a' }] }] },
    } };
    const out = videoCardExportComments(wrap, 'sm1');
    expect(out.find((c) => c.id === 'no1')?.nickname).toBe('ハンマ～');
    expect(out.find((c) => c.id === 'no2')?.nickname).toBe('名無しさん');
  });
  it('控えの行に名前が無ければカードの同じコメントの名前を使う', () => {
    const merged = mergeArchivedExportComments(
      [{ id: 'no1', commentId: 'no1', nickname: 'ハンマ～', userId: '111', text: 'a' }],
      [{ id: 'no1', commentId: 'no1', nickname: '', userId: 'nvc:x', text: 'a' }],
    );
    expect(merged[0].nickname).toBe('ハンマ～');
  });
});
