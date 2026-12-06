// 2026-12-05 PC 実配信: 終わった配信・前の番組の会場の帯がニコ生の形(広告pt・本家コメ)に落ちていた。
import { describe, it, expect, afterEach } from 'vitest';
import { venuePlatformOfLiveId } from './venuePagePlatform.js';

describe('会場の配信番号からサービスを引く', () => {
  afterEach(() => { delete /** @type {any} */ (globalThis).__nlPlatformOfLv; });
  it('口が無ければ空(ニコ生版)', () => {
    expect(venuePlatformOfLiveId('lv123')).toBe('');
  });
  it('YouTube 系の入口が答えたサービスを返す', () => {
    /** @type {any} */ (globalThis).__nlPlatformOfLv = (lv) => (lv === 'lv904507145951' ? 'abema' : '');
    expect(venuePlatformOfLiveId('lv904507145951')).toBe('abema');
    expect(venuePlatformOfLiveId('lv1')).toBe('');
  });
  it('口が投げても空', () => {
    /** @type {any} */ (globalThis).__nlPlatformOfLv = () => { throw new Error('x'); };
    expect(venuePlatformOfLiveId('lv1')).toBe('');
  });
});
