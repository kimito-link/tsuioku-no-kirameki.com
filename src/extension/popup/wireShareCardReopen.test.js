import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('シェアのカード: 読み込みを待つ間に配信が替わって読み直しても止まらない', () => {
  const src = readFileSync(new URL('./wireShareCard.js', import.meta.url), 'utf8');

  it('窓を開くのは、まだ開いていないときだけ(開いている窓に showModal すると例外になる)', () => {
    const calls = src.match(/dialog\.showModal\(\)/g) || [];
    expect(calls.length).toBe(1);
    expect(src).toMatch(/if \(!dialog\.open\) dialog\.showModal\(\);/);
  });

  it('読み直す経路は残っている', () => {
    expect(src).toMatch(/return open\((true)?\);/);
  });
});
