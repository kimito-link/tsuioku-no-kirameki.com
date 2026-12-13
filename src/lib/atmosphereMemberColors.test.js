/** @vitest-environment happy-dom */
// 空気の帯は5つに束ねたまま、帯の中は「中身の気持ちの色」で塗る（吹き出しと同じ色）。
import { describe, expect, it } from 'vitest';
import { classifyCommentEmotion, emotionColorOf, MOOD_THERMO_CSS } from './commentEmotionHeatmap.js';
import {
  atmosphereSnapshotOf,
  computeAtmosphereBalance,
  computeAtmosphereTimeline,
} from './atmosphereBalance.js';
import { atmosphereCompactInnerHtml, MOOD_THERMO_FACES, moodNeedlePct, sectionAtmosphereBalanceHtml } from './atmosphereBalanceRender.js';

const texts = { cheer: 'ありがとう', moved: '感動', wow: 'えっ', fun: '楽しい', plain: 'ふむ', sad: '悲しい', ask: 'なんで？', harsh: '最悪' };
const comments = Array.from({ length: 24 }, (_, i) => ({
  text: Object.values(texts)[i % 8],
  userId: `u${i % 4}`,
  name: `人${i % 4}`,
  vposMs: i * 60_000,
}));
const rootOf = (html) => { const el = document.createElement('div'); el.innerHTML = html; return el; };

