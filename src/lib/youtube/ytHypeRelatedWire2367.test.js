// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { hypePointsFromDom } from '../videoWatch/videoOfficialMetrics.js';
import { ytRelatedVideosFromDom, countYtRelatedLiveVideos } from './ytRelatedVideos.js';
import { mergeYtStreamSummary } from './ytStreamStorePolicy.js';
import { slimSummaryForStorage, summaryFactsSignature } from './ytSplitPersist.js';
import { panelExtraChips, venueItemsForPlatform, videoVenueItems } from '../platform/platformMetrics.js';
import { videoTopStatsModel } from '../videoWatch/videoTopStats.js';
import { videoOfficialMetricRows } from '../platform/marketingVideoChapter.js';
import { buildOperatorReportModel } from '../marketingOperatorReport.js';
import { renderOperatorReportHtml } from '../marketingOperatorReportHtml.js';

const ROOT = join(import.meta.dirname, '../../..');

describe('ytHypeRelatedWire2367: YouTube hype & related live wiring', () => {
  it('wires hypePointsFromDom through summary store, videoTopStats, videoVenueItems, and marketingVideoChapter', () => {
    document.body.innerHTML = '<div id="above-the-fold"><span>12,345 ハイプポイント</span></div>';
    const hype = hypePointsFromDom(document);
    expect(hype).toBe(12345);

    const sum = mergeYtStreamSummary(null, { videoId: 'ZRtdQ81jPUQ', contentKind: 'video', slotHypeCount: hype }, 1000);
    expect(sum.slotHypeCount).toBe(12345);
    const slim = slimSummaryForStorage(sum);
    expect(slim?.slotHypeCount).toBe(12345);
    expect(summaryFactsSignature(slim)).not.toBe(summaryFactsSignature({ contentKind: 'video' }));

    const top = videoTopStatsModel({ viewCount: 1000, facts: { commentTotal: 50, hype } });
    expect(top?.chips.find((c) => c.key === 'hype')).toMatchObject({ label: 'ハイプ', value: 12345 });

    const venue = videoVenueItems({ platform: 'youtube', viewCount: 1000, hypeCount: hype });
    expect(venue.find((i) => i.key === 'hype')).toMatchObject({ label: 'ハイプポイント', text: '12,345' });

    const mktRows = videoOfficialMetricRows('youtube', { viewCount: 1000, hypeCount: hype });
    expect(mktRows.find((r) => r.key === 'hype')).toMatchObject({ label: 'ハイプポイント', value: 12345, state: 'ok' });

    // Omitted when absent
    expect(videoTopStatsModel({ viewCount: 1000, facts: {} })?.chips.find((c) => c.key === 'hype')).toBeUndefined();
    expect(videoVenueItems({ platform: 'youtube', viewCount: 1000 }).find((i) => i.key === 'hype')).toBeUndefined();
  });

  it('wires ytRelatedVideosFromDom live count into summary store, POP, Venue, videoTopStats, and Marketing HTML', () => {
    document.body.innerHTML = `
      <ytd-watch-next-secondary-results-renderer>
        <yt-lockup-view-model>
          <a href="/watch?v=aaaaaaaaaaa"><h3 title="Live A">Live A</h3></a>
          <div class="yt-content-metadata-view-model__metadata-row">Ch A</div>
          <div class="yt-content-metadata-view-model__metadata-row">1,200 人が視聴中</div>
        </yt-lockup-view-model>
        <yt-lockup-view-model>
          <a href="/watch?v=bbbbbbbbbbb"><h3 title="Live B">Live B</h3></a>
          <div class="yt-content-metadata-view-model__metadata-row">Ch B</div>
          <div class="yt-content-metadata-view-model__metadata-row">ライブ配信中 • 500 人が視聴中</div>
        </yt-lockup-view-model>
        <yt-lockup-view-model>
          <a href="/watch?v=ccccccccccc"><h3 title="Vod C">Vod C</h3></a>
          <div class="yt-content-metadata-view-model__metadata-row">Ch C</div>
          <div class="yt-content-metadata-view-model__metadata-row">10万 回視聴 • 2日前</div>
        </yt-lockup-view-model>
      </ytd-watch-next-secondary-results-renderer>
    `;
    const related = ytRelatedVideosFromDom(document);
    expect(related.length).toBe(3);
    const liveCount = countYtRelatedLiveVideos(related);
    expect(liveCount).toBe(2);

    const sum = mergeYtStreamSummary(null, { videoId: 'Dxi1CRQMQZo', contentKind: 'live', relatedLiveCount: liveCount }, 1000);
    expect(sum.relatedLiveCount).toBe(2);
    const slim = slimSummaryForStorage(sum);
    expect(slim?.relatedLiveCount).toBe(2);

    // POP & Live Venue
    const popChips = panelExtraChips('youtube', { contentKind: 'live', relatedLiveCount: 2 });
    expect(popChips.find((c) => c.key === 'relatedLive')).toMatchObject({ label: '関連でライブ中', text: '2', unit: '件' });
    const liveVenue = venueItemsForPlatform('youtube', {
      records: { text: '10', isPlaceholder: false },
      concurrent: { text: '100', isPlaceholder: false },
      streamAge: { text: '5分', isPlaceholder: false },
      facts: { contentKind: 'live', viewers: 100, relatedLiveCount: 2 },
    });
    expect(liveVenue?.find((i) => i.key === 'relatedLive')).toMatchObject({ label: '関連でライブ中', text: '2', unit: '件' });

    // Video Venue & Video POP
    const vidVenue = videoVenueItems({ platform: 'youtube', viewCount: 500, relatedLiveCount: 2 });
    expect(vidVenue.find((i) => i.key === 'relatedLive')).toMatchObject({ label: '関連でライブ中', text: '2', unit: '件' });
    const vidTop = videoTopStatsModel({ viewCount: 500, facts: {}, related });
    expect(vidTop?.chips.find((c) => c.key === 'relatedLive')).toMatchObject({ label: '関連でライブ中', value: 2, unit: '件' });

    // Marketing HTML related section
    const model = buildOperatorReportModel({
      platformId: 'youtube',
      contentKind: 'video',
      broadcasterName: 'テスト配信者',
      comments: [],
      relatedChip: {
        chipLabel: 'すべて',
        chipLabels: ['すべて', '関連動画'],
        videos: [{ title: 'Live A', channel: 'Ch A', videoId: 'aaaaaaaaaaa', href: '/watch?v=aaaaaaaaaaa', duration: '', isOwn: false }],
        ownCount: 0,
        liveCount: 2,
        capturedAt: 1000,
      },
    });
    const html = renderOperatorReportHtml(model);
    expect(html).toContain('関連欄でいまライブ配信中（視聴中表示）は <b>2件</b> でした。');

    // Omitted when 0 or absent
    expect(panelExtraChips('youtube', { contentKind: 'live', relatedLiveCount: 0 }).find((c) => c.key === 'relatedLive')).toBeUndefined();
    expect(videoVenueItems({ platform: 'youtube', viewCount: 500, relatedLiveCount: 0 }).find((i) => i.key === 'relatedLive')).toBeUndefined();
    const modelNoLive = buildOperatorReportModel({
      platformId: 'youtube',
      contentKind: 'video',
      broadcasterName: 'テスト配信者',
      comments: [],
      relatedChip: {
        chipLabel: 'すべて',
        chipLabels: ['すべて'],
        videos: [{ title: 'Vod C', channel: 'Ch C', videoId: 'ccccccccccc', href: '/watch?v=ccccccccccc', duration: '10:00', isOwn: false }],
        ownCount: 0,
        capturedAt: 1000,
      },
    });
    expect(renderOperatorReportHtml(modelNoLive)).not.toContain('関連欄でいまライブ配信中');
  });

  it('wiring contract: content-chat-entry and yt-page-boot call existing helpers without adding new observers', () => {
    const chatSrc = readFileSync(join(ROOT, 'extension-youtube/src/content-chat-entry.js'), 'utf8');
    expect(chatSrc).toContain('hypePointsFromDom(document)');
    expect(chatSrc).toContain('countYtRelatedLiveVideos(relatedVideos)');
    const bootSrc = readFileSync(join(ROOT, 'src/extension/yt-page-boot.js'), 'utf8');
    expect(bootSrc).toContain('countYtRelatedLiveVideos(ytRelatedVideosFromDom(document))');
  });
});

