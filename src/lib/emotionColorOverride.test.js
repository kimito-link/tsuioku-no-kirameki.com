import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { classifyCommentEmotion } from './commentEmotionHeatmap.js';
import {
  EMOTION_COLOR_OVERRIDE_CAP,
  activeEmotionKindOverride,
  forgetEmotionColor,
  normalizeEmotionColorOverrides,
  rememberEmotionColor,
  setActiveEmotionColorOverrides,
} from './emotionColorOverride.js';

afterEach(() => setActiveEmotionColorOverrides([]));

describe('直した言葉の色', () => {
  it('その文字列だけが変わり、隣の言葉と表記違いは辞書のまま', () => {
    expect(classifyCommentEmotion('きっしょ').kind).toBe('harsh');
    setActiveEmotionColorOverrides(rememberEmotionColor([], 'きっしょ', 'plain', 1));
    expect(classifyCommentEmotion('きっしょ').kind).toBe('plain');
    expect(classifyCommentEmotion('きっしょ').score).toBe(0);
    expect(classifyCommentEmotion('きしょい').kind).toBe('harsh');
    expect(classifyCommentEmotion('キッショ').kind).toBe('harsh');
    setActiveEmotionColorOverrides([]);
    expect(classifyCommentEmotion('きっしょ').kind).toBe('harsh');
  });

  it('赤と青は端の色になる', () => {
    setActiveEmotionColorOverrides(rememberEmotionColor([], 'きもち', 'harsh', 1));
    expect(classifyCommentEmotion('きもち').kind).toBe('harsh');
    expect(classifyCommentEmotion('きもち').score).toBe(-0.88);
    setActiveEmotionColorOverrides(rememberEmotionColor([], 'きもち', 'cheer', 2));
    expect(classifyCommentEmotion('きもち').kind).toBe('cheer');
    expect(classifyCommentEmotion('きもち').score).toBe(0.82);
  });

  it('上限を超えたら古い順に消える', () => {
    let list = [];
    for (let i = 0; i < EMOTION_COLOR_OVERRIDE_CAP + 1; i += 1) {
      list = rememberEmotionColor(list, `言葉${i}`, 'plain', i + 1);
    }
    expect(list).toHaveLength(EMOTION_COLOR_OVERRIDE_CAP);
    expect(list.some((row) => row.text === '言葉0')).toBe(false);
    expect(list.at(-1)?.text).toBe(`言葉${EMOTION_COLOR_OVERRIDE_CAP}`);
  });

  it('同じ言葉を直すと1件のまま新しい側へ移る', () => {
    let list = rememberEmotionColor([], 'きっしょ', 'plain', 1);
    list = rememberEmotionColor(list, '別の言葉', 'cheer', 2);
    list = rememberEmotionColor(list, 'きっしょ', 'harsh', 3);
    expect(list.filter((row) => row.text === 'きっしょ')).toHaveLength(1);
    expect(list.at(-1)).toMatchObject({ text: 'きっしょ', kind: 'harsh' });
  });

  it('色以外の種類・長すぎる言葉・壊れた保存は覚えない', () => {
    expect(rememberEmotionColor([], 'きっしょ', 'sad', 1)).toEqual([]);
    expect(rememberEmotionColor([], 'あ'.repeat(81), 'plain', 1)).toEqual([]);
    expect(normalizeEmotionColorOverrides({ text: 'きっしょ' })).toEqual([]);
    expect(activeEmotionKindOverride('きっしょ')).toBe('');
  });

  it('戻すとその言葉だけ消える', () => {
    const list = forgetEmotionColor(
      [
        { text: 'きっしょ', kind: 'plain', at: 1 },
        { text: '別の言葉', kind: 'cheer', at: 2 },
      ],
      'きっしょ',
    );
    expect(list.map((row) => row.text)).toEqual(['別の言葉']);
  });

  it('横の欄と会場とマーケが、このPCの保存を読む', () => {
    const root = new URL('../../', import.meta.url);
    const read = (rel) => readFileSync(new URL(rel, root), 'utf8');
    // yt-sidepanel.html は popup.html から生成する。PR では本体だけを直す。
    const html = read('extension/popup.html');
    expect(html).toContain('>赤にする<');
    expect(html).toContain('>灰にする<');
    expect(html).toContain('>青にする<');
    expect(html).toContain('>判定に戻す<');
    expect(html).toContain('この言葉の色（このPCだけ。外には送りません）');
    expect(read('src/extension/popup-entry.js')).toContain('wireEmotionColorControls');
    expect(read('src/extension/venueBar.js')).toContain('bindEmotionColorOverrideStorage');
    expect(read('src/extension/marketing-export-entry.js')).toContain('loadEmotionColorOverridesOnce');
    expect(read('src/extension/emotionColorOverrideLoad.js')).not.toContain('onChanged');
    expect(read('src/lib/emotionColorOverride.js')).not.toContain('chrome.storage');
    expect(read('src/extension/emotionColorOverrideBind.js')).toContain('chrome.storage.local');
    expect(read('src/extension/emotionColorOverrideBind.js')).not.toContain('fetch(');
  });
});
