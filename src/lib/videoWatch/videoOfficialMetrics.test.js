import { describe, expect, it } from 'vitest';
import {
  buildOfficialMetrics,
  officialMetric,
  officialMetricsFromNicoWatchCount,
  officialMetricsFromFacts,
  parseHypePointsText,
  hypePointsFromDom,
  hypePointsFromYtPayload,
  readYouTubeHypePoints,
  officialMetricValue,
  OFFICIAL_METRIC_LABELS,
} from './videoOfficialMetrics.js';

describe('officialMetric', () => {
  it('無い・未読・0件を分ける', () => {
    expect(officialMetric(12)).toEqual({ value: 12, state: 'ok' });
    expect(officialMetric(0)).toEqual({ value: 0, state: 'ok' });
    expect(officialMetric(null)).toEqual({ value: null, state: 'unread' });
    expect(officialMetric(undefined)).toEqual({ value: null, state: 'unread' });
    expect(officialMetric('', { hasConcept: true })).toEqual({ value: null, state: 'unread' });
    expect(officialMetric(0, { hasConcept: false })).toEqual({ value: null, state: 'missingConcept' });
    expect(officialMetric(99, { hasConcept: false })).toEqual({ value: null, state: 'missingConcept' });
  });
});

describe('buildOfficialMetrics', () => {
  it('YouTube の動画はハイプと高評価の項目があり、無い項目は missingConcept', () => {
    const m = buildOfficialMetrics({
      platform: 'youtube',
      contentKind: 'video',
      values: { views: 1000, comments: 10, likes: 179000, hype: 3200 },
    });
    expect(m.views).toEqual({ value: 1000, state: 'ok' });
    expect(m.likes).toEqual({ value: 179000, state: 'ok' });
    expect(m.hype).toEqual({ value: 3200, state: 'ok' });
    expect(m.bookmarks.state).toBe('missingConcept');
    expect(m.gifts.state).toBe('missingConcept');
    expect(m.ads.state).toBe('missingConcept');
    expect(OFFICIAL_METRIC_LABELS.hype).toBe('ハイプポイント');
    expect(OFFICIAL_METRIC_LABELS.likes).toBe('高評価');
  });

  it('YouTube でもハイプがまだ読めなければ unread(0 にしない)', () => {
    const m = buildOfficialMetrics({ platform: 'youtube', contentKind: 'video', values: { likes: 3 } });
    expect(m.hype).toEqual({ value: null, state: 'unread' });
    expect(m.likes).toEqual({ value: 3, state: 'ok' });
    expect(m.views.state).toBe('unread');
  });

  it('Twitch の録画にハイプポイントと高評価の項目は無い', () => {
    const m = buildOfficialMetrics({ platform: 'twitch', contentKind: 'video', values: { views: 50 } });
    expect(m.views).toEqual({ value: 50, state: 'ok' });
    expect(m.likes.state).toBe('missingConcept');
    expect(m.hype.state).toBe('missingConcept');
    expect(m.bookmarks.state).toBe('missingConcept');
  });
});

describe('officialMetricsFromNicoWatchCount', () => {
  it('既読の watch count から like と mylist を読む(通信しない)', () => {
    const m = officialMetricsFromNicoWatchCount({ view: 23142299, comment: 5704936, mylist: 183280, like: 46515 });
    expect(m.views).toEqual({ value: 23142299, state: 'ok' });
    expect(m.comments).toEqual({ value: 5704936, state: 'ok' });
    expect(m.likes).toEqual({ value: 46515, state: 'ok' });
    expect(m.bookmarks).toEqual({ value: 183280, state: 'ok' });
    expect(m.hype.state).toBe('missingConcept');
    expect(officialMetricValue(m.likes)).toBe(46515);
    expect(officialMetricValue(m.hype)).toBeNull();
  });

  it('like が 0 なら 0件、無いキーは未読', () => {
    const m = officialMetricsFromNicoWatchCount({ view: 10, like: 0 });
    expect(m.likes).toEqual({ value: 0, state: 'ok' });
    expect(m.bookmarks).toEqual({ value: null, state: 'unread' });
    expect(m.comments.state).toBe('unread');
  });
});

describe('parseHypePointsText / DOM / ytInitialData', () => {
  it('概要欄や再生数横の「N ハイプポイント」を読む', () => {
    expect(parseHypePointsText('1,234 ハイプポイント')).toBe(1234);
    expect(parseHypePointsText('3200ハイプポイント')).toBe(3200);
    expect(parseHypePointsText('8,765 hype points')).toBe(8765);
    expect(parseHypePointsText('1 hype point')).toBe(1);
    expect(parseHypePointsText('再生 12,345 回')).toBeNull();
    expect(parseHypePointsText('1.2万 ハイプポイント')).toBe(12000);
    expect(parseHypePointsText('12.3K hype points')).toBe(12300);
    expect(parseHypePointsText('ハイプポイント: 300')).toBe(300);
    expect(parseHypePointsText('ハイプ ランク 第 1 位')).toBeNull();
    expect(parseHypePointsText('ハイプランク第1位')).toBeNull();
    expect(parseHypePointsText('ハイプランク 第2位 / 4,200 ハイプポイント')).toBe(4200);
    expect(parseHypePointsText('0 ハイプポイント')).toBe(0);
  });

  it('描かれている DOM の再生数の近くから読む', async () => {
    const { Window } = await import('happy-dom');
    const win = new Window();
    win.document.body.innerHTML = `<div id="above-the-fold"><div id="info">再生 12,345 回 3,210 ハイプポイント</div></div>`;
    expect(hypePointsFromDom(win.document)).toBe(3210);
    win.close();
  });

  it('既読の ytInitialData のキーと文言から読む(heatMarker は拾わない)', () => {
    expect(hypePointsFromYtPayload({
      contents: { videoPrimaryInfoRenderer: { hypePointCount: '2468' } },
    })).toBe(2468);
    expect(hypePointsFromYtPayload({
      frameworkUpdates: { entityBatchUpdate: { mutations: [{ payload: { hypePoints: 90 } }] } },
    })).toBe(90);
    expect(hypePointsFromYtPayload({
      engagementPanels: [{ description: 'この動画は 4,321 ハイプポイントです' }],
    })).toBe(4321);
    expect(hypePointsFromYtPayload({
      playerOverlays: { heatMarkers: [{ heatMarkerRenderer: { heatMarkerIntensityScoreNormalized: 1 } }] },
    })).toBeNull();
  });

  it('DOM が優先、無ければ payload', async () => {
    const { Window } = await import('happy-dom');
    const win = new Window();
    win.document.body.innerHTML = `<div id="description">555 ハイプポイント</div>`;
    expect(readYouTubeHypePoints(win.document, { hypePointCount: 1 }, null)).toBe(555);
    expect(readYouTubeHypePoints(win.document, null, { microformat: { hypePointCount: 7 } })).toBe(555);
    win.document.body.innerHTML = `<div id="description">再生 10 回</div>`;
    expect(readYouTubeHypePoints(win.document, { video: { hypePointCount: 7 } }, null)).toBe(7);
    win.close();
  });
});

describe('officialMetricsFromFacts', () => {
  it('会場の facts の loose な数から共通形にする', () => {
    const m = officialMetricsFromFacts({
      platform: 'youtube',
      contentKind: 'video',
      viewCount: 10,
      commentCount: 2,
      likes: 8,
      hypeCount: 4,
    });
    expect(m.views.value).toBe(10);
    expect(m.comments.value).toBe(2);
    expect(m.likes.value).toBe(8);
    expect(m.hype.value).toBe(4);
  });
});
