import { describe, it, expect } from 'vitest';
import { buildViewerBehaviorBoard } from '../viewerBehavior.js';
import {
  VIDEO_CARD_STORED_PEOPLE_CAP,
  compactVideoWatchCardForStorage,
  hydrateVideoWatchCardBehavior,
  slimBehaviorRowForStorage,
} from './videoWatchCardStorage.js';
import { videoWatchCardArchiveKey } from './videoCommentArchive.js';
import { videoArchiveKeyForYoutubeVideo } from './videoCommentArchive.js';

function fatCard(nPeople, commentsEach = 1) {
  const people = [];
  const archiveRows = [];
  for (let i = 0; i < nPeople; i += 1) {
    const id = `UC${String(i).padStart(22, '0')}`;
    const comments = [];
    for (let c = 0; c < commentsEach; c += 1) {
      const commentId = `c${i}-${c}`;
      const row = {
        commentId,
        id: commentId,
        channelId: id,
        userId: id,
        name: `人${i}`,
        handle: `@u${i}`,
        avatarUrl: `https://yt3.ggpht.com/a${i}=s88-c-k-c0x00ffffff-no-rj`,
        text: `コメント本文 ${i}-${c} ${'あ'.repeat(40)}`,
        postedAtMs: 1_700_000_000_000 + i,
        at: 1_700_000_000_000 + i,
      };
      comments.push(row);
      archiveRows.push(row);
    }
    people.push({
      id,
      name: `人${i}`,
      avatarUrl: `https://yt3.ggpht.com/a${i}=s88-c-k-c0x00ffffff-no-rj`,
      commentCount: commentsEach,
      at: 1_700_000_000_000 + i,
      handle: `@u${i}`,
      channelId: id,
      comments,
    });
  }
  const behavior = buildViewerBehaviorBoard({
    cap: people.length,
    visiblePeople: people,
    historyReady: true,
    nowMs: 1_700_000_100_000,
    platform: 'youtube',
    contentKind: 'video',
  });
  const card = {
    videoId: 'PqJNc9KVIZE',
    platform: 'youtube',
    contentKind: 'video',
    readComments: nPeople * commentsEach,
    videoCommentReadCount: nPeople * commentsEach,
    videoAuthorCount: nPeople,
    officialCommentCount: 20031,
    videoRows: people.slice(0, 200).map((p) => ({ id: p.id, name: p.name, text: p.comments[0].text })),
    venue: { seats: Array.from({ length: 24 }, (_, i) => ({ id: people[i].id, name: people[i].name })) },
    behavior,
  };
  return { card, archiveRows };
}

describe('videoWatchCardStorage: 小さくして控えから戻す', () => {
  it('人数の上限と本文なし。記録の件数は残る', () => {
    const { card } = fatCard(200);
    const slim = compactVideoWatchCardForStorage(card);
    expect(slim.rosterInArchive).toBe(true);
    expect(slim.readComments).toBe(200);
    expect(slim.videoCommentReadCount).toBe(200);
    expect(slim.officialCommentCount).toBe(20031);
    expect(slim.behavior.rows.length).toBe(VIDEO_CARD_STORED_PEOPLE_CAP);
    expect(slim.behavior.rows.every((r) => !r.comments && !r.creatorReplies && !r.viewerReplies)).toBe(true);
    expect(slim.videoRows.length).toBe(200);
    expect(slim.venue.seats.length).toBe(24);
    expect(slimBehaviorRowForStorage({ id: 'a', comments: [{ text: 'x' }], creatorReplies: [1] }).comments).toBeUndefined();
  });

  it('2 万人の札を小さくすると、保存用 JSON は 1MB より十分小さい', () => {
    const rows = [];
    for (let i = 0; i < 20000; i += 1) {
      const id = `UC${String(i).padStart(22, '0')}`;
      rows.push({
        id,
        name: `人${i}`,
        avatarUrl: `https://yt3.ggpht.com/a${i}=s88-c-k-c0x00ffffff-no-rj`,
        commentCount: 1,
        comments: [{ commentId: `c${i}`, text: `コメント本文 ${i} ${'あ'.repeat(40)}`, channelId: id }],
        creatorReplies: [],
        viewerReplies: [],
      });
    }
    const card = {
      videoId: 'PqJNc9KVIZE',
      platform: 'youtube',
      contentKind: 'video',
      readComments: 20000,
      videoCommentReadCount: 20000,
      videoAuthorCount: 20000,
      officialCommentCount: 20031,
      videoRows: rows.slice(0, 200).map((r) => ({ id: r.id, name: r.name, text: r.comments[0].text })),
      venue: { seats: rows.slice(0, 24).map((r) => ({ id: r.id, name: r.name })) },
      behavior: { rows, visibleCount: 20000, platform: 'youtube', contentKind: 'video' },
    };
    const fatBytes = Buffer.byteLength(JSON.stringify(card), 'utf8');
    const slim = compactVideoWatchCardForStorage(card);
    const slimBytes = Buffer.byteLength(JSON.stringify(slim), 'utf8');
    expect(fatBytes).toBeGreaterThan(5_000_000);
    expect(slimBytes).toBeLessThan(1_000_000);
    expect(slimBytes).toBeLessThan(400_000);
    expect(slim.behavior.rows.length).toBe(VIDEO_CARD_STORED_PEOPLE_CAP);
    expect(slim.readComments).toBe(20000);
    expect(slim.rosterCount).toBe(20000);
  });

  it('控えの行から名簿と本文を戻す。詳細にコメントが付く', () => {
    const { card, archiveRows } = fatCard(120, 1);
    const slim = compactVideoWatchCardForStorage(card);
    const hydrated = hydrateVideoWatchCardBehavior(slim, archiveRows);
    expect(hydrated.rows.length).toBe(120);
    const withText = hydrated.rows.filter((r) => Array.isArray(r.comments) && r.comments.some((c) => String(c.text || '').includes('コメント本文')));
    expect(withText.length).toBe(120);
    expect(slim.readComments).toBe(120);
  });

  it('YouTube のカードから控えの鍵が取れる', () => {
    expect(videoWatchCardArchiveKey({ videoId: 'PqJNc9KVIZE', platform: 'youtube' }))
      .toBe(videoArchiveKeyForYoutubeVideo('PqJNc9KVIZE'));
  });
});
