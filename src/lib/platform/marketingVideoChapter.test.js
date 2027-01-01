/**
 * v0.1.2287: 動画・録画のページで取れた公式の数字・気持ち・コメント本文を、マーケHTML の動画の章に抜けなく出す。
 *   ・ライブでは章が空(マーケHTML は1バイトも変わらない)
 *   ・動画・録画では、サービスごとに VIDEO_OFFICIAL_CONCEPTS の項目が全部出る(項目が増えたら自動でこの試験の対象)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VIDEO_CHAPTER_ID,
  isVideoReportKind,
  sectionVideoPageChapterHtml,
  videoChapterTocLabel,
  videoEmotionDistribution,
  videoOfficialMetricRows,
} from './marketingVideoChapter.js';
import {
  OFFICIAL_METRIC_KEYS,
  OFFICIAL_METRIC_LABELS,
  likesLabelFor,
  VIDEO_OFFICIAL_CONCEPTS,
  VIDEO_OFFICIAL_EXTRA_CONCEPTS,
} from '../videoWatch/videoOfficialMetrics.js';
import { OFFICIAL_METRIC_KEYS as FLAT_KEYS } from '../videoWatch/videoOfficialMetricsExtras.js';
import { EMOTION_KINDS } from '../commentEmotionHeatmap.js';
import { normalizeVideoFacts } from '../videoWatch/videoFacts.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { videoPageWordFor } from './marketingPlatformPlan.js';

const NOW = Date.UTC(2026, 10, 30, 3, 0, 0);
const PLATFORMS = Object.keys(VIDEO_OFFICIAL_CONCEPTS);

/** 公式の数を全部入れた platformFacts(ytNicoShim と同じ名前) */
const FULL_FACTS = Object.freeze({
  viewCount: 1234,
  commentCount: 56,
  likeCount: 78,
  hypeCount: 90,
  bookmarkCount: 12,
  giftCount: 3,
  adCount: 4,
  shares: 5,
  supporters: 6,
  itemCount: 7,
  teaBombs: 8,
});

afterEach(() => { vi.useRealTimers(); });

/** @param {number} n */
const rows = (n) => Array.from({ length: n }, (_, i) => ({
  id: `c${i}`,
  liveId: 'lv1',
  text: ['ありがとう！', 'すごい', 'w草', '？？なんで', 'うざい', 'ふむ'][i % 6],
  userId: `u${i % 7}`,
  nickname: `n${i % 7}`,
  capturedAt: NOW + i * 60_000,
}));

/** @param {string} html */
const stable = (html) => html
  .replace(/\d{4}[/-]\d{1,2}[/-]\d{1,2} \d{1,2}:\d{2}:\d{2}/g, 'T')
  .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, 'Z');

describe('公式の数の項目の名前は二重に持たない', () => {
  it('OFFICIAL_METRIC_KEYS は平坦スキーマの8個から shares を除いたもの(順番も同じ)', () => {
    expect([...OFFICIAL_METRIC_KEYS]).toEqual(FLAT_KEYS.filter((k) => k !== 'shares'));
  });
  it('VIDEO_OFFICIAL_CONCEPTS の項目は全部ラベルがある', () => {
    for (const p of PLATFORMS) {
      for (const key of Object.keys(VIDEO_OFFICIAL_CONCEPTS[p])) {
        expect(OFFICIAL_METRIC_KEYS, `${p}.${key}`).toContain(key);
        expect(/** @type {any} */ (OFFICIAL_METRIC_LABELS)[key], `${p}.${key}`).toBeTruthy();
      }
    }
  });
});

describe('動画・録画かどうか(resolveOperatorContentKind の決まり)', () => {
  it.each([['video', true], ['live_replay', true], ['live', false], ['', false], [undefined, false], ['unknown', false]])(
    '%s → %s',
    (kind, want) => expect(isVideoReportKind(kind)).toBe(want),
  );
});

