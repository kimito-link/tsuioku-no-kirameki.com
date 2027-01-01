import { describe, expect, it } from 'vitest';
import { isRecordingConsentPending, isVideoRecordingAllowed } from './recordingConsentGate.js';
import { KEY_RECORDING, KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';

describe('同意だけを見る控えも、読めないとき・知らない同意の値では書かない', () => {
  it('読み出しが null・オブジェクトでないときは同意待ちとして扱う', async () => {
    await expect(isRecordingConsentPending(async () => null)).resolves.toBe(true);
    await expect(isRecordingConsentPending(async () => undefined)).resolves.toBe(true);
  });

  it('読み出しが失敗したときも同意待ちとして扱う', async () => {
    await expect(isRecordingConsentPending(async () => { throw new Error('storage'); })).resolves.toBe(true);
  });

  it('知らない同意の値は同意待ちとして扱う', async () => {
    await expect(isRecordingConsentPending(async () => ({ [KEY_RECORDING_CONSENT]: 'unknown' }))).resolves.toBe(true);
  });

  it('今までどおり: pending は同意待ち、agreed・notice・未設定は同意待ちではない', async () => {
    await expect(isRecordingConsentPending(async () => ({ [KEY_RECORDING_CONSENT]: 'pending' }))).resolves.toBe(true);
    await expect(isRecordingConsentPending(async () => ({ [KEY_RECORDING_CONSENT]: 'agreed' }))).resolves.toBe(false);
    await expect(isRecordingConsentPending(async () => ({ [KEY_RECORDING_CONSENT]: 'notice' }))).resolves.toBe(false);
    await expect(isRecordingConsentPending(async () => ({}))).resolves.toBe(false);
  });

  for (const platform of ['niconico', 'youtube']) {
    it(`${platform}: 知らない同意の値では動画・録画を記録しない`, async () => {
      await expect(isVideoRecordingAllowed(platform, async () => ({ [KEY_RECORDING_CONSENT]: 'unknown', [KEY_RECORDING]: true }))).resolves.toBe(false);
    });
    it(`${platform}: agreed・notice・未設定は今までどおりスイッチに従う`, async () => {
      await expect(isVideoRecordingAllowed(platform, async () => ({ [KEY_RECORDING_CONSENT]: 'agreed' }))).resolves.toBe(true);
      await expect(isVideoRecordingAllowed(platform, async () => ({ [KEY_RECORDING_CONSENT]: 'notice' }))).resolves.toBe(true);
      await expect(isVideoRecordingAllowed(platform, async () => ({}))).resolves.toBe(true);
      await expect(isVideoRecordingAllowed(platform, async () => ({ [KEY_RECORDING_CONSENT]: 'pending' }))).resolves.toBe(false);
    });
  }
});
