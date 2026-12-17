import { describe, expect, it } from 'vitest';
import {
  isEmoteName,
  kickEmoteUrl,
  rememberedEmoteChanges,
  rememberedEmoteDict,
  textWithoutEmoteNames,
  twEmoteUrl
} from './streamEmotes.js';

const TW = 'https://static-cdn.jtvnw.net/emoticons/v2/syn25/default/dark/2.0';
const KICK = 'https://files.kick.com/emotes/25/fullsize';

describe('isEmoteName / twEmoteUrl / kickEmoteUrl', () => {
  it('画像にしてよい名前と、2つの置き場の id だけ通す', () => {
    expect(isEmoteName('SynEmote')).toBe(true);
    expect(isEmoteName('ab')).toBe(true);
    expect(isEmoteName('Syn-Emote_1')).toBe(true);
    expect(isEmoteName('a')).toBe(false);
    expect(isEmoteName('a'.repeat(65))).toBe(false);
    expect(isEmoteName('syn emote')).toBe(false);
    expect(isEmoteName(null)).toBe(false);

    expect(twEmoteUrl('syn25')).toBe(TW);
    expect(twEmoteUrl('')).toBe('');
    expect(twEmoteUrl('syn 25')).toBe('');
    expect(twEmoteUrl('a'.repeat(81))).toBe('');

    expect(kickEmoteUrl('25')).toBe(KICK);
    expect(kickEmoteUrl('1'.repeat(20))).toContain('/fullsize');
    expect(kickEmoteUrl('1'.repeat(21))).toBe('');
    expect(kickEmoteUrl('12a')).toBe('');
    expect(kickEmoteUrl('')).toBe('');
  });
});

describe('textWithoutEmoteNames', () => {
  it('長い名前から外し、名前でない語は残す', () => {
    expect(textWithoutEmoteNames('hello SynEmote there', ['SynEmote'])).toBe('hello there');
    expect(textWithoutEmoteNames('SynEmoteSynEmote', ['SynEmote'])).toBe('');
    expect(textWithoutEmoteNames(null, null)).toBe('');
    expect(textWithoutEmoteNames('keep SynWord', ['syn nope', 'SynWord'])).toBe('keep');
    expect(textWithoutEmoteNames('aa SynEmoteX bb', ['SynEmote', 'SynEmoteX'])).toBe('aa bb');
    expect(textWithoutEmoteNames('SynEmote', [])).toBe('SynEmote');
  });
});

describe('rememberedEmoteDict / rememberedEmoteChanges', () => {
  it('覚えているキーだけを集め、危ない URL は入れない', () => {
    const byKey = {};
    const dict = rememberedEmoteDict(byKey, {
      yt_tw_emotes: { SynEmote: TW, 'syn nope': TW, Bad: 'https://evil.example.test/x' },
      other: { SynEmote: TW }
    });
    expect(dict).toEqual({ SynEmote: TW });
    expect(byKey.yt_tw_emotes).toEqual({ SynEmote: TW });

    const withKick = rememberedEmoteDict(byKey, {
      yt_kk_emotes: { SynKick: KICK }
    });
    expect(withKick).toEqual({ SynEmote: TW, SynKick: KICK });
    expect(rememberedEmoteDict(byKey, null)).toEqual({ SynEmote: TW, SynKick: KICK });
    expect(rememberedEmoteDict({}, 'syn')).toEqual({});
  });

  it('変化通知からは絵文字のキーだけを取り出す', () => {
    expect(rememberedEmoteChanges(null)).toBeNull();
    expect(rememberedEmoteChanges({})).toBeNull();
    expect(rememberedEmoteChanges({ other: { newValue: 1 } })).toBeNull();
    expect(rememberedEmoteChanges({
      yt_tw_emotes: { newValue: { SynEmote: TW } },
      yt_kk_emotes: { newValue: null }
    })).toEqual({
      yt_tw_emotes: { SynEmote: TW },
      yt_kk_emotes: null
    });
  });
});