describe.each(PLATFORMS)('%s: 公式の数の表', (platform) => {
  const concepts = VIDEO_OFFICIAL_CONCEPTS[platform];
  const extraConcepts = /** @type {any} */ (VIDEO_OFFICIAL_EXTRA_CONCEPTS)[platform] || {};
  // extras の項目表(ツイキャスのアイテム・お茶爆)も、項目が増えたら自動で対象
  const wantKeys = [
    ...Object.keys(concepts).filter((k) => /** @type {any} */ (concepts)[k] === true),
    ...Object.keys(extraConcepts).filter((k) => extraConcepts[k] === true),
  ];

  it('このサービスにある項目は、全部読めたら全部数で出る', () => {
    const got = videoOfficialMetricRows(platform, FULL_FACTS);
    for (const key of wantKeys) {
      const row = got.find((r) => r.key === key);
      expect(row, key).toBeTruthy();
      expect(row?.state).toBe('ok');
    }
  });

  it('読めていない項目は消さずに「未取得」(0 にしない)', () => {
    const got = videoOfficialMetricRows(platform, {});
    expect(got.map((r) => r.key)).toEqual(wantKeys);
    for (const r of got) {
      expect(r.state).toBe('unread');
      expect(r.value).toBeNull();
      expect(r.text).toBe('未取得');
    }
  });

  it('0件は「0」で出す(未取得と混ぜない)', () => {
    const zero = Object.fromEntries(Object.keys(FULL_FACTS).map((k) => [k, 0]));
    for (const r of videoOfficialMetricRows(platform, zero).filter((x) => wantKeys.includes(x.key))) {
      expect(r.state).toBe('ok');
      expect(r.value).toBe(0);
    }
  });

  it('このサービスに無い項目は出さない', () => {
    const got = videoOfficialMetricRows(platform, {}).map((r) => r.key);
    for (const key of Object.keys(concepts).filter((k) => /** @type {any} */ (concepts)[k] !== true)) {
      expect(got).not.toContain(key);
    }
  });

  it('マーケHTML に、このサービスの項目が全部出る(動画)', () => {
    const c = rows(30);
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(c, 'lv1', { contentKind: 'video' }), {
      ...(platform === 'niconico' ? {} : { platform }),
      commentsForAnalytics: c,
      contentKind: 'video',
      videoReport: { platformId: platform, contentKind: 'video', facts: { ...FULL_FACTS, platform, contentKind: 'video' } },
    });
    expect(html).toContain(`id="${VIDEO_CHAPTER_ID}"`);
    const chapter = html.slice(html.indexOf(`id="${VIDEO_CHAPTER_ID}"`));
    for (const key of wantKeys) {
      expect(chapter, key).toContain(`<th>${key === 'likes' ? likesLabelFor(platform) : /** @type {any} */ (OFFICIAL_METRIC_LABELS)[key]}</th>`);
    }
    expect(html).toContain(`この${videoPageWordFor(platform)}の公式の数字と気持ち`);
    // 折りたたみ(詳しい分析)の外に置き、目次からも飛べる
    // Instagram の投稿だけは、投稿用の7章が本文で、この表は折りたたみの中
    const beforeFold = html.indexOf(`id="${VIDEO_CHAPTER_ID}"`) < html.indexOf('id="mkt-appendix"');
    expect(beforeFold).toBe(platform !== 'instagram');
    expect(html).toContain(`href="#${VIDEO_CHAPTER_ID}"`);
  });

  it('ライブでは章が空で、マーケHTML は videoReport を渡しても1文字も変わらない', () => {
    const c = rows(30);
    // 2回の書き出しが秒をまたぐと、書き出し時刻のところだけ違って落ちる(2026-12-23 版上げが2回止まった)
    vi.useFakeTimers({ toFake: ['Date'], now: NOW + 3_600_000 });
    const base = { ...(platform === 'niconico' ? {} : { platform }), commentsForAnalytics: c, contentKind: 'live' };
    const r = () => aggregateMarketingReport(c, 'lv1', { contentKind: 'live' });
    const plain = stable(buildMarketingDashboardHtml(r(), base));
    const withLive = stable(buildMarketingDashboardHtml(r(), {
      ...base,
      videoReport: { platformId: platform, contentKind: 'live', facts: { ...FULL_FACTS } },
    }));
    expect(withLive).toBe(plain);
    expect(plain).not.toContain(VIDEO_CHAPTER_ID);
    expect(sectionVideoPageChapterHtml({ platformId: platform, contentKind: 'live', facts: FULL_FACTS, comments: c })).toBe('');
    expect(videoChapterTocLabel({ platformId: platform, contentKind: 'live' })).toBe('');
  });
});

