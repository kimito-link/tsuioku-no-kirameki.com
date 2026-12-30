import { describe, expect, it } from 'vitest';
import { instagrammerCompareHtml, instagrammerCompareRows } from './instagrammerCompare.js';
import { sectionVideoPageChapterHtml } from './platform/marketingVideoChapter.js';

const card = (videoId, ownerId, ownerName, facts, at, extra = {}) => ({
  videoId,
  at,
  card: { platform: 'instagram', ownerId, ownerName, facts, ...extra },
});

describe('インスタグラマーの比較表', () => {
  it('保存済みの別アカウントを並べ、無い値は未取得にする', () => {
    const rows = instagrammerCompareRows([
      card('igpost:AAA', 'alpha', 'アルファ', { likes: 10, commentTotal: 2 }, 10),
      card('igpost:BBB', 'beta', 'ベータ', { likes: 4 }, 20),
      { videoId: 'yt1', at: 30, card: { platform: 'youtube', ownerId: 'other', facts: { likes: 9 } } },
    ]);
    expect(rows.map((r) => r.username)).toEqual(['beta', 'alpha']);
    expect(rows[1]).toMatchObject({ likes: 10, comments: 2, followers: null, engagement: null, savedPosts: 1 });
    expect(rows[0].comments).toBeNull();
    const html = instagrammerCompareHtml(rows);
    expect(html).toContain('インスタグラマーの比較');
    expect(html).toContain('アルファ');
    expect(html).toContain('未取得');
    expect(html).not.toContain('配信者');
  });

  it('同じアカウントの投稿は1行にまとめ、最後に保存した投稿の数を使う', () => {
    const rows = instagrammerCompareRows([
      card('igpost:OLD', 'alpha', 'アルファ', { likes: 1, commentTotal: 1 }, 1),
      card('igpost:NEW', 'alpha', 'アルファ', { likes: 8, commentTotal: 2 }, 5),
      card('igpost:BBB', 'beta', 'ベータ', { likes: 3, commentTotal: 1 }, 4),
    ]);
    const alpha = rows.find((r) => r.username === 'alpha');
    expect(alpha).toMatchObject({ likes: 8, comments: 2, savedPosts: 2 });
    expect(rows).toHaveLength(2);
  });

  it('保存済みが1人なら比較表を作らず、人数だけ書く', () => {
    const html = instagrammerCompareHtml(instagrammerCompareRows([
      card('igpost:AAA', 'alpha', 'アルファ', { likes: 10, commentTotal: 2 }, 10),
    ]));
    expect(html).toContain('2人以上');
    expect(html).not.toContain('<table');
  });

  it('比較表は Instagram の動画レポートにだけ出て、ほかのサービスは変わらない', () => {
    const rows = instagrammerCompareRows([
      card('igpost:AAA', 'alpha', 'アルファ', { likes: 10, commentTotal: 2 }, 10),
      card('igpost:BBB', 'beta', 'ベータ', { likes: 4, commentTotal: 1 }, 20),
    ]);
    const base = { contentKind: 'video', facts: { likes: 3, commentTotal: 1 }, comments: [], title: '題' };
    const ig = sectionVideoPageChapterHtml({ ...base, platformId: 'instagram', instagrammerCompare: rows });
    expect(ig).toContain('インスタグラマーの比較');
    for (const platformId of ['youtube', 'niconico', 'tiktok', 'twitch', 'kick']) {
      const before = sectionVideoPageChapterHtml({ ...base, platformId });
      const after = sectionVideoPageChapterHtml({ ...base, platformId, instagrammerCompare: rows });
      expect(after).toBe(before);
    }
  });
});
