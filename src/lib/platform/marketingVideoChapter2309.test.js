import { describe, expect, it } from 'vitest';
import { sectionVideoPageChapterHtml } from './marketingVideoChapter.js';
import { videoCardMarketingId, videoCardExportSnapshot } from '../videoWatch/videoCardMarketingSource.js';
import { computePseudoLvForVideoId } from '../youtube/ytPseudoLv.js';
import { videoArchiveFromCardWrap } from '../videoWatch/videoCommentArchive.js';

describe('v0.1.2309: マーケHTML にも動画の頭と関連動画を入れる', () => {
  const wrap = {
    videoId: 'UC_qla6FQwM',
    card: {
      kind: 'video', title: 'ヒビカセ', viewCount: 100, facts: { commentTotal: 7496, likes: 396230 },
      head: { title: '[MV] ヒビカセ', channelName: 'Reol Official', channelUrl: 'https://www.youtube.com/channel/UCxxxxxxxxxxxxxxxxxxxxxx', subscribersText: 'チャンネル登録者数 100万人', description: '概要の本文' },
      related: [{ videoId: 'AAAAAAAAAAA', url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', title: '関連の題', channel: 'ch', viewsText: '1万 回視聴', whenText: '1 日前', isLive: false }],
      videoRows: [{ id: 'c1', text: 'こんにちは', userId: 'u1', name: 'a', capturedAt: 1 }],
    },
  };
  it('YouTube の動画のカードも、会場と同じ仮の lv で開く', () => {
    expect(videoCardMarketingId(wrap)).toBe(computePseudoLvForVideoId('UC_qla6FQwM'));
  });
  it('スナップショットにチャンネル名・頭・関連動画が入る', () => {
    const s = /** @type {any} */ (videoCardExportSnapshot(wrap));
    expect(s.platform).toBe('youtube');
    expect(s.title).toBe('[MV] ヒビカセ');
    expect(s.broadcasterName).toBe('Reol Official');
    expect(s.videoHead.description).toBe('概要の本文');
    expect(s.relatedVideos).toHaveLength(1);
  });
  it('動画の章に、動画の情報(題・チャンネル・登録者・概要)と関連動画の表が出る。ライブでは出ない', () => {
    const s = /** @type {any} */ (videoCardExportSnapshot(wrap));
    const html = sectionVideoPageChapterHtml({ platformId: 'youtube', contentKind: 'video', facts: s.platformFacts, comments: [], title: s.title, head: s.videoHead, related: s.relatedVideos });
    expect(html).toContain('Reol Official');
    expect(html).toContain('チャンネル登録者数 100万人');
    expect(html).toContain('概要の本文');
    expect(html).toContain('関連動画（ページの右に出ていた 1 本）');
    expect(html).toContain('href="https://www.youtube.com/watch?v=AAAAAAAAAAA"');
    expect(sectionVideoPageChapterHtml({ platformId: 'youtube', contentKind: 'live', head: s.videoHead })).toBe('');
  });
  it('YouTube の動画のカードは、ID が付いてもカードからは控えない(全部の行は background が直接控える)', () => {
    expect(videoArchiveFromCardWrap(wrap)).toBeNull();
  });
});
