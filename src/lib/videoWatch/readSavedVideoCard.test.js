import { describe, expect, it } from 'vitest';
import { readSavedVideoCard, readVideoCardOf } from './readSavedVideoCard.js';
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

describe('readVideoCardOf', () => {
  const mine = { videoId: 'igpost:AAA', card: { videoId: 'AAA', platform: 'instagram', kind: 'video' } };
  const other = { videoId: 'igpost:BBB', card: { videoId: 'BBB', platform: 'instagram', kind: 'video' } };

  it('別のタブの投稿が共有の置き場を上書きしても、この投稿の控えを読む', async () => {
    const runtime = { sendMessage: async () => ({ ok: true, wrap: mine }) };
    expect(await readVideoCardOf([null, null, other], mine.videoId, runtime)).toBe(mine);
  });

  it('共有の置き場がこの投稿なら、控えは読みに行かない', async () => {
    let asked = 0;
    const runtime = { sendMessage: async () => { asked += 1; return { ok: false }; } };
    expect(await readVideoCardOf([null, null, mine], mine.videoId, runtime)).toBe(mine);
    expect(asked).toBe(0);
  });

  it('控えも別の投稿なら出さない', async () => {
    const runtime = { sendMessage: async () => ({ ok: true, wrap: other }) };
    expect(await readVideoCardOf([other], mine.videoId, runtime)).toBeNull();
  });
});
