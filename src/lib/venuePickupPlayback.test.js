import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { KEY_VOICE_NOW_PLAYING } from './voiceKeys.js';
import { acceptVoiceNowPlaying, buildVoiceNowPlaying, spokenPickupPicked } from './venuePickupPlayback.js';
import { createVenuePickupVoiceLink } from '../extension/venuePickupVoice.js';

describe('PICK UP は声が鳴り始めたコメントだけに切り替わる', () => {
  it('本文が空の件は出さない', () => {
    expect(spokenPickupPicked({ text: '  ', name: 'A' })).toBeNull();
    expect(spokenPickupPicked({ text: 'こんにちは', name: 'りん' })?.entry.text).toBe('こんにちは');
  });

  it('遅い合成のあいだは枠を変えず、再生開始でそのコメントに変える。次の再生まで残す', () => {
    /** @type {string[]} */
    const shown = [];
    const set = vi.fn().mockResolvedValue(undefined);
    const link = createVenuePickupVoiceLink({
      getLiveId: () => 'lv1',
      apply: (picked) => { shown.push(picked.entry.text); },
      storage: { local: { set }, onChanged: { addListener() {} } },
      now: () => 5000
    });
    link.noteWanted(true);
    expect(link.follows()).toBe(true);
    // 届いただけでは枠を触らない(呼び出し側が follows() のとき選び直しをしない)。
    expect(shown).toEqual([]);
    expect(set).not.toHaveBeenCalled();
    link.onSpoken({ text: 'いちばん', name: 'A', userId: '1', key: 'a' });
    expect(shown).toEqual(['いちばん']);
    link.onSpoken({ text: '   ', name: '捨てた' });
    expect(shown).toEqual(['いちばん']);
    link.onSpoken({ text: 'にばん', name: 'B', userId: '2', key: 'b' });
    expect(shown).toEqual(['いちばん', 'にばん']);
    expect(set).toHaveBeenCalledTimes(2);
    expect(set.mock.calls[0][0][KEY_VOICE_NOW_PLAYING].text).toBe('いちばん');
  });

  it('読み上げ ON でも、枠が空・声が15秒鳴っていないときは吹き出しに合わせる', () => {
    let at = 100_000;
    const link = createVenuePickupVoiceLink({ getLiveId: () => 'lv1', apply() {}, storage: null, now: () => at });
    expect(link.silent(true)).toBe(false); // OFF のときは今までの選び方
    link.noteWanted(true);
    expect(link.silent(true)).toBe(true); // 空の枠はすぐ埋める
    at += 7_000;
    expect(link.silent(false)).toBe(false); // 最初の声の用意を待つ間は、届いたコメントで先に切り替えない
    at += 8_001;
    expect(link.silent(false)).toBe(true); // 鳴らないままなら吹き出しに合わせる
    link.onSpoken({ text: '鳴った', key: 'a' });
    expect(link.silent(false)).toBe(false);
    at += 15_001;
    expect(link.silent(false)).toBe(true);
  });

  it('最初の声を待つ間に出た吹き出しは、声が鳴らなければ待ち終わりに一番新しい1件だけ出す', () => {
    vi.useFakeTimers();
    try {
      /** @type {string[]} */
      const shown = [];
      const make = () => {
        const link = createVenuePickupVoiceLink({ getLiveId: () => 'lv1', apply: (p) => { shown.push(p.entry.text); }, storage: null });
        link.noteWanted(true);
        link.silent(true);
        link.noteBubble({ text: '一つ目', key: 'a' });
        link.noteBubble({ text: '二つ目', key: 'b' });
        return link;
      };
      make();
      vi.advanceTimersByTime(14_000);
      expect(shown).toEqual([]);
      vi.advanceTimersByTime(1_000);
      expect(shown).toEqual(['二つ目']);

      const spoken = make();
      spoken.onSpoken({ text: '声', key: 'c' });
      vi.advanceTimersByTime(20_000);
      expect(shown).toEqual(['二つ目', '声']);
    } finally { vi.useRealTimers(); }
  });

  it('読み上げ OFF のあとは、声が鳴っても枠を声では切り替えない', () => {
    /** @type {string[]} */
    const shown = [];
    const link = createVenuePickupVoiceLink({
      getLiveId: () => 'lv1',
      apply: (picked) => { shown.push(picked.entry.text); },
      storage: null
    });
    link.noteWanted(false);
    link.onSpoken({ text: 'オフ', name: 'A', userId: '1' });
    expect(shown).toEqual([]);
    expect(link.follows()).toBe(false);
  });

  it('同じ配信をコメビュが読んでいるときは、その再生開始で枠が変わる。別配信は無視する', () => {
    /** @type {string[]} */
    const shown = [];
    /** @type {(changes: any, area: string) => void} */
    let listener = () => {};
    const link = createVenuePickupVoiceLink({
      getLiveId: () => 'lv9',
      apply: (picked) => { shown.push(picked.entry.text); },
      storage: { local: { set: vi.fn() }, onChanged: { addListener: (fn) => { listener = fn; } } },
      now: () => 8000
    });
    link.noteWanted(true);
    listener({
      [KEY_VOICE_NOW_PLAYING]: { newValue: { text: 'コメビュの声', name: 'C', userId: '3', key: 'c', liveId: 'lv9', at: 8000 } }
    }, 'local');
    expect(shown).toEqual(['コメビュの声']);
    listener({
      [KEY_VOICE_NOW_PLAYING]: { newValue: { text: '別の配信', name: 'D', userId: '4', liveId: 'lv1', at: 8000 } }
    }, 'local');
    expect(shown).toEqual(['コメビュの声']);
  });

  it('読み上げ OFF のあいだは、もう片方の再生開始でも枠を変えない', () => {
    /** @type {string[]} */
    const shown = [];
    /** @type {(changes: any, area: string) => void} */
    let listener = () => {};
    const link = createVenuePickupVoiceLink({
      getLiveId: () => 'lv9',
      apply: (picked) => { shown.push(picked.entry.text); },
      storage: { onChanged: { addListener: (fn) => { listener = fn; } } },
      now: () => 8000
    });
    expect(link.follows()).toBe(false);
    listener({
      [KEY_VOICE_NOW_PLAYING]: { newValue: buildVoiceNowPlaying({ text: '聞こえる', name: 'E', userId: '5' }, 'lv9', 8000) }
    }, 'local');
    expect(shown).toEqual([]);
  });

  it('会場とコメビュは、再生開始の合図を枠へつなぐ', () => {
    const venue = readFileSync(new URL('../extension/venueBar.js', import.meta.url), 'utf8');
    const comeview = readFileSync(new URL('../extension/comeview-entry.js', import.meta.url), 'utf8');
    expect(venue).toContain('if (pickupVoice.follows() && !(withBubble && pickupVoice.silent(pickupEmpty()))) return;');
    expect(venue).toContain('onAudible: () => pickupVoice.onSpoken(speech)');
    expect(venue).toContain('if (!enabled) updatePickupBanner(null);');
    expect(venue).toContain('updatePickupBanner(null);');
    expect(comeview).toContain("addEventListener('playing'");
    expect(comeview).toContain('publishVoiceNowPlaying');
  });

  it('配信 id が無い知らせは受け取らない', () => {
    expect(buildVoiceNowPlaying({ text: 'kick' }, '', 1)).toBeNull();
    expect(acceptVoiceNowPlaying({ text: 'kick', liveId: '', at: 1 }, 'lv1', 1)).toBeNull();
    expect(acceptVoiceNowPlaying({ text: '古い', liveId: 'lv1', at: 1 }, 'lv1', 40000)).toBeNull();
  });
});
