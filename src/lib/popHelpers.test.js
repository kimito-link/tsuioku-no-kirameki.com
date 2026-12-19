import { describe, expect, it } from 'vitest';
import { nextPopScaleId, popScaleStep, pickVenueTargetTabIds, KEY_POP_USER_SCALE } from './popHelpers.js';
import { VENUE_SCALE_STEPS } from './venueScale.js';

describe('横の欄の補助ボタンの純関数', () => {
  it('大きさは 小→普通→大 を順に回り、大の次は小', () => {
    expect(popScaleStep('m').label).toBe('普通');
    expect(nextPopScaleId('s')).toBe('m');
    expect(nextPopScaleId('m')).toBe('l');
    expect(nextPopScaleId('l')).toBe('s');
    expect(nextPopScaleId('unknown')).toBe('s');
  });
  it('昔の控えの特大は大として読む', () => {
    expect(popScaleStep('xl').id).toBe('l');
    expect(VENUE_SCALE_STEPS.length).toBeGreaterThan(3);
  });

  it('大きさのキーは素のキー1つ', () => {
    expect(KEY_POP_USER_SCALE).toBe('nls_pop_user_scale_v1');
  });

  it('会場を頼む相手は、拡張の画面を外して active を先にする', () => {
    const ids = pickVenueTargetTabIds([
      { id: 1, url: 'chrome-extension://x/sidepanel.html', active: true, lastAccessed: 99 },
      { id: 2, url: 'https://www.youtube.com/watch?v=a', active: false, lastAccessed: 50 },
      { id: 3, url: 'https://live.nicovideo.jp/watch/lv1', active: true, lastAccessed: 10 },
      { id: 4, url: 'https://twitcasting.tv/x', active: false, lastAccessed: 80 }
    ]);
    expect(ids).toEqual([3, 4, 2]);
    expect(pickVenueTargetTabIds(null)).toEqual([]);
  });
});
