import { describe, expect, it } from 'vitest';
import { readSavedVideoCard } from './readSavedVideoCard.js';
import { videoRecordedCardKey } from './videoRecordedCard.js';

describe('readSavedVideoCard', () => {
  it.each([
    ['kick', 'kkvod:foo/9a1b2c3d-1111-2222-3333-444455556666'],
    ['twitcasting', 'tcmov:c:foo/843232645'],
    ['tiktok', 'ttvid:foo/7411111111111111111'],
    ['twitch', 'twvod:123456789'],
  ])('会場がサービス名を渡さなくても、%s の録画の保存したカードを読む', async (platform, videoId) => {
    const saved = { videoId, card: { videoId, platform, kind: 'video' } };
    const runtime = { sendMessage: async (/** @type {any} */ msg) => ({ ok: true, wrap: msg.key === videoRecordedCardKey(saved) ? saved : null }) };
    expect(await readSavedVideoCard(videoId, '', runtime)).toBe(saved);
  });
});
