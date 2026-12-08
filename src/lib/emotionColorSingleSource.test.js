// 気持ちの色の正本は emotionColorOf(種類)だけ。吹き出しの色と帯・凡例の色が、本文の強弱でずれないことを守る。
// 発端: 2026-12-05 ツイキャス実ページで「えっ すごい」(驚き)の吹き出しが #f87f46(感動の色)、帯の驚きは #fb923c だった。
import { describe, expect, it } from 'vitest';
import {
  applyEmotionTone,
  classifyCommentEmotion,
  EMOTION_KINDS,
  emotionColorOf,
} from './commentEmotionHeatmap.js';

const SAMPLES = [
  'えっ', 'えっ すごい', 'すごいすげー凄', 'びっくり！すごい！wow',
  'ありがとう', 'ありがとう大好き頑張って🔥🎉', '推し 神 👍🙏❤',
  '感動', '感動して泣いた嬉しい素敵', '楽しい', '楽しい面白い爆笑草😂',
  '悲しい', '残念で寂しい😢', 'なんで?', 'どうして分かりにくいのかな?',
  '最悪', '最悪 嫌い ひどい うざ😡', 'こんにちは', '', 'すごい?',
];

describe('気持ちの色は種類だけで決まる', () => {
  it.each(SAMPLES)('「%s」の吹き出しの色 = その種類の帯の色', (text) => {
    const em = classifyCommentEmotion(text);
    expect(em.color).toBe(emotionColorOf(em.kind).color);
    expect(em.light).toBe(emotionColorOf(em.kind).light);
  });

  it('強い驚きでも驚きの色のまま(感動の色にならない)', () => {
    const weak = classifyCommentEmotion('えっ');
    const strong = classifyCommentEmotion('えっ すごい');
    expect(weak.kind).toBe('wow');
    expect(strong.kind).toBe('wow');
    expect(strong.score).toBeGreaterThan(weak.score); // 強弱は並び順のために残す
    expect(strong.color).toBe(emotionColorOf('wow').color);
    expect(strong.color).not.toBe(emotionColorOf('moved').color);
  });

  it('疑問はふつうと同じ灰(マイナスに数えない・2026-12-08)。ほかの7種類はすべて別の色', () => {
    expect(emotionColorOf('ask').color).toBe(emotionColorOf('plain').color);
    const colors = EMOTION_KINDS.filter((k) => k !== 'ask').map((k) => emotionColorOf(k).color);
    expect(new Set(colors).size).toBe(EMOTION_KINDS.length - 1);
  });

  it('古い版の判定結果(score 由来の色)を渡されても、種類の色で塗り直す', () => {
    const props = new Map();
    const el = {
      style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
      dataset: {},
      classList: { toggle() {}, remove() {} },
    };
    const stale = { kind: 'wow', score: 0.64, color: '#f87f46', light: true, icon: '✦', label: '驚き' };
    const out = applyEmotionTone(el, 'えっ すごい', { emotion: stale });
    expect(props.get('--tone')).toBe(emotionColorOf('wow').color);
    expect(el.dataset.tone).toBe(emotionColorOf('wow').color);
    expect(out.kind).toBe('wow');
  });
});
