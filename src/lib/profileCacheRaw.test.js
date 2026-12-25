import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROFILE_CACHE_KEYS, profileRawAfterChanges, profileRawFromBag } from './profileCacheRaw.js';

const [ALL, NEW] = PROFILE_CACHE_KEYS;

describe('名前・顔の控えの2つの鍵を1つにする', () => {
  it('最近足した人を上に重ねる。置き場の頭が違う物は混ぜない・形が違う物は空として扱う', () => {
    const bag = { [ALL]: { 1: 'a', 2: 'b' }, [NEW]: { 2: 'B', 3: 'c' }, [`ytm:${ALL}`]: { 9: 'z' } };
    expect(profileRawFromBag(bag)).toEqual({ 1: 'a', 2: 'B', 3: 'c' });
    expect(profileRawFromBag(bag, 'ytm:')).toEqual({ 9: 'z' });
    expect(profileRawFromBag({ [ALL]: [1], [NEW]: 'x' })).toEqual({});
    expect(profileRawFromBag(null)).toEqual({});
  });

  it('小さい鍵だけの知らせは足し、大きい控えの知らせは置き換え、関係ない知らせは null', () => {
    const raw = { 1: 'a' };
    expect(profileRawAfterChanges(raw, { [NEW]: { newValue: { 2: 'b' } } })).toEqual({ 1: 'a', 2: 'b' });
    expect(profileRawAfterChanges(raw, { [ALL]: { newValue: { 5: 'e' } }, [NEW]: { newValue: {} } })).toEqual({ 5: 'e' });
    expect(profileRawAfterChanges(raw, { other: { newValue: 1 } })).toBeNull();
  });

  it('控えを読む画面は、大きい鍵だけを storage から読まない(最近覚えた人の名前と顔が抜ける)', () => {
    for (const name of ['content', 'comeview', 'marketing-export', 'popup']) {
      const src = readFileSync(`src/extension/${name}-entry.js`, 'utf8');
      expect(src, name).not.toMatch(/storage\.local\.get\(\s*\[?\s*KEY_USER_COMMENT_PROFILE_CACHE/);
    }
    expect(readFileSync('src/extension/venueBar.js', 'utf8')).toContain('get([...PROFILE_CACHE_KEYS])');
  });
});
