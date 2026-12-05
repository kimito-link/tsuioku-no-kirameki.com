// 2026-12-05 PC 実配信: SHOWROOM・ミクチャで「場の空気」の話題にギフトの名前だけの行(「音符(アニメ) ×10」「ギフト」)が出ていた。
import { describe, it, expect } from 'vitest';
import { recentAtmosphereRows } from './atmosphereBalance.js';

const gift = (name, text, uid) => ({ text, userId: uid, nickname: 'a', ytKind: 'superchat', ytPlatform: 'showroom', ytGiftName: name });

describe('場の空気の本文にギフトの名前だけの行を入れない', () => {
  it('ギフトの名前だけの行は本文を空にする(人の広がりには残す)', () => {
    const rows = recentAtmosphereRows([
      { text: 'こんばんは', userId: '1', nickname: 'x' },
      gift('音符(アニメ)', '音符(アニメ) ×10', '2'),
      gift('ギフト', 'ギフト', '3'),
    ]);
    expect(rows.map((r) => r.text)).toEqual(['こんばんは', '', '']);
    expect(rows.map((r) => r.userId)).toEqual(['1', '2', '3']);
  });
  it('言葉が添えてある有料の行(スパチャの本文など)は残す', () => {
    const rows = recentAtmosphereRows([gift('ギフト', 'ギフト いつもありがとう', '4')]);
    expect(rows[0].text).toBe('ギフト いつもありがとう');
  });
});