describe('2374: master と WIRE の公式指標を同時に維持する', () => {
  it('高評価・ハイプ・関連ライブ・登録者を同じ要約で保存し、それぞれの変化を検知する', () => {
    const merged = mergeYtStreamSummary(null, {
      videoId: 'ZRtdQ81jPUQ', contentKind: 'video',
      slotLikeCount: 345, slotHypeCount: 1234, relatedLiveCount: 2,
      followerSample: { count: 120000, at: 1000, noun: 'チャンネル登録者' },
    }, 1000);
    const slim = slimSummaryForStorage(merged);
    expect(slim).toMatchObject({ slotLikeCount: 345, slotHypeCount: 1234, relatedLiveCount: 2 });
    expect(slim?.followerSamples).toMatchObject([{ count: 120000 }]);
    const signature = summaryFactsSignature(slim);
    for (const key of ['slotLikeCount', 'slotHypeCount', 'relatedLiveCount']) {
      expect(summaryFactsSignature({ ...slim, [key]: 9999 })).not.toBe(signature);
    }
    expect(summaryFactsSignature({ ...slim, followerSamples: [{ count: 120001 }] })).not.toBe(signature);
  });

  it('動画会場でハイプ・登録者数・関連ライブ件数が共存する', () => {
    const items = videoVenueItems({ platform: 'youtube', viewCount: 1000, hypeCount: 1234, followers: 120000, relatedLiveCount: 2 });
    expect(items.find(i => i.key === 'hype')).toMatchObject({ text: '1,234' });
    expect(items.find(i => i.key === 'followers')).toMatchObject({ text: '120,000', unit: '人' });
    expect(items.find(i => i.key === 'relatedLive')).toMatchObject({ text: '2', unit: '件' });
  });
});
