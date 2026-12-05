import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ytRecordingStorageKey, readYtRecordingEnabled } from './ytRecordingSetting.js';

describe('ytRecordingSetting(横の欄の「記録を ON / OFF」を YouTube 系の記録係が読む)', () => {
  it('本体同梱版は横の欄が書く ytm: 付きのキー、単体版は素のキー', () => {
    expect(ytRecordingStorageKey(true)).toBe('ytm:nls_recording_enabled');
    expect(ytRecordingStorageKey(false)).toBe('nls_recording_enabled');
  });

  it('false を明示したときだけ OFF・未設定は ON・読めなければ ON', async () => {
    const get = (bag) => async () => bag;
    expect(await readYtRecordingEnabled(get({ 'ytm:nls_recording_enabled': false }), true)).toBe(false);
    expect(await readYtRecordingEnabled(get({ 'ytm:nls_recording_enabled': true }), true)).toBe(true);
    expect(await readYtRecordingEnabled(get({}), true)).toBe(true);
    // ニコ生版の素のキーが OFF でも、YouTube 系の記録は止めない(別の設定)
    expect(await readYtRecordingEnabled(get({ nls_recording_enabled: false }), true)).toBe(true);
    expect(
      await readYtRecordingEnabled(async () => {
        throw new Error('x');
      }, true)
    ).toBe(true);
  });

  it('記録係はライブのコメント・アーカイブの取り込みの両方で設定を見る(配線)', () => {
    const src = readFileSync(resolve(__dirname, '../../../extension-youtube/src/background-entry.js'), 'utf8');
    for (const type of ['YT_CHAT_ITEMS', 'YT_BACKFILL_NEXT', 'YT_BACKFILL_ITEMS']) {
      const at = src.indexOf(`message.type === '${type}'`);
      expect(at, type).toBeGreaterThan(0);
      const body = src.slice(at, at + 2500);
      expect(body, type).toMatch(/ytRecordingOn\(\)/);
    }
  });
});
