import { describe, it, expect } from 'vitest';
import { ytIsImportantVoiceRow, ytMarkImportantVoiceRows, ytShouldVoiceWhenCrowded } from './ytVoicePriority.js';
import { ytCrowdSpeedBoost } from './ytVoicePriority.js';

describe('ytVoicePriority(混んだら大事なものだけ読む)', () => {
  it('スパチャ・メンバー・YouTube のギフト・配信者/モデレーターは大事', () => {
    for (const kind of ['superchat', 'sticker', 'membership', 'membership_gift', 'yt_gift']) expect(ytIsImportantVoiceRow({ kind }, false)).toBe(true);
    expect(ytIsImportantVoiceRow({ kind: 'text', badges: ['Owner'] }, false)).toBe(true);
    expect(ytIsImportantVoiceRow({ kind: 'text', badges: ['moderator'] }, false)).toBe(true);
    expect(ytIsImportantVoiceRow({ kind: 'text', badges: ['member'] }, false)).toBe(false);
    expect(ytIsImportantVoiceRow({ kind: 'text' }, false)).toBe(false);
  });

  it('2026-12-05: Twitch・Kick の配信者の印(broadcaster)と、値段の分からない名前つきギフトも大事', () => {
    expect(ytIsImportantVoiceRow({ kind: 'text', badges: ['broadcaster'] }, false)).toBe(true);
    expect(ytIsImportantVoiceRow({ kind: 'text', channelId: 'sr:123', giftName: '星' }, false)).toBe(true);
    expect(ytIsImportantVoiceRow({ kind: 'text', channelId: 'mx:9', giftName: 'ハート' }, false)).toBe(true);
    expect(ytIsImportantVoiceRow({ kind: 'text', channelId: 'tt:abc', giftName: 'Rose' }, false)).toBe(true);
    // ギフト名の無いふつうのコメントは今までどおり大事ではない
    expect(ytIsImportantVoiceRow({ kind: 'text', channelId: 'sr:123' }, false)).toBe(false);
  });
  it('その配信で初めてのコメントは大事・2回目からはふつう', () => {
    const rows = [{ ch: 'A' }, { ch: 'B' }, { ch: 'A' }, { ch: 'A', kind: 'superchat' }, { ch: '' }];
    expect(ytMarkImportantVoiceRows(rows, (r) => r.ch)).toEqual([true, true, false, true, false]);
  });
  it('静かなときは全部読む・混んだらふつうのコメントは読まない', () => {
    expect(ytShouldVoiceWhenCrowded({ important: false, queueLength: 0 })).toBe(true);
    expect(ytShouldVoiceWhenCrowded({ important: false, queueLength: 1 })).toBe(true);
    expect(ytShouldVoiceWhenCrowded({ important: false, queueLength: 2 })).toBe(false);
    expect(ytShouldVoiceWhenCrowded({ important: true, queueLength: 30 })).toBe(true);
  });
});

describe('ytCrowdSpeedBoost', () => {
  it('混み具合に応じて早口を足し、15秒混まなければ戻す', () => {
    expect(ytCrowdSpeedBoost(0.5, 1000)).toBe(0.35);
    expect(ytCrowdSpeedBoost(0.2, 1000)).toBe(0.25);
    expect(ytCrowdSpeedBoost(0.1, 1000)).toBe(0);
    expect(ytCrowdSpeedBoost(0.9, 16_000)).toBe(0);
  });
});
