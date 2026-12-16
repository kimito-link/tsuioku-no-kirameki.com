import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { liveElapsedMsFromLives } from './statusLiveElapsed.js';
import { buildHealthCells } from './healthCells.js';

/*
 * status の「配信の経過時間」は summarizeOneLive が返す elapsedSec(秒)から作る。
 *   以前は livesData[0].openTime / startedAt(どちらも summarizeOneLive に無い)を読んでいて、
 *   経過が常に 0 → ギフト/広告の「取得できていません(N分経過)」が一度も出なかった。
 */
describe('liveElapsedMsFromLives', () => {
  it('★elapsedSec(秒)をミリ秒にする', () => {
    expect(liveElapsedMsFromLives([{ lv: 'lv1', elapsedSec: 1200 }])).toBe(1_200_000);
  });
  it('配信が無い/経過が分からないときは 0(=詰まり判定しない)', () => {
    expect(liveElapsedMsFromLives([])).toBe(0);
    expect(liveElapsedMsFromLives(null)).toBe(0);
    expect(liveElapsedMsFromLives([{ lv: 'lv1', elapsedSec: null }])).toBe(0);
    expect(liveElapsedMsFromLives([{ lv: 'lv1', elapsedSec: -5 }])).toBe(0);
    expect(liveElapsedMsFromLives([{ lv: 'lv1', elapsedSec: Number.NaN }])).toBe(0);
  });
});

describe('status: 経過20分でギフトが取れていなければ警告が出る', () => {
  it('★elapsedSec=1200・ギフト履歴が取得中のまま → 「取得できていません(20分経過…)」', () => {
    const livesData = [{ lv: 'lv1', elapsedSec: 1200, recording: true }];
    const cells = buildHealthCells({
      livesData,
      fastDiag: {
        content: {
          giftDiagnostics: {
            '北極星レーン': {
              '1_貢献度ランキング': { state: 'ok', apiRows: 31 },
              '2_ギフト履歴': { state: 'iframe_unrendered', count: 0 }
            }
          }
        }
      },
      liveElapsedMs: liveElapsedMsFromLives(livesData)
    });
    const pipe = cells.find((c) => c.id === 'gift-ad-pipeline');
    expect(pipe?.level).toBe('warn');
    expect(JSON.stringify(cells)).toContain('20分経過');
  });
});

describe('status-entry の配線', () => {
  const src = readFileSync(new URL('../extension/status-entry.js', import.meta.url), 'utf8');
  it('★経過時間は liveElapsedMsFromLives(livesData) から作る', () => {
    expect(src).toContain('liveElapsedMsFromLives(livesData)');
  });
  it('★summarizeOneLive に無い openTime / startedAt を読まない', () => {
    expect(src).not.toMatch(/livesData\?\.\[0\]\?\.(openTime|startedAt)/);
  });
});
