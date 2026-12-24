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
  it('不具合: 笑いの w のすぐ後ろの「.」を URL の「www.」と見なさない(後ろの本文を消さない)', () => {
    // 前: 「それなwww.まじで」→「それなURL省略」(まじで が消えた)・「まじかwww...」→「まじかURL省略」
    expect(normalizeVoiceReadingBody('それなwww.まじで')).toBe('それなわらわら.まじで');
    expect(normalizeVoiceReadingBody('まじかwww...')).toBe('まじかわらわら...');
    // 本物の URL は今までどおり
    expect(normalizeVoiceReadingBody('見てwww.youtube.com/watch?v=1')).toBe('見てURL省略');
    expect(normalizeVoiceReadingBody('www.example.com 見て')).toBe('URL省略 見て');
  });
  it('2026-12-13: 空白で区切った笑いの w(「w w w w」)も、続けて書いた w と同じ「わら」にする', () => {
    // 前: 「w w w」に縮めただけで、VOICEVOX が「ダブリュー ダブリュー ダブリュー」と読んでいた
    expect(normalizeVoiceReadingBody('w w w w w w w w')).toBe('わらわら');
    expect(normalizeVoiceReadingBody('ｗ ｗ ｗ ｗ')).toBe('わらわら');
    expect(normalizeVoiceReadingBody('W W W')).toBe('わらわら');
    expect(normalizeVoiceReadingBody('w w')).toBe('わら');
    expect(normalizeVoiceReadingBody('かわいい w w w')).toBe('かわいい わらわら');
    expect(normalizeVoiceReadingBody('www w')).toBe('わらわら');
    expect(normalizeVoiceReadingBody('w　w　w')).toBe('わらわら'); // 全角の空白
    // 英単語の一部の w や、1つだけの w は今までどおり
    expect(normalizeVoiceReadingBody('wow w')).toBe('wow w');
    expect(normalizeVoiceReadingBody('new w w')).toBe('new わら');
  });
  it('拍手の 8 を「パチパチ」にする・数や金額は残す', () => {
    expect(normalizeVoiceReadingBody('88888')).toBe('パチパチ');
    expect(normalizeVoiceReadingBody('おめでとう８８８８')).toBe('おめでとうパチパチ');
    expect(normalizeVoiceReadingBody('8888円')).toBe('8888円');
    expect(normalizeVoiceReadingBody('18888')).toBe('18888');
    expect(normalizeVoiceReadingBody('88')).toBe('パチパチ'); // 2026-12-05: コメント全体が 88 なら拍手(「ハチジュウハチ」と読まれていた)
    expect(normalizeVoiceReadingBody('88人')).toBe('88人');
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
    expect(normalizeVoiceReadingBody('ﾜﾛﾀ')).toBe('ワロタ'); // 2026-12-05: 半角カナは全角に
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

describe('配信コメント特有の書き方の読み間違い(2026-12-05・PC の VOICEVOX 0.26.1 で読みを実測)', () => {
  // 右のコメントは「直す前に VOICEVOX が実際に読んだ音」(scripts/measure-voice-reading.mjs の audio_query の kana)。
  const n = (/** @type {string} */ t) => normalizeVoiceReadingBody(t, { skipSymbols: true });

  it('大きい数を縮めない(前: 1000000円 → 10000円 = 100万が1万に聞こえた)', () => {
    expect(n('1000000円')).toBe('1000000円');
    expect(n('100000人')).toBe('100000人');
    expect(n('ああああああ')).toBe('ああああ');
  });

  it('顔文字を読まない(前: (´・ω・`) → オメガ・m(_ _)m → エム、エム・(T_T) → ティー、ティー・(o^^o) → オー、オー)', () => {
    expect(n('(´・ω・`)')).toBe('');
    expect(n('かわいい(*´ω｀*)')).toBe('かわいい');
    expect(n('了解(｀・ω・´)ゞ')).toBe('了解');
    expect(n('ありがとうm(_ _)m')).toBe('ありがとう');
    expect(n('(T_T)')).toBe('');
    expect(n('おはよう(o^^o)')).toBe('おはよう');
    expect(n('ヾ(*´∀｀*)ﾉ')).toBe(''); // 前: ノ
    expect(n('＼(^o^)／')).toBe(''); // 前: オー
    expect(n('(ฅ`･ω･´)っ')).toBe(''); // 前: オメガ、ッ
    expect(n('ねむい( ˘ω˘ )スヤァ')).toBe('ねむい スヤァ');
    expect(n('( ;∀;)イイハナシダナー')).toBe('イイハナシダナー');
    expect(n('(´・ω・`)ノシ')).toBe('ノシ');
  });
  it('左の腕が ヽ の顔文字も腕ごと読まない(前: 「ヽ(・∀・)ﾉ」→ ヽ が残り、顔文字だけのコメントを読みに回していた)', () => {
    expect(n('ヽ(・∀・)ﾉ')).toBe('');
    expect(n('ヽ(`Д´)ﾉ')).toBe('');
    expect(n('やったーヽ(*´∀｀)ノ')).toBe('やったー');
  });
  it('ほかの腕(ʅ ʃ・m9・ε≡≡ヘ・ヘ・و)も顔文字ごと読まない(前: 「و」「ʅ ʃ」「m9」「ε≡≡ヘ」が残って読まれた)', () => {
    expect(n('٩(ˊᗜˋ*)و')).toBe('');
    expect(n('ʅ(´-ω-`)ʃ')).toBe('');
    expect(n('m9(^Д^)')).toBe('');
    expect(n('ｍ９(^Д^)')).toBe('');
    expect(n('ε≡≡ﾍ( ´Д`)ﾉ')).toBe('');
    expect(n('ε=＝ﾍ(*´∀｀)ﾉ')).toBe('');
    expect(n('ﾍ(・∀・)ﾉ')).toBe('');
    expect(n('できた٩(ˊᗜˋ*)و')).toBe('できた');
    expect(n('しらんがなʅ(´-ω-`)ʃ')).toBe('しらんがな');
    expect(n('はい論破 m9(^Д^)')).toBe('はい論破');
    expect(n('にげろε≡≡ﾍ( ´Д`)ﾉ')).toBe('にげろ');
  });
  it('腕の字でも、顔文字の括弧のすぐ外でなければ残す(m9a・3m・ε・ヘルプ)', () => {
    for (const t of ['m9a', '3m', 'ε', 'm9', 'ε≡≡ヘ', 'ヘルプ', 'ʅ', 'و']) expect(n(t)).toBe(t);
    expect(n('m9a(1/2)')).toBe('m9a(1/2)');
    // カナの言葉の終わりの「ヘ」は腕にしない(顔文字だけ消す)。
    expect(n('ラヘ(・∀・)')).toBe('ラヘ');
  });
  it('不具合: ٩(๑❛ᴗ❛๑)۶・ε=ε=・( ´_ゝ`) などの顔文字も読まない(前: 「٩(๑ ᴗ ๑)۶」「ε=ε=」が残り、۶ や = を読んだ)', () => {
    for (const t of ['٩(๑❛ᴗ❛๑)۶', '(๑˃̵ᴗ˂̵)', 'ε=ε=', 'ε=ε=ε=', 'ε＝ε＝', 'ε=ε=┏(・_・)┛', 'ε=ε=ε=ヽ(*・ω・)ﾉ', '(っ´ω`c)', '( ´_ゝ`)', '(๑•̀ㅂ•́)و✧', '┐(´д｀)┌', '(*´꒳`*)', 'OTL']) {
      expect(n(t)).toBe('');
    }
    expect(n('やったー٩(๑❛ᴗ❛๑)۶')).toBe('やったー');
    expect(n('にげろε=ε=')).toBe('にげろ');
    expect(n('遅刻するε=ε=┏(; ・_・)┛')).toBe('遅刻する');
    expect(n('負けたOTL')).toBe('負けた');
    expect(n('ねむい(っ´ω`c)')).toBe('ねむい');
    expect(n('流石だよな俺ら( ´_ゝ`)')).toBe('流石だよな俺ら');
    // すでに読まなかった顔文字は今までどおり
    expect(n('( ˘ω˘ )ｽﾔｧ')).toBe('スヤァ');
    expect(n('ｷﾀ━(ﾟ∀ﾟ)━!')).toBe('キタ !');
  });
  it('顔文字の字に似ていても、ふつうの文・数式・他の国の文字は変えない(1=1・ε=0・(っ)・ハングル・アラビア数字)', () => {
    for (const t of ['1=1', 'a=b=c', 'ε=0.1', 'ε=', 'ε=εa', '۶', '٩', '(っ)', '(ちょっと)', '안녕하세요', '(ㅎㅎ)', '٣ أيام', 'Otla', 'hotline']) {
      expect(n(t)).toBe(t);
    }
    expect(n('E=mc2')).toBe('E=mc2');
    expect(n('(笑)')).toBe('わら');
    expect(n('https://example.com/a=b')).toBe('URL省略');
  });
  it('括弧の中が言葉・数のときは顔文字にしない', () => {
    for (const t of ['(1/2)', '(lol)', '(ゲーム)', 'form(x)', 'パート(2)']) expect(n(t)).toBe(t === '(lol)' ? '(わら)' : t);
  });

  it('言葉の繰り返しは2回まで(前: かわいい×5・わこつ×4 を全部読んでいた)', () => {
    expect(n('かわいいかわいいかわいいかわいいかわいい')).toBe('かわいいかわいい');
    expect(n('わこつわこつわこつわこつ')).toBe('わこつわこつ');
    expect(n('ドンドンドンドンドンドン')).toBe('ドンドン');
    expect(n('ノシノシ')).toBe('ノシノシ');
    expect(n('1212121212')).toBe('1212121212');
  });

  it('英字の略語・スラング(前: lol → ロル・LOL → エルオーエル・ktkr → クトル・orz → オルツ・hi → エイチアイ)', () => {
    expect(n('lol')).toBe('わら');
    expect(n('LOL')).toBe('わら');
    expect(n('KEKW')).toBe('わら'); // 前: ケーイーケーダブリュー
    expect(n('ktkr')).toBe('キタコレ');
    expect(n('kwsk')).toBe('くわしく'); // 前: クスク
    expect(n('wktk')).toBe('ワクテカ'); // 前: ウクトク
    expect(n('orz')).toBe('');
    expect(n('GJ')).toBe('グッジョブ'); // 前: ジージェイ
    expect(n('ggwp')).toBe('ジージー'); // 前: グップ
    expect(n('hi')).toBe('ハイ');
    expect(n('vtuber')).toBe('ブイチューバー'); // 前: ヴトゥーバー
    expect(n('1000pt')).toBe('1000ポイント'); // 前: センプト
    // 英単語の一部は変えない
    expect(n('this')).toBe('this');
    expect(n('night')).toBe('night');
    expect(n('help')).toBe('help');
  });

  it('笑い・拍手・あいさつ(前: (笑) → ワライ・88 → ハチジュウハチ・2525 → ニセンゴヒャクニジュウゴ・おは → オワ)', () => {
    expect(n('それな(笑)')).toBe('それなわら');
    expect(n('笑笑')).toBe('わらわら');
    expect(n('それな笑')).toBe('それなわら');
    expect(n('爆笑')).toBe('爆笑');
    expect(n('笑顔がいい')).toBe('笑顔がいい');
    expect(n('88')).toBe('パチパチ');
    expect(n('2525')).toBe('ニコニコ');
    expect(n('2525年')).toBe('2525年');
    expect(n('おは')).toBe('オハ');
    expect(n('おはー')).toBe('オハー');
    expect(n('おはよう')).toBe('おはよう');
  });

  it('半角カナ・全角英数(読みは同じでも、下の言い換えをそろえる)', () => {
    expect(n('ｶﾜｲｲ')).toBe('カワイイ');
    expect(n('ＧＪ')).toBe('グッジョブ');
    expect(n('１００円')).toBe('100円');
  });

  it('宛先・アンカー(前: @user-ab1cd2ef → アット ユーザー アブイチ…・>>12 → ジュウニ)', () => {
    expect(n('@user-ab1cd2ef こんにちは')).toBe('こんにちは');
    expect(n('@たろう ありがとう')).toBe('たろう ありがとう');
    expect(n('@Taro_123 nice')).toBe('Taro nice');
    expect(n('>>12 それな')).toBe('12番 それな');
  });

  it('時刻・時間・お金(前: 3:00 → サン、ゼロゼロ・24h → ニジュウヨン エイチ・¥500 → エン ゴヒャク)', () => {
    expect(n('3:00から')).toBe('3時から');
    expect(n('21:30開始')).toBe('21時30分開始');
    expect(n('24h')).toBe('24時間');
    expect(n('¥500')).toBe('500円');
    expect(n('時刻 12:30:45')).toBe('時刻 12:30:45');
  });

  it('スキームの無い URL(前: youtu.be/abcdEFG → ユートゥ、ビー、アブクドイーイーエフジー)', () => {
    expect(n('youtu.be/abcdEFG みて')).toBe('URL省略 みて');
    expect(n('nico.ms/lv123456 告知')).toBe('URL省略 告知');
    expect(n('1.5倍')).toBe('1.5倍');
  });
});
