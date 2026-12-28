import { describe, it, expect } from 'vitest';
import {
  flyTextLinesForSupportCelebration,
  flyTextLinesForGiftBahamut,
  flyTextCountForDuration,
  nicoFlyPhraseAt
} from './celebrationFlyText.js';
import { pickCommentMilestoneCelebration, pickAdPointsMilestoneCelebration } from './supportCelebration.js';
import { pickGiftBahamutCelebration } from './giftBahamutCelebration.js';

describe('celebrationFlyText', () => {
  it('duration に応じた行数', () => {
    expect(flyTextCountForDuration(6500)).toBe(28);
    expect(flyTextCountForDuration(2000)).toBe(8);
  });

  it('コメントマイルストーンにスクロールとバーストが混在', () => {
    const spec = pickCommentMilestoneCelebration(99, 100);
    const lines = flyTextLinesForSupportCelebration(spec);
    expect(lines.length).toBeGreaterThan(10);
    expect(lines.some((l) => l.motion === 'scroll')).toBe(true);
    expect(lines.some((l) => l.motion === 'burst')).toBe(true);
    expect(lines.some((l) => l.text.includes('100'))).toBe(true);
  });

  it('ニコニ広告5000ptは短い飛び文字に分割する', () => {
    const spec = pickAdPointsMilestoneCelebration(4800, 5100);
    const lines = flyTextLinesForSupportCelebration(spec);
    expect(lines.some((l) => l.text === '5,000pt')).toBe(true);
    expect(lines.some((l) => l.text === '達成！')).toBe(true);
    expect(lines.some((l) => l.text.includes('ニコニ広告 5,000pt 達成'))).toBe(false);
  });

  it('ギフトに送信者・pt・888が含まれる', () => {
    const spec = pickGiftBahamutCelebration(
      { sender: 'テスト', item: '星', point: 500 },
      'lv1|no:1'
    );
    const lines = flyTextLinesForGiftBahamut(spec);
    expect(lines.some((l) => l.text.includes('500'))).toBe(true);
    expect(lines.some((l) => l.text.includes('テスト'))).toBe(true);
    expect(lines.some((l) => l.text === '888888888')).toBe(true);
  });

  it('フレーズローテーション', () => {
    expect(nicoFlyPhraseAt(0)).toBeTruthy();
    expect(nicoFlyPhraseAt(99)).toBeTruthy();
  });

  it('ニコ生の配信ではない画面に「いいニコ生」を流さない', () => {
    const spec = pickCommentMilestoneCelebration(199, 200);
    const gift = pickGiftBahamutCelebration({ sender: 'テスト', item: '星', point: 500 }, 'lv1|no:1');
    const texts = (opts) => [...flyTextLinesForSupportCelebration({ ...spec, durationMs: 6500 }, opts), ...flyTextLinesForGiftBahamut({ ...gift, durationMs: 6500 }, opts)].map((l) => l.text);
    expect(texts({ nicoLive: true })).toContain('いいニコ生');
    expect(texts({ nicoLive: false }).filter((t) => t.includes('ニコ生'))).toEqual([]);
    expect(texts({ nicoLive: false })).toContain('いいね！');
  });
});
