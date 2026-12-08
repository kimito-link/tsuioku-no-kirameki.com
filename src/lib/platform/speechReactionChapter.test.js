import { describe, expect, it } from 'vitest';
import { sectionSpeechReactionHtml, sectionSupportArrivalHtml } from './marketingPlatformChapters.js';
import { appendSpeechSegments } from './speechTranscript.js';

const T0 = Date.UTC(2026, 11, 8, 12, 0, 0);

const speechLog = appendSpeechSegments(null, [
  { at: T0 + 30_000, text: '新しい衣装の話をします' },
  { at: T0 + 200_000, text: 'スパチャありがとう' },
], { sessionFrom: T0, now: T0 + 290_000 });

const comments = [
  { capturedAt: T0 + 40_000, text: 'かわいい', ytKind: 'text' },
  { capturedAt: T0 + 50_000, ytKind: 'superchat', ytAmount: 500, ytCurrency: 'JPY', nickname: '応援さん' },
];

describe('話したことと反応', () => {
  it('5分ごとに発言・コメント数・応援数・無言を出す', () => {
    const html = sectionSpeechReactionHtml({ platformId: 'youtube', speechLog, comments });
    expect(html).toContain('<h2>話したことと反応</h2>');
    expect(html).toContain('発言 2件 · コメント 1件 · 応援 1件');
    expect(html).toContain('「新しい衣装の話をします」');
    expect(html).toContain('30秒以上の無言');
  });

  it('文字にしていない配信・共有用では章を出さない', () => {
    expect(sectionSpeechReactionHtml({ platformId: 'youtube', speechLog: null, comments })).toBe('');
    expect(sectionSpeechReactionHtml({ platformId: 'youtube', speechLog, comments, maskShare: true })).toBe('');
  });

  it('応援が届いた瞬間に直前の発言を添える(文字にしていた時間だけ)', () => {
    const html = sectionSupportArrivalHtml({ platformId: 'youtube', comments, speechLog });
    expect(html).toContain('直前の発言「新しい衣装の話をします」');
    const without = sectionSupportArrivalHtml({ platformId: 'youtube', comments });
    expect(without).not.toContain('直前の発言');
    const masked = sectionSupportArrivalHtml({ platformId: 'youtube', comments, speechLog, maskShare: true });
    expect(masked).not.toContain('新しい衣装');
  });
});