describe('空気の帯の中身の色（吹き出しと同じ気持ちは同じ色）', () => {
  it('前提: 見本の文は8種類それぞれに判定される', () => {
    for (const [kind, text] of Object.entries(texts)) expect(classifyCommentEmotion(text).kind).toBe(kind);
  });

  it('帯の件数・割合・ラベルは5帯のまま、帯の中に気持ちごとの内訳を持つ', () => {
    const bal = computeAtmosphereBalance(comments);
    const byId = Object.fromEntries(bal.bands.map((b) => [b.id, b]));
    expect(bal.bands.map((b) => b.id)).toEqual(['cheer', 'fun', 'daily', 'ask', 'harsh']);
    expect(byId.fun.label).toBe('笑い・盛り上がり');
    expect(byId.fun.count).toBe(6);
    expect(byId.fun.members.map((m) => [m.kind, m.count, m.color])).toEqual([
      ['wow', 3, emotionColorOf('wow').color],
      ['fun', 3, emotionColorOf('fun').color],
    ]);
    expect(byId.cheer.members.map((m) => m.kind)).toEqual(['cheer', 'moved']);
    expect(byId.daily.members.map((m) => m.kind)).toEqual(['plain', 'sad']);
  });

  // 2026-12-08: POP・会場は虹の帯をやめ、温度計1本(左=青=ネガティブ・右=赤=ポジティブ)+針にした。内訳の色はレポートの帯に残す。
  const needleLeft = (root) => Math.round(Number(/--nl-needle:([\d.]+)/.exec(root.querySelector('.nlsb-atm__needle')?.getAttribute('style') || '')?.[1]) * 1000) / 10;
  for (const theme of ['light', 'dark']) {
    it(`POP・会場（${theme}）: 温度計1本と針。針は場の温度の位置`, () => {
      const root = rootOf(atmosphereCompactInnerHtml(comments, { theme }));
      expect(root.querySelectorAll('.nlsb-atm__seg')).toHaveLength(0);
      expect(root.querySelector('.nlsb-atm__track').getAttribute('style')).toContain(MOOD_THERMO_CSS);
      expect(needleLeft(root)).toBe(moodNeedlePct(computeAtmosphereBalance(comments).temp));
      expect(root.querySelector('.nlsb-atm__ends')).toBeNull();
      expect(root.querySelector('.nlsb-atm__face.is-neg').getAttribute('style')).toContain(MOOD_THERMO_FACES.neg);
      expect(root.querySelector('.nlsb-atm__face.is-mid').getAttribute('style')).toContain(MOOD_THERMO_FACES.mid);
      expect(root.querySelector('.nlsb-atm__face.is-pos').getAttribute('style')).toContain(MOOD_THERMO_FACES.pos);
      // 言葉は温度計の外(中に置くと針を隠した・2026-12-13)
      expect(root.querySelector('.nlsb-atm__head .nlsb-atm__temp')).not.toBeNull();
      expect(root.querySelector('.nlsb-atm__thermo .nlsb-atm__temp')).toBeNull();
    });
  }

  it('今の言葉は見出しにあり、今の位置の印は針1本だけ', () => {
    const cases = [
      Array.from({ length: 8 }, (_, i) => ({ text: '最悪', userId: `n${i}` })),
      Array.from({ length: 8 }, (_, i) => ({ text: i % 2 ? 'ありがとう' : '最悪', userId: `m${i}` })),
      Array.from({ length: 8 }, (_, i) => ({ text: 'ありがとう好き最高', userId: `p${i}` })),
    ];
    const tones = cases.map((rows) => {
      const bal = computeAtmosphereBalance(rows);
      const root = rootOf(atmosphereCompactInnerHtml(rows, { theme: 'light' }));
      const tone = bal.temp >= 0.15 ? 'pos' : bal.temp <= -0.15 ? 'neg' : 'mid';
      const temp = root.querySelector('.nlsb-atm__head .nlsb-atm__temp');
      expect(temp.textContent).toBe(bal.tempLabel);
      expect(temp.classList.contains(`is-${tone}`)).toBe(true);
      expect(root.querySelector('.nlsb-atm__face.is-here')).toBeNull();
      expect(root.querySelectorAll('.nlsb-atm__needle')).toHaveLength(1);
      return tone;
    });
    expect(tones).toEqual(['neg', 'mid', 'pos']);
  });

  it('保存したレポートの顔は、渡した画像を使う', () => {
    const map = { [MOOD_THERMO_FACES.mid]: 'data:image/png;base64,QQ==' };
    const root = rootOf(sectionAtmosphereBalanceHtml(comments, { imageDataUrlMap: map }));
    expect(root.querySelector('.nlsb-atm__face.is-mid').getAttribute('style')).toContain('data:image/png;base64,QQ==');
    expect(root.querySelectorAll('.nlsb-atm__face')).toHaveLength(3);
    expect(root.querySelector('.mkt-atm-bar')).not.toBeNull();
  });

  it('細い帯（slim）でも同じ温度計', () => {
    const root = rootOf(atmosphereCompactInnerHtml(comments, { slim: true }));
    expect(needleLeft(root)).toBe(moodNeedlePct(computeAtmosphereBalance(comments).temp));
    expect(root.querySelectorAll('.nlsb-atm__face')).toHaveLength(3);
    expect(root.querySelector('.nlsb-atm__temp')).not.toBeNull();
    expect(root.querySelector('.nlsb-atm__thermo .nlsb-atm__temp')).toBeNull();
  });

  it('マーケレポート: 帯・凡例・気持ちの件数・時間帯の帯に中身の色が出る', () => {
    const root = rootOf(sectionAtmosphereBalanceHtml(comments));
    const bar = root.querySelector('.mkt-atm-bar');
    for (const kind of Object.keys(texts)) {
      expect(bar.innerHTML).toContain(`background:${emotionColorOf(kind).color}`);
    }
    const legend = root.querySelector('.mkt-atm-legend');
    expect(legend.textContent).toContain('驚き');
    expect(legend.innerHTML).toContain(emotionColorOf('wow').color);
    expect(legend.innerHTML).toContain(emotionColorOf('sad').color);
    const funFill = root.querySelectorAll('[data-emotion-bars] .mkt-atm-eb__fill')[1];
    expect(funFill.getAttribute('style')).toContain(emotionColorOf('wow').color);
    const tl = root.querySelector('[data-atmosphere-timeline]');
    expect(tl).not.toBeNull();
    expect(tl.innerHTML).toContain(`background:${emotionColorOf('wow').color}`);
  });

  it('時間帯の帯も内訳を持つ', () => {
    const tl = computeAtmosphereTimeline(comments);
    const kinds = tl.buckets.flatMap((b) => b.bands.flatMap((x) => x.members.map((m) => m.kind)));
    expect(kinds).toContain('wow');
  });

  it('計算済みの帯（鏡）を通しても同じ温度', () => {
    const bal = computeAtmosphereBalance(comments);
    const snap = atmosphereSnapshotOf(bal, { liveId: 'lv1' });
    expect(computeAtmosphereBalance({ atmosphere: snap }).temp).toBe(bal.temp);
    expect(needleLeft(rootOf(atmosphereCompactInnerHtml({ atmosphere: snap })))).toBe(moodNeedlePct(bal.temp));
  });

  it('中身の割合だけ入れ替わっても描き直しの署名が変わる', () => {
    const a = computeAtmosphereBalance([{ text: 'えっ' }, { text: 'えっ' }, { text: '楽しい' }]);
    const b = computeAtmosphereBalance([{ text: 'えっ' }, { text: '楽しい' }, { text: '楽しい' }]);
    expect(a.sig).not.toBe(b.sig);
  });
});


