import { describe, expect, it } from 'vitest';
import { isVoiceSymbolSkipEnabled, normalizeVoiceReadingBody, setVoiceSymbolSkip } from './voiceReadingNormalize.js';

describe('normalizeVoiceReadingBody', () => {
  it('笑いの w を「わら」にする(半角・全角・文末の1文字)', () => {
    expect(normalizeVoiceReadingBody('かわいいwww')).toBe('かわいいわらわら');
    expect(normalizeVoiceReadingBody('ｗｗｗｗ')).toBe('わらわら');
    expect(normalizeVoiceReadingBody('それなww')).toBe('それなわら');
    expect(normalizeVoiceReadingBody('それなw')).toBe('それなわら');
    expect(normalizeVoiceReadingBody('草www生える')).toBe('草わらわら生える');
  });
  it('英単語や URL の w には触らない', () => {
    expect(normalizeVoiceReadingBody('wow')).toBe('wow');
    expect(normalizeVoiceReadingBody('new')).toBe('new');
    expect(normalizeVoiceReadingBody('www.example.com 見て')).toBe('URL省略 見て');
    expect(normalizeVoiceReadingBody('ok w')).toBe('ok w');
  });
  it('拍手の 8 を「パチパチ」にする・数や金額は残す', () => {
    expect(normalizeVoiceReadingBody('88888')).toBe('パチパチ');
    expect(normalizeVoiceReadingBody('おめでとう８８８８')).toBe('おめでとうパチパチ');
    expect(normalizeVoiceReadingBody('8888円')).toBe('8888円');
    expect(normalizeVoiceReadingBody('18888')).toBe('18888');
    expect(normalizeVoiceReadingBody('88')).toBe('88');
  });
  it('同じ文字の連打を4文字に縮める', () => {
    expect(normalizeVoiceReadingBody('ああああああああ')).toBe('ああああ');
    expect(normalizeVoiceReadingBody('すごーーーーーーい！！！！！！')).toBe('すごーーーーい！！！！');
    // 2026-12-05: 記号・絵文字を読まない設定(既定)では絵文字ごと消える。OFF なら今までどおり連打を縮める。
    expect(normalizeVoiceReadingBody('すごい😂😂😂😂😂😂', { skipSymbols: false })).toBe('すごい😂😂😂😂');
    expect(normalizeVoiceReadingBody('すごい😂😂😂😂😂😂')).toBe('すごい');
    expect(normalizeVoiceReadingBody('ああああ')).toBe('ああああ');
  });
  it('URL の読み方を変えられる(スマホは「リンク」)', () => {
    expect(normalizeVoiceReadingBody('見て https://example.com/x', { urlWord: 'リンク' })).toBe('見て リンク');
  });
  it('コメント全体が w 1文字なら「わら」(全角ｗは「ダブリュウ」と読まれる)', () => {
    expect(normalizeVoiceReadingBody('ｗ')).toBe('わら');
    expect(normalizeVoiceReadingBody(' w ')).toBe('わら');
  });
  it('絵文字・記号・顔文字だけなら読まない(VOICEVOX は無音を返すだけ)', () => {
    for (const t of ['😂😂', '👏', '！？', '…', '♪♪', '(^^)', '✨✨']) expect(normalizeVoiceReadingBody(t)).toBe('');
    expect(normalizeVoiceReadingBody('✨おめでとう✨', { skipSymbols: false })).toBe('✨おめでとう✨');
    expect(normalizeVoiceReadingBody('✨おめでとう✨')).toBe('おめでとう'); // 2026-12-05: 既定は絵文字を読まない
    expect(normalizeVoiceReadingBody('ﾜﾛﾀ')).toBe('ﾜﾛﾀ');
    expect(normalizeVoiceReadingBody('100')).toBe('100');
  });
  it('空・空白・null', () => {
    expect(normalizeVoiceReadingBody('')).toBe('');
    expect(normalizeVoiceReadingBody(null)).toBe('');
    expect(normalizeVoiceReadingBody('  a   b  ')).toBe('a b');
  });
});

