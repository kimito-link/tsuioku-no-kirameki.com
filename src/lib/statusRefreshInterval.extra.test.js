import { describe, expect, it } from 'vitest';
import { shouldRunPublisherTick } from './statusRefreshInterval.js';

describe('shouldRunPublisherTick: 欠損・厳密な真偽値・数値境界', () => {
  it.each([undefined, null, {}, { tickNo: NaN }, { tickNo: 'invalid' }])('欠損や非数値は初回として動く (%#)', input => {
    expect(shouldRunPublisherTick(/** @type {any} */ (input))).toBe(true);
  });
  it.each([
    [-0.1, false], [-1.1, true], [2.9, true], ['3', false], [Infinity, false],
    [Number.MAX_SAFE_INTEGER, false], [Number.MAX_SAFE_INTEGER - 1, true],
  ])('回数 %s は切り下げて偶奇を判断する', (tickNo, expected) => {
    expect(shouldRunPublisherTick(/** @type {any} */ ({ tickNo }))).toBe(expected);
  });
  it('viewerActiveはtrueだけが偶奇判定を上書きする', () => {
    expect(shouldRunPublisherTick(/** @type {any} */ ({ tickNo: 3, viewerActive: 1 }))).toBe(false);
    expect(shouldRunPublisherTick({ tickNo: 3, viewerActive: true })).toBe(true);
  });
});