// 旧帯と感情曲線も、同じ温度表に従う（席順は変えない）。
describe('旧帯・凡例の温度順の共通化', () => {
  it('8種類の順は温度表から導き、未知の種類はふつう・入力は変更しない', async () => {
    const { EMOTION_KINDS, EMOTION_WARM_FIRST, emotionMetaOf, compareEmotionWarmFirst } = await import('./commentEmotionHeatmap.js');
    expect([...EMOTION_WARM_FIRST].sort()).toEqual([...EMOTION_KINDS].sort());
    expect(EMOTION_WARM_FIRST).toEqual(['cheer', 'moved', 'wow', 'fun', 'plain', 'ask', 'sad', 'harsh']);
    for (let i = 1; i < EMOTION_WARM_FIRST.length; i++) {
      expect(emotionMetaOf(EMOTION_WARM_FIRST[i - 1]).baseScore).toBeGreaterThanOrEqual(emotionMetaOf(EMOTION_WARM_FIRST[i]).baseScore);
    }
    expect(compareEmotionWarmFirst('unknown', 'plain')).toBe(0);
    expect(compareEmotionWarmFirst({ kind: 'fun', score: 0.52 }, { kind: 'fun', score: 0.34 })).toBeLessThan(0);
  });

  for (const platform of ['youtube', 'niconico', 'twitch', 'kick', 'twitcasting', 'tiktok']) {
    it(`${platform}: 旧会場・POP・横の欄は帯だけを温度順にし、重複・席数・吹き出し色を維持`, async () => {
      const { buildVideoVenueGridModel } = await import('./videoVenueGrid.js');
      const { buildNicoVideoVenue, nicoVideoVenueInnerHtml } = await import('./niconico/nicoVideoVenueHtml.js');
      const { compareEmotionWarmFirst } = await import('./commentEmotionHeatmap.js');
      const shuffled = ['最悪', '楽しい', 'ありがとう', 'えっ', '悲しい', '感動', 'なんで？', 'ふむ', 'ありがとう', '楽しい 最高'];
      const board = { contentKind: 'video', platform, rows: shuffled.map((text, i) => ({
        id: String(100 + i), name: `テスト${i}`, pageOrder: i, comments: [{ text }],
      })) };
      const original = JSON.stringify(board);
      const model = buildVideoVenueGridModel(board);
      const seats = model.bands.flatMap((b) => b.seats);
      const expected = seats.map((s) => s.emotion).sort(compareEmotionWarmFirst).map((e) => e.color);
      expect(model.moodColors).toEqual(expected);
      expect(model.moodColors).toHaveLength(shuffled.length);
      expect(model.moodColors).not.toEqual(seats.map((s) => s.emotion.color));
      const venue = buildNicoVideoVenue(board);
      expect(venue.moodColors).toEqual(expected);
      expect(venue.sentiments.colors).toBe(venue.moodColors);
      expect(venue.seats.map((s) => s.key)).toEqual(seats.map((s) => s.key));
      for (const seat of seats) expect(seat.emotion).toEqual(classifyCommentEmotion(seat.text));
      const dom = rootOf(nicoVideoVenueInnerHtml(venue, platform));
      expect([...dom.querySelectorAll('.nlsb-nvv__bubble')].map((e) => e.getAttribute('style'))).toEqual(seats.map((s) => `--tone:${s.emotion.color}`));
      expect([...dom.querySelectorAll('.nlsb-nvv__strip > span')].map((e) => e.getAttribute('style'))).toEqual(expected.map((c) => `flex:1;min-width:0;background:${c}`));
      const limited = buildNicoVideoVenue(board, { maxShown: 3 });
      expect(limited.moodColors).toHaveLength(3);
      expect(limited.hiddenCount).toBe(7);
      expect(buildVideoVenueGridModel({ ...board, rows: [] }).moodColors).toEqual([]);
      expect(buildNicoVideoVenue({ ...board, rows: [] })).toBeNull();
      expect(JSON.stringify(board)).toBe(original);
    });

    it(`${platform}: マーケ感情曲線の線と凡例は赤→橙→水色→青、色は温度表のまま`, async () => {
      const { aggregateMarketingReport } = await import('./marketingAggregate.js');
      const { buildMarketingDashboardHtml } = await import('./marketingChartsHtml.js');
      const rows = comments.map((c, i) => ({ ...c, id: `c${i}`, liveId: 'lv123', capturedAt: 1780000000000 + i * 60000, ytPlatform: platform }));
      const html = buildMarketingDashboardHtml(aggregateMarketingReport(rows, 'lv123'), { platform, commentsForAnalytics: rows });
      const curve = rootOf(html).querySelector('#mkt-sentiment');
      expect(curve).not.toBeNull();
      expect([...curve.querySelectorAll('[data-sentiment]')].map((e) => e.getAttribute('data-sentiment'))).toEqual(['positive', 'surprise', 'confusion', 'negative']);
      const styles = [...curve.querySelectorAll('.mkt-leg__dot')].map((e) => e.getAttribute('style'));
      expect(styles).toEqual(['cheer', 'wow', 'ask', 'harsh'].map((kind) => `background:${emotionColorOf(kind).color}`));
    });
  }
});
