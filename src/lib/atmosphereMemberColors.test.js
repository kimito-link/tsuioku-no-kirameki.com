/** @vitest-environment happy-dom */
// 空気の帯は5つに束ねたまま、帯の中は「中身の気持ちの色」で塗る（吹き出しと同じ色）。
import { describe, expect, it } from 'vitest';
import { classifyCommentEmotion, emotionColorOf } from './commentEmotionHeatmap.js';
import {
  atmosphereSnapshotOf,
  computeAtmosphereBalance,
  computeAtmosphereTimeline,
} from './atmosphereBalance.js';
import { atmosphereCompactInnerHtml, sectionAtmosphereBalanceHtml } from './atmosphereBalanceRender.js';

const texts = { cheer: 'ありがとう', moved: '感動', wow: 'えっ', fun: '楽しい', plain: 'ふむ', sad: '悲しい', ask: 'なんで？', harsh: '最悪' };
const comments = Array.from({ length: 24 }, (_, i) => ({
  text: Object.values(texts)[i % 8],
  userId: `u${i % 4}`,
  name: `人${i % 4}`,
  vposMs: i * 60_000,
}));
const rootOf = (html) => { const el = document.createElement('div'); el.innerHTML = html; return el; };
const segColors = (root) => [...root.querySelectorAll('.nlsb-atm__seg')].map((s) => s.getAttribute('style') || '');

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

  for (const theme of ['light', 'dark']) {
    it(`POP・会場（${theme}）の帯: 驚きは橙・感動・少し気になるも吹き出しと同じ色`, () => {
      const styles = segColors(rootOf(atmosphereCompactInnerHtml(comments, { theme })));
      for (const kind of Object.keys(texts)) {
        expect(styles.some((s) => s.includes(`background:${emotionColorOf(kind).color}`))).toBe(true);
      }
    });
  }

  it('細い帯（slim）でも同じ', () => {
    const styles = segColors(rootOf(atmosphereCompactInnerHtml(comments, { slim: true })));
    expect(styles.some((s) => s.includes(`background:${emotionColorOf('wow').color}`))).toBe(true);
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

  it('計算済みの帯（鏡）を通しても中身の色が残る', () => {
    const snap = atmosphereSnapshotOf(computeAtmosphereBalance(comments), { liveId: 'lv1' });
    const styles = segColors(rootOf(atmosphereCompactInnerHtml({ atmosphere: snap })));
    expect(styles.some((s) => s.includes(`background:${emotionColorOf('wow').color}`))).toBe(true);
  });

  it('中身の割合だけ入れ替わっても描き直しの署名が変わる', () => {
    const a = computeAtmosphereBalance([{ text: 'えっ' }, { text: 'えっ' }, { text: '楽しい' }]);
    const b = computeAtmosphereBalance([{ text: 'えっ' }, { text: '楽しい' }, { text: '楽しい' }]);
    expect(a.sig).not.toBe(b.sig);
  });
});
