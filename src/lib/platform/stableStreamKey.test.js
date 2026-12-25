import { describe, expect, it } from 'vitest';
import { stableStreamKey } from './stableStreamKey.js';
import { buildTwStreamKey } from '../twitch/twStreamKey.js';

const keyOf = (streamId, at) => () => buildTwStreamKey('someone', { streamId }, at);
const HOUR = 3_600_000;

describe('記録中の配信の鍵', () => {
  it('★途中で番号が読めない回があっても、同じ記録を続ける', () => {
    const current = { key: buildTwStreamKey('someone', { streamId: '123' }) };
    expect(stableStreamKey(current, {}, keyOf(undefined, 5 * HOUR))).toBe(current.key);
  });
  it('番号が読めないまま時刻が変わっても、仮の鍵を作り直さない', () => {
    const current = { key: keyOf(undefined, HOUR)() };
    expect(stableStreamKey(current, null, keyOf('', 9 * HOUR))).toBe(current.key);
  });
  it('★番号が読めなくても、始まりの時刻が新しければ次の配信へ移る。同じ時刻なら移らない', () => {
    const current = { key: 'tw.someone.123', startedAtMs: 10 * HOUR };
    const next = keyOf('', 20 * HOUR);
    expect(stableStreamKey(current, { startedAtMs: 20 * HOUR }, next)).toBe(next());
    expect(stableStreamKey(current, { startedAtMs: 10 * HOUR }, next)).toBe(current.key);
  });
  it('次の配信が始まって番号が変われば移る。初めて開いたときは作る', () => {
    expect(stableStreamKey({ key: 'tw.someone.123' }, { streamId: '456' }, keyOf('456'))).toBe('tw.someone.456');
    expect(stableStreamKey(null, null, keyOf('', HOUR))).toMatch(/^tw\.someone\.d\d{10}$/);
  });
});
