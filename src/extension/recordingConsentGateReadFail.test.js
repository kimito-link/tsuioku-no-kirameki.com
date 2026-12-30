import { describe, expect, it } from 'vitest';
import { isVideoRecordingAllowed } from './recordingConsentGate.js';
import { KEY_RECORDING, KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';

describe('動画・録画の控えは、同意と記録のスイッチを読めなかったら書かない', () => {
  for (const platform of ['niconico', 'youtube', 'twitch']) {
    it(`${platform}: 読み出しが失敗したら記録しない`, async () => {
      await expect(isVideoRecordingAllowed(platform, async () => { throw new Error('storage'); })).resolves.toBe(false);
    });
    it(`${platform}: 読み出しが空(null)でも記録しない`, async () => {
      await expect(isVideoRecordingAllowed(platform, async () => null)).resolves.toBe(false);
    });
  }

  it('読めたときは今までどおり: 同意待ちは記録しない、同意済み・未設定はスイッチに従う', async () => {
    await expect(isVideoRecordingAllowed('niconico', async () => ({ [KEY_RECORDING_CONSENT]: 'pending' }))).resolves.toBe(false);
    await expect(isVideoRecordingAllowed('niconico', async () => ({ [KEY_RECORDING_CONSENT]: 'agreed' }))).resolves.toBe(true);
    await expect(isVideoRecordingAllowed('niconico', async () => ({ [KEY_RECORDING_CONSENT]: 'notice' }))).resolves.toBe(true);
    await expect(isVideoRecordingAllowed('niconico', async () => ({}))).resolves.toBe(true);
    await expect(isVideoRecordingAllowed('niconico', async () => ({ [KEY_RECORDING_CONSENT]: 'agreed', [KEY_RECORDING]: false }))).resolves.toBe(false);
  });
});
