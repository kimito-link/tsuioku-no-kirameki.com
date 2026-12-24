import { describe, expect, it } from 'vitest';
import { readBoard, readProfile } from './kouhakuRead.js';
import { boardOgCard, profileOgCard } from '../lib/kouhaku/ogHtml.js';

describe('終わったイベントの順位', () => {
  it('取得期間の中では ended が false、過ぎたら true', async () => {
    expect((await readBoard(null, null, new Date('2026-11-21T00:00:00Z'))).ended).toBe(false);
    expect((await readBoard(null, null, new Date('2026-12-24T00:00:00Z'))).ended).toBe(true);
    expect((await readProfile(null, '144158487', null, new Date('2026-12-24T00:00:00Z'))).ended).toBe(true);
  });

  it('共有カードの説明は、終わったら「1日1回更新」と書かない', () => {
    const entry = { userId: '1', displayName: 'A', teamLabel: '紅組', rank: 1, scoreLabel: '1 pt', gapLabel: '首位', deltaLabel: '±0' };
    for (const card of [boardOgCard, (b) => profileOgCard({ ...b, entry })]) {
      expect(card({ ended: true }).description).not.toContain('1日1回');
      expect(card({ ended: true }).description).toContain('イベントは終了しました');
      expect(card({}).description).toContain('公式は1日1回更新です');
    }
  });
});
