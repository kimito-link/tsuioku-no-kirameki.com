import { describe, it, expect } from 'vitest';
import { buildVenueGiftVoiceItem, VENUE_GIFT_VOICE_FRESH_MS } from './venueGiftVoiceItem.js';

describe('buildVenueGiftVoiceItem(ニコ生の会場でギフトを読む1件)', () => {
  const now = 1_800_000_000_000;
  const ev = { userId: '123', nickname: 'たろう', itemName: 'ハート', point: 30, message: 'がんばって', capturedAt: now - 1000 };

  it('届いたばかりのギフトは kind:gift の1件になる(文は VoicePlayer が「ギフト、ハートを贈りました。」にする)', () => {
    expect(buildVenueGiftVoiceItem(ev, { key: 'k1', liveId: 'lv1', now, otherPlatformBuild: false })).toEqual({
      kind: 'gift', key: 'gift:k1', userId: '123', nickname: 'たろう',
      gift: { name: 'ハート', count: 1, message: 'がんばって' }, liveId: 'lv1', receivedAt: now - 1000
    });
  });

  it('開く前の古いギフト・名前の無いもの・YouTube 等の会場では作らない', () => {
    const ctx = { key: 'k', liveId: 'lv1', now, otherPlatformBuild: false };
    expect(buildVenueGiftVoiceItem({ ...ev, capturedAt: now - VENUE_GIFT_VOICE_FRESH_MS - 1 }, ctx)).toBeNull();
    expect(buildVenueGiftVoiceItem({ ...ev, capturedAt: 0 }, ctx)).toBeNull();
    expect(buildVenueGiftVoiceItem({ ...ev, itemName: ' ' }, ctx)).toBeNull();
    expect(buildVenueGiftVoiceItem(ev, { ...ctx, otherPlatformBuild: true })).toBeNull();
    expect(buildVenueGiftVoiceItem(null, ctx)).toBeNull();
  });
});
