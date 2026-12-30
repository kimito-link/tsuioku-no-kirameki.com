import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VENUE_BUTTON_SETTING_WAIT_MS, readVenueButtonSetting } from './venueButtonSetting.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const after = (ms, value) => () => new Promise((resolve) => { setTimeout(() => resolve(value), ms); });

describe('会場のボタンの設定を読む', () => {
  it('すぐ読めたら、その設定に従う', async () => {
    const late = vi.fn();
    await expect(readVenueButtonSetting(async () => false, late)).resolves.toBe(false);
    await expect(readVenueButtonSetting(async () => true, late)).resolves.toBe(true);
    await expect(readVenueButtonSetting(async () => undefined, late)).resolves.toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(late).not.toHaveBeenCalled();
  });

  it('返事が17秒かかっても、待つのは上限まで', async () => {
    const late = vi.fn();
    const done = vi.fn();
    void readVenueButtonSetting(after(17_000, true), late).then(done);
    await vi.advanceTimersByTimeAsync(VENUE_BUTTON_SETTING_WAIT_MS);
    expect(done).toHaveBeenCalledWith(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(late).not.toHaveBeenCalled();
  });

  it('あとから「出さない」と分かったら知らせる', async () => {
    const late = vi.fn();
    void readVenueButtonSetting(after(5_000, false), late);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(late).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('読めないときは出す', async () => {
    const late = vi.fn();
    await expect(readVenueButtonSetting(() => { throw new Error('x'); }, late)).resolves.toBe(true);
    expect(late).not.toHaveBeenCalled();
  });
});
