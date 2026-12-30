/** @vitest-environment happy-dom */
import { hiddenChaptersFor, reportPageKindOf } from './platform/marketingPlatformPlan.js';
import { describe, expect, it } from 'vitest';
import { applyEmotionTone, EMOTION_KINDS, emotionColorOf, emotionMetaOf, scoreToHeatColor, SENTIMENT_EMOTION_KIND, compareEmotionWarmFirst } from './commentEmotionHeatmap.js';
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

  it('POP・会場の帯は、帯の中を中身の気持ちと同じ色で塗る', () => {
    const kinds = { cheer: 'cheer', fun: 'fun', daily: 'plain', ask: 'ask', harsh: 'harsh' };
    for (const [band, kind] of Object.entries(kinds)) expect(ATMOSPHERE_BANDS[band].color).toBe(emotionColorOf(kind).color);
    for (const theme of ['light', 'dark']) {
      const root = rootOf(atmosphereCompactInnerHtml(comments, { theme }));
      for (const seg of root.querySelectorAll('.nlsb-atm__seg')) {
        expect(EMOTION_KINDS.some(k => seg.getAttribute('style')?.includes(`background:${emotionColorOf(k).color}`))).toBe(true);
      }
    }
  });

  for (const platform of platforms) for (const contentKind of ['live', 'video', 'live_replay']) {
    it(`${platform}/${contentKind}: 線・凡例・内訳・時系列・8種類の気持ちが同じ色`, () => {
      const r = aggregateMarketingReport(comments, 'lv1', { contentKind });
      const root = rootOf(buildMarketingDashboardHtml(r, { platform, contentKind, commentsForAnalytics: comments, videoReport: { platformId: platform, contentKind, facts: {} } }));
      // 投稿動画と投稿には時間の流れで読む章が無い(marketingPlatformPlan.js)
      const timed = !hiddenChaptersFor(reportPageKindOf(platform, contentKind)).has('mkt-sentiment');
      const curve = root.querySelector('#mkt-sentiment');
      expect(curve !== null).toBe(timed);
      if (timed) {
        const legends = [...curve.querySelectorAll('.mkt-leg__dot')];
        for (const [index, [key, kind]] of Object.entries(SENTIMENT_EMOTION_KIND).sort((a, b) => compareEmotionWarmFirst(a[1], b[1])).entries()) {
          const line = curve.querySelector(`[data-sentiment="${key}"]`);
          expect(line?.getAttribute('stroke')).toBe(emotionColorOf(kind).color);
          expect(legends[index].getAttribute('style')).toContain(emotionColorOf(kind).color);
        }
      }
      const atmosphere = root.querySelector('#mkt-atmosphere-balance');
      expect(atmosphere?.querySelectorAll('.mkt-atm-eb__fill').length).toBe(12);
      const keywordBars = [...atmosphere.querySelectorAll('[data-keyword-bars] .mkt-atm-eb__fill')];
      for (const [i, kind] of ['cheer', 'moved', 'wow', 'fun', 'sad', 'ask', 'harsh'].entries()) expect(keywordBars[i].getAttribute('style')).toContain(emotionColorOf(kind).color);
      for (const segment of atmosphere.querySelectorAll('.nlsb-atm__seg')) expect(EMOTION_KINDS.some(k => segment.getAttribute('style')?.includes(`background:${emotionColorOf(k).color}`))).toBe(true);
      const chapter = root.querySelector('#mkt-video-page');
      if (contentKind === 'live') expect(chapter).toBeNull();
      else {
        expect(chapter).not.toBeNull();
        for (const kind of EMOTION_KINDS) expect(chapter.innerHTML).toContain(`background:${emotionColorOf(kind).color}`);
      }
    });
  }
});
