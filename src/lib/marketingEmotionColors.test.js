/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { applyEmotionTone, EMOTION_KINDS, emotionColorOf, emotionMetaOf, scoreToHeatColor, SENTIMENT_EMOTION_KIND, TEMPERATURE_TABLE } from './commentEmotionHeatmap.js';
import { ATMOSPHERE_BANDS } from './atmosphereBalance.js';
import { atmosphereCompactInnerHtml } from './atmosphereBalanceRender.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { STREAM_PLATFORMS } from './platform/streamPlatform.js';

const texts = { cheer: 'ありがとう', moved: '感動', wow: 'えっ', fun: '楽しい', plain: 'ふむ', sad: '悲しい', ask: 'なんで？', harsh: '最悪' };
const comments = Array.from({ length: 24 }, (_, i) => ({ id: `c${i}`, liveId: 'lv1', text: Object.values(texts)[i % 8], userId: `u${i % 4}`, capturedAt: Date.UTC(2026, 11, 1) + i * 60_000, commentNo: String(i + 1) }));
const platforms = ['niconico', 'youtube', ...Object.keys(STREAM_PLATFORMS)];
const rootOf = (html) => { const el = document.createElement('div'); el.innerHTML = html; return el; };

describe('吹き出し・POP・会場・マーケレポートの感情色の一致', () => {
  it('代表色は既存の温度表から導き、8種類すべての吹き出しと一致する', () => {
    for (const kind of EMOTION_KINDS) {
      const el = document.createElement('span');
      const result = applyEmotionTone(el, texts[kind]);
      expect(result?.kind).toBe(kind);
      expect(emotionColorOf(kind)).toEqual(scoreToHeatColor(emotionMetaOf(kind).baseScore));
      expect(el.style.getPropertyValue('--tone')).toBe(emotionColorOf(kind).color);
    }
    expect(emotionColorOf('unknown')).toEqual(emotionColorOf('plain'));
    expect(emotionColorOf(null)).toEqual(emotionColorOf('plain'));
  });

  it('POP・会場の帯も、集約先の気持ちと同じ代表色になる', () => {
    const kinds = { harsh: 'harsh', ask: 'ask', daily: 'plain', fun: 'fun', wow: 'wow', cheer: 'cheer' };
    for (const [band, kind] of Object.entries(kinds)) expect(ATMOSPHERE_BANDS[band].color).toBe(emotionColorOf(kind).color);
    for (const theme of ['light', 'dark']) {
      const root = rootOf(atmosphereCompactInnerHtml(comments, { theme }));
      for (const seg of root.querySelectorAll('.nlsb-atm__seg')) {
        expect(Object.values(ATMOSPHERE_BANDS).some(b => seg.getAttribute('style')?.includes(b.color))).toBe(true);
      }
    }
  });

  for (const platform of platforms) for (const contentKind of ['live', 'video', 'live_replay']) {
    it(`${platform}/${contentKind}: 線・凡例・内訳・時系列・8種類の気持ちが同じ色`, () => {
      const r = aggregateMarketingReport(comments, 'lv1', { contentKind });
      const root = rootOf(buildMarketingDashboardHtml(r, { platform, contentKind, commentsForAnalytics: comments, videoReport: { platformId: platform, contentKind, facts: {} } }));
      const curve = root.querySelector('#mkt-sentiment');
      expect(curve).not.toBeNull();
      const legends = [...curve.querySelectorAll('.mkt-leg__dot')];
      for (const [index, [key, kind]] of Object.entries(SENTIMENT_EMOTION_KIND).entries()) {
        const line = curve.querySelector(`[data-sentiment="${key}"]`);
        expect(line?.getAttribute('stroke')).toBe(emotionColorOf(kind).color);
        expect(legends[index].getAttribute('style')).toContain(emotionColorOf(kind).color);
      }
      const atmosphere = root.querySelector('#mkt-atmosphere-balance');
      expect(atmosphere?.querySelectorAll('.mkt-atm-eb__fill').length).toBe(13);
      const emotionBars = [...atmosphere.querySelectorAll('[data-emotion-bars] .mkt-atm-eb__fill')];
      expect(emotionBars).toHaveLength(6);
      for (const [i, { hex }] of TEMPERATURE_TABLE.entries()) expect(emotionBars[i].getAttribute('style')).toContain(hex);
      const keywordBars = [...atmosphere.querySelectorAll('[data-keyword-bars] .mkt-atm-eb__fill')];
      for (const [i, kind] of ['cheer', 'moved', 'wow', 'fun', 'sad', 'ask', 'harsh'].entries()) expect(keywordBars[i].getAttribute('style')).toContain(emotionColorOf(kind).color);
      for (const segment of atmosphere.querySelectorAll('.nlsb-atm__seg')) expect(Object.values(ATMOSPHERE_BANDS).some(b => segment.getAttribute('style')?.includes(b.color))).toBe(true);
      const chapter = root.querySelector('#mkt-video-page');
      if (contentKind === 'live') expect(chapter).toBeNull();
      else {
        expect(chapter).not.toBeNull();
        for (const kind of EMOTION_KINDS) expect(chapter.innerHTML).toContain(`background:${emotionColorOf(kind).color}`);
      }
    });
  }
});
