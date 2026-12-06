import { describe, expect, it } from 'vitest';
import { resetStreamDiag } from './ttDiag.js';

describe('TikTok の計器を配信ごとに数え直す(2026-12-05)', () => {
  it('配信ごとの数と内訳は0、ソケットの様子は残す', () => {
    const diag = {
      comments: 12, follows: 3, gifts: 4, giftCoin: 99, comboTimeouts: 1, unknownGiftNames: 2, items: 19, dropped: 5, boardRows: 10,
      types: { WebcastChatMessage: 12 }, dropReasons: { 'chat:no-text': 1 }, chatLikeSkipped: { WebcastEmoteChatMessage: 2 },
      wsOpens: 1, frames: 300, otherRoomFrames: 169, otherRoomMsgs: 7, reusedSocketMsgs: 102, uniqueId: 'abc',
    };
    resetStreamDiag(diag);
    expect(diag).toMatchObject({
      comments: 0, follows: 0, gifts: 0, giftCoin: 0, comboTimeouts: 0, unknownGiftNames: 0, items: 0, dropped: 0, boardRows: 0,
      types: {}, dropReasons: {}, chatLikeSkipped: {},
      wsOpens: 1, frames: 300, otherRoomFrames: 169, otherRoomMsgs: 7, reusedSocketMsgs: 102, uniqueId: 'abc',
    });
  });
  it('形が違っても落ちない', () => {
    expect(resetStreamDiag(/** @type {any} */ (null))).toBe(null);
  });
});
