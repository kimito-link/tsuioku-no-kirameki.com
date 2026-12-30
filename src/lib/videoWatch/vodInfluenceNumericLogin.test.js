import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { readVodWatchDom } from './vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel, vodCommentsInPageOrder } from './videoWatchCard.js';
import { videoCommentRowsForStore } from './videoCommentRows.js';
import { influenceKeysForPerson } from '../influentialViewer.js';

const docOf = (h) => { const w = new Window(); w.document.write(h); return w.document; };

describe('動画・録画で数字だけのログイン名・ユーザー名でも影響力の控えを引ける', () => {
  it('Twitch 録画の人はログイン名を別に残し、数字だけでも tw:@<login> を引く', () => {
    const seed = [
      { login: '12345', displayName: 'Num', offsetSec: 3, text: 'hello' },
      { login: 'abc_def', displayName: 'Abc', offsetSec: 4, text: 'hi' },
    ];
    const read = readVodWatchDom(docOf('<html></html>'), { platform: 'twitch' }, { twSeedRows: seed });
    const numeric = read.authors.find((a) => a.id === 'tw:12345');
    expect(numeric?.login).toBe('12345');
    expect(influenceKeysForPerson(numeric)).toContain('tw:@12345');
    const card = buildVodVideoWatchCardModel({ videoId: 'v1', platform: 'twitch', videoAuthors: read.authors });
    const stored = videoCommentRowsForStore(vodCommentsInPageOrder(read.authors), { videoId: 'v1', platform: 'twitch' });
    const row = stored.find((r) => r.channelId === 'tw:12345');
    expect(row?.login).toBe('12345');
    expect(influenceKeysForPerson(row)).toContain('tw:@12345');
    const person = (card.behavior?.rows || []).find((p) => p.id === 'tw:12345');
    expect(influenceKeysForPerson(person)).toContain('tw:@12345');
  });

  it('TikTok 動画の数字だけのユーザー名も、保存した行に login が残る', () => {
    const authors = [{ id: 'tt:12345', name: 'n', userId: '999', login: '12345', comments: [{ id: 'c1', text: 't' }] }];
    const stored = videoCommentRowsForStore(vodCommentsInPageOrder(authors), { videoId: 'v2', platform: 'tiktok' });
    expect(stored[0]?.login).toBe('12345');
    expect(influenceKeysForPerson(stored[0])).toContain('tt:@12345');
  });

  it('ログイン名の無い人の行には login を足さない', () => {
    const authors = [{ id: 'yt:UC123', name: 'n', comments: [{ id: 'c1', text: 't' }] }];
    const stored = videoCommentRowsForStore(vodCommentsInPageOrder(authors), { videoId: 'v3', platform: 'youtube' });
    expect('login' in stored[0]).toBe(false);
  });

  it('ミクチャの投稿動画でも、コメントした人のファン数を取りに行く', () => {
    const src = readFileSync(new URL('../../extension/vod-video-watch-entry.js', import.meta.url), 'utf8');
    expect(src).toMatch(/if \(isMxMovie\) scheduleMxMovieCommenterFollowers\(read\.authors\);/);
  });

  it('TikTok のページ埋め込みコメントも login と userId を残し、数字だけのユーザー名は tt:@<ユーザー名> で引く', () => {
    const data = { comment: [{ cid: 'c1', text: 'hi', user: { uid: '999', uniqueId: '12345', nickname: 'n' } }] };
    const doc = docOf('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">' + JSON.stringify(data) + '</script>');
    const read = readVodWatchDom(doc, { platform: 'tiktok' });
    const person = read.authors.find((a) => a.id === 'tt:@12345');
    expect(person?.login).toBe('12345');
    expect(person?.userId).toBe('999');
    expect(influenceKeysForPerson(person)).toEqual(['tt:@12345']);
  });

  it('数字だけのユーザー名の人と、uniqueId が無く uid がその数字の別人は、1人にまとめない', () => {
    const data = { comment: [
      { cid: 'c1', text: 'a', user: { uid: '999', uniqueId: '12345', nickname: 'A' } },
      { cid: 'c2', text: 'b', user: { uid: '12345', nickname: 'B' } },
    ] };
    const doc = docOf('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">' + JSON.stringify(data) + '</script>');
    const read = readVodWatchDom(doc, { platform: 'tiktok' });
    expect(read.authors).toHaveLength(2);
    const a = read.authors.find((p) => p.login === '12345');
    const b = read.authors.find((p) => p.userId === '12345' && !p.login);
    expect(a?.id).toBe('tt:@12345');
    expect(a?.userId).toBe('999');
    expect(b?.id).toBe('tt:12345');
    expect(influenceKeysForPerson(a)).toEqual(['tt:@12345']);
    expect(influenceKeysForPerson(b)).toContain('tt:12345');
  });

  it('一覧の口の行でも、数字だけのユーザー名の人と uid がその数字の別人は別の人のまま', () => {
    const read = readVodWatchDom(docOf('<html></html>'), { platform: 'tiktok' }, { ttSeedRows: [
      { uniqueId: '12345', uid: '999', nickname: 'A', commentId: 'c1', text: 'a' },
      { uid: '12345', nickname: 'B', commentId: 'c2', text: 'b' },
    ] });
    expect(read.authors).toHaveLength(2);
  });
});
