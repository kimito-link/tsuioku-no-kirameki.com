import { describe, expect, it } from 'vitest';
import { resolveEntryFnSource } from '../../tests/helpers/wiringTestSource.js';

/**
 * 「+N件」札の配線ガード(2026-12-07)。札は記録の行の時刻から数える(laneHeatTracker.js が正本)。
 *   旧版は累計件数の増分で数え、過去ログの読み足し・部分的な記録から戻るたびに全員に +N件 が付いた。
 *   増分で数える道(_laneHeat.observe / peek や commentCount との比較)を popup に戻さない。
 */
const body = resolveEntryFnSource('withLaneTileStats').replace(/\r\n/g, '\n');

describe('withLaneTileStats の札は行の時刻から数える', () => {
  it('★laneHeatFromRows に記録の行を渡す', () => {
    expect(body).toMatch(/laneHeatFromRows\(STORY_SOURCE_STATE\.storageRowsForCurrentLive,/);
  });

  it('★累計件数の増分で数える道を戻さない', () => {
    expect(body).not.toMatch(/_laneHeat\.(observe|peek)\(/);
    expect(body).not.toMatch(/commentCount:\s*Number/);
  });

  it('★判定が 0 件で素通りしない(本文が空でない)', () => {
    expect(body.length).toBeGreaterThan(200);
  });
});