describe('extras(シェア・サポーター・アイテム・お茶爆)', () => {
  it('読めたものだけ出す(サービスの表に無いので「未取得」とは書かない)', () => {
    const got = videoOfficialMetricRows('twitcasting', { shares: 5, supporters: 6, itemCount: 7, teaBombs: 8 });
    expect(got.filter((r) => ['shares', 'supporters', 'items', 'teaBombs'].includes(r.key)).map((r) => [r.key, r.value]))
      .toEqual([['shares', 5], ['supporters', 6], ['items', 7], ['teaBombs', 8]]);
    expect(videoOfficialMetricRows('twitcasting', {}).some((r) => r.key === 'shares')).toBe(false);
  });
  it('動画のカードの facts の名前(likes / hype / bookmarks / commentTotal)でも読む', () => {
    const card = normalizeVideoFacts({ likes: 10, hype: 20, mylist: 30, commentTotal: 40, ads: 2, itemCount: 3, teaBombs: 4 });
    expect(card).toMatchObject({ ads: 2, items: 3, teaBombs: 4 });
    const got = Object.fromEntries(videoOfficialMetricRows('niconico', card).map((r) => [r.key, r.value]));
    expect(got).toMatchObject({ likes: 10, bookmarks: 30, comments: 40 });
    const yt = Object.fromEntries(videoOfficialMetricRows('youtube', card).map((r) => [r.key, r.value]));
    expect(yt.hype).toBe(20);
  });
});

describe('気持ちの分布', () => {
  it('8種類を全部返し、合計は本文のあるコメントの件数と同じ', () => {
    const c = [...rows(37), { id: 'x', text: '' }, { id: 'y' }, null];
    const d = videoEmotionDistribution(c);
    expect(d.kinds.map((k) => k.kind)).toEqual([...EMOTION_KINDS]);
    expect(d.total).toBe(37);
    expect(d.kinds.reduce((n, k) => n + k.count, 0)).toBe(37);
    expect(d.kinds.reduce((n, k) => n + k.ratio, 0)).toBeCloseTo(1, 6);
  });
  it('コメントが無ければ 0 件で落ちない', () => {
    expect(videoEmotionDistribution([]).total).toBe(0);
    expect(videoEmotionDistribution(/** @type {any} */ (null)).total).toBe(0);
  });
});

describe('古いカード・壊れた入力でも落ちない', () => {
  it.each([[undefined], [null], [{}], [{ facts: null }], ['x'], [{ likeCount: 'abc', hypeCount: -1 }]])('%j', (facts) => {
    expect(() => sectionVideoPageChapterHtml({ platformId: 'youtube', contentKind: 'video', facts, comments: undefined })).not.toThrow();
    const html = sectionVideoPageChapterHtml({ platformId: 'youtube', contentKind: 'video', facts, comments: [] });
    expect(html).toContain('未取得');
  });
  it('サービスが分からないときは、読めた数だけ出す', () => {
    const got = videoOfficialMetricRows('unknown-service', { viewCount: 3 });
    expect(got.map((r) => r.key)).toEqual(['views']);
  });
});

describe('エスケープ(XSS)', () => {
  it('コメント本文の < > & " はそのまま出さない', () => {
    const evil = '<img src=x onerror=alert(1)>ありがとう&"';
    const html = sectionVideoPageChapterHtml({
      platformId: 'youtube',
      contentKind: 'video',
      facts: {},
      comments: [{ text: evil }],
    });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
  it('マーケHTML でもタイトル・本文が逃げる', () => {
    const c = [...rows(10), { id: 'e', liveId: 'lv1', text: '<script>alert(1)</script>すごい', userId: 'u1', capturedAt: NOW + 999_000 }];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(c, 'lv1', { contentKind: 'video' }), {
      platform: 'youtube',
      commentsForAnalytics: c,
      contentKind: 'video',
      broadcastTitle: '<b>title</b>',
      videoReport: { platformId: 'youtube', contentKind: 'video', facts: {} },
    });
    const chapter = html.slice(html.indexOf(`id="${VIDEO_CHAPTER_ID}"`), html.indexOf('</section>', html.indexOf(`id="${VIDEO_CHAPTER_ID}"`)));
    expect(chapter).not.toContain('<script>');
    expect(chapter).toContain('&lt;script&gt;');
    expect(html).not.toContain('<b>title</b>');
  });
});

describe('動画・録画では、ライブ前提の言い方をしない', () => {
  it.each([['twitcasting', '録画'], ['kick', 'VOD'], ['youtube', '動画']])('%s: 「この配信の記録」でなく「この%sの記録」', (platform, word) => {
    const c = rows(30);
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(c, 'lv1', { contentKind: 'video' }), {
      platform,
      commentsForAnalytics: c,
      contentKind: 'video',
      videoReport: { platformId: platform, contentKind: 'video', facts: {} },
    });
    expect(html).not.toContain('<h2>この配信の記録</h2>');
    expect(html).toContain(`この${word}の記録`);
  });
});
