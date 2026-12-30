import { describe, expect, it } from 'vitest';
import { VENUE_SPEECH_GIFTS_CSS as css } from './venueSpeechGiftsCss.js';

describe("人物の発言パネル", () => {
  it('背景を透かさず、窓の高さに合わせて広げ、多い発言はスクロールする', () => {
    const body = (css.split('  .nlsb-speech-panel {')[1] || '').split('}')[0];
    expect(body).toContain('background: #12161e;');
    expect(body).toContain('calc(92vh - 200px)');
    expect(body).toContain('box-sizing: border-box;');
    expect(body).toContain('overflow-y: auto;');
  });
});
