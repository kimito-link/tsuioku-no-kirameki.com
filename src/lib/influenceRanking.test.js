import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { rankByInfluence } from './influenceRanking.js';

describe('影響力の順位: 同じ人数の人', () => {
  const people = [
    { uid: 'tw:841662438', followerCount: 253, commentCount: 1 },
    { uid: 'tw:823319478', followerCount: 253, commentCount: 1 },
    { uid: 'tw:1', followerCount: 900, commentCount: 1 },
    { uid: 'tw:9', followerCount: 253, commentCount: 4 }
  ];

  it('渡した順が違っても、同じ並びになる(会場と横の欄で8人目が違った・Twitch)', () => {
    const ids = (/** @type {typeof people} */ list) => rankByInfluence(list, null).map((p) => p.uid);
    expect(ids(people)).toEqual(['tw:1', 'tw:9', 'tw:823319478', 'tw:841662438']);
    expect(ids([...people].reverse())).toEqual(ids(people));
    expect(rankByInfluence(people, null).map((p) => p.rank)).toEqual([1, 2, 2, 2]);
  });

  it('会場も横の欄も ID を渡す', () => {
    const read = (/** @type {string} */ f) => readFileSync(new URL(f, import.meta.url), 'utf8');
    expect(read('../extension/popup-entry.js')).toContain('uidOf: (r) => r.userKey');
    expect(read('../extension/venueInfluenceMark.js')).toContain('uidOf: (p) => p.userId');
  });
});