describe('YouTube のスタンプの名前は読まない(2026-11-13)', () => {
  it('共通スタンプの名前とショートカットを消す', () => {
    expect(normalizeVoiceReadingBody('face-fuchsia-tongue-out')).toBe('');
    expect(normalizeVoiceReadingBody('nice face-red-droopy-eyes face-blue-smiling')).toBe('nice');
    expect(normalizeVoiceReadingBody('草 :_ksnLaugh::_ksnLaugh:')).toBe('草');
    expect(normalizeVoiceReadingBody('おはよう:folded_hands:')).toBe('おはよう');
  });
  it('文字にくっついた名前・名前同士の連結も消す(0.1.2121・PC 実測の3件)', () => {
    expect(normalizeVoiceReadingBody('Insurance fraudface-blue-smiling')).toBe('Insurance fraud');
    expect(normalizeVoiceReadingBody('RUUUUNface-fuchsia-tongue-outface-fuchsia-tongue-out')).toBe('RUUUUN');
    expect(normalizeVoiceReadingBody('no lizard was harmed on this streamface-red-heart-shape')).toBe('no lizard was harmed on this stream');
  });
  it('ふつうの英語やハイフンの言葉は残す', () => {
    expect(normalizeVoiceReadingBody('face to face')).toBe('face to face');
    expect(normalizeVoiceReadingBody('hand-made')).toBe('hand-made');
    expect(normalizeVoiceReadingBody('時刻 12:30:45')).toBe('時刻 12:30:45');
  });
});


describe('記号・絵文字の読み方(2026-12-05 聞き分け)', () => {
  const m = { isVoiceSymbolSkipEnabled, setVoiceSymbolSkip };
  const n = (/** @type {string} */ t, /** @type {any} */ o) => normalizeVoiceReadingBody(t, o);

  it('矢印・※・図形は読まない(区切りにする)', () => {
    expect(n('◎今日は1️⃣番→2⃣番※注意□', { skipSymbols: true })).toBe('今日は1番 2番 注意');
    expect(n('A→B', { skipSymbols: true })).toBe('A B');
    expect(n('★☆5つ', { skipSymbols: true })).toBe('5つ');
    expect(n('♪♪', { skipSymbols: true })).toBe('');
  });

  it('数字の絵文字・丸数字は数字として、並んだら1つずつ読む', () => {
    expect(n('①②③', { skipSymbols: true })).toBe('1、2、3');
    expect(n('1️⃣2️⃣3️⃣', { skipSymbols: true })).toBe('1、2、3');
    expect(n('🔟位', { skipSymbols: true })).toBe('10位');
    expect(n('㊗100万人', { skipSymbols: true })).toBe('祝100万人');
  });

  it('絵文字(肌色・国旗・つなぎ文字つき)は読まない。‼ ⁉ は調子として残す', () => {
    expect(n('今日も配信ありがとう😂👍🏻', { skipSymbols: true })).toBe('今日も配信ありがとう');
    expect(n('🇯🇵がんばれ', { skipSymbols: true })).toBe('がんばれ');
    expect(n('家族👨‍👩‍👧でみてる', { skipSymbols: true })).toBe('家族 でみてる');
    expect(n('‼すごい⁉', { skipSymbols: true })).toBe('!!すごい!?');
  });

  it('意味のある記号・文字は変えない', () => {
    expect(n('3×3=9', { skipSymbols: true })).toBe('3×3=9');
    expect(n('〇〇さん〜', { skipSymbols: true })).toBe('〇〇さん〜');
    expect(n('50%オフ!?', { skipSymbols: true })).toBe('50%オフ!?');
  });

  it('設定を OFF にしたら今までどおり(エンジン任せ)・既定は ON', () => {
    expect(n('A→B※', { skipSymbols: false })).toBe('A→B※');
    expect(m.isVoiceSymbolSkipEnabled(undefined)).toBe(true);
    expect(m.isVoiceSymbolSkipEnabled(false)).toBe(false);
    m.setVoiceSymbolSkip(false);
    expect(n('A→B')).toBe('A→B');
    m.setVoiceSymbolSkip(undefined);
    expect(n('A→B')).toBe('A B');
  });
});

describe('TikTok のスタンプ(2026-12-05)', () => {
  it('記録の「[スタンプ]」は読まない・スタンプだけなら読む文字なし', () => {
    expect(normalizeVoiceReadingBody('かわいい[スタンプ][スタンプ]')).toBe('かわいい');
    expect(normalizeVoiceReadingBody('[スタンプ][スタンプ][スタンプ][スタンプ]')).toBe('');
  });
});
