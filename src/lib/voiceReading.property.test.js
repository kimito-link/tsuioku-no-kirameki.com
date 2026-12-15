// 読み上げ(会場・コメビュ・スマホ共通)の性質テスト(2026-12-14・テストだけ・動作は変えていない)。
//   - 整えた文をもう一度整えても変わらない(冪等)
//   - 絵文字・サロゲートペアを途中で切らない
//   - 名前はニックネーム(配信者が付けた呼び名)を先に読む
//   - 同じ人は版が変わっても同じ声(声の割り当ての値を固定する)
//   乱数は固定の種(SEED)を使う。落ちたら同じ種でいつでも同じ入力を作り直せる。
import { describe, it, expect } from 'vitest';
import { normalizeVoiceReadingBody, VOICE_REPEAT_KEEP } from './voiceReadingNormalize.js';
import {
  assignVoiceForUser,
  resolveVoiceForUser,
  voiceAssignmentMap,
  voiceSpeakerKeyForItem
} from './voiceAssignment.js';
import { comeviewVoiceReadName } from './comeviewUserNotes.js';

const SEED = 20261214;

/** 固定の種から決まった並びを返す乱数(mulberry32)。 @param {number} seed */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 相手のいないサロゲート(絵文字の切れ端)。 */
const BROKEN_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** 配信コメントによく出る書き方(消えて空白になるもの=絵文字・スタンプ名は入れない)。 */
const WORD_TOKENS = [
  'www', 'ｗｗｗ', 'かわいい', 'かわいいwww', '88888', '①', '1️⃣', '(笑)', 'それな笑', 'lol', 'gj',
  'ｶﾜｲｲ', 'ＧＧ', '3:00', '24h', '¥500', '@taro', '>>12', 'https://x.com/a', 'youtu.be/abc', 'ー',
  '！', 'あ', '草', '8888円', '1000000', 'wow', 'hi', 'おはようございます', '𠮷', 'わこつ',
  'ああああああああ', '!!!!!!!!',
  // #1337: 笑い・拍手のすぐ後ろの w / 笑
  'www笑', '8888w', '8888笑'
];
/** 読まずに消えるもの(絵文字・記号・顔文字・スタンプ名)。 */
const VANISH_TOKENS = [
  '😂', '👍🏽', '🇯🇵', '👨‍👩‍👧', '→', '※', '(´・ω・`)', '[スタンプ]', ':_ksnLaugh:', 'face-blue-smiling', '🎤', '@user-ab1cd2ef'
];

/** @param {() => number} r @param {ReadonlyArray<string>} tokens */
function sentence(r, tokens) {
  const n = 1 + Math.floor(r() * 6);
  return Array.from({ length: n }, () => tokens[Math.floor(r() * tokens.length)]).join(' ');
}

describe('normalizeVoiceReadingBody の性質(固定の種)', () => {
  it('整えた文をもう一度整えても変わらない(空白で区切ったコメント・設定3通り)', () => {
    const r = rng(SEED);
    for (let i = 0; i < 2000; i += 1) {
      const s = sentence(r, WORD_TOKENS);
      for (const opts of [{}, { skipSymbols: false }, { urlWord: 'リンク' }]) {
        const once = normalizeVoiceReadingBody(s, opts);
        expect(normalizeVoiceReadingBody(once, opts), JSON.stringify(s)).toBe(once);
      }
    }
  });

  it('#1337: 絵文字・顔文字が消えて空白が並んでも、整えた文をもう一度整えても変わらない(空白なしでつなげた形も)', () => {
    // 不具合 #1337 の2つの形は必ず通す(乱数の並びに頼らない)
    for (const s of ['www笑', '8888w', '88888 (´・ω・`) 88888 88888', 'lol 😂 lol lol']) {
      const once = normalizeVoiceReadingBody(s);
      expect(normalizeVoiceReadingBody(once), JSON.stringify(s)).toBe(once);
    }
    const r = rng(SEED + 3);
    const tokens = [...WORD_TOKENS, ...VANISH_TOKENS];
    for (let i = 0; i < 2000; i += 1) {
      const s = r() < 0.5 ? sentence(r, tokens) : sentence(r, tokens).replace(/ /g, '');
      for (const opts of [{}, { skipSymbols: false }, { urlWord: 'リンク' }]) {
        const once = normalizeVoiceReadingBody(s, opts);
        expect(normalizeVoiceReadingBody(once, opts), JSON.stringify(s)).toBe(once);
      }
    }
  });

  it('絵文字・記号が混ざっても、サロゲートペアを途中で切らない(切れ端を声へ渡さない)', () => {
    const r = rng(SEED + 1);
    const tokens = [...WORD_TOKENS, ...VANISH_TOKENS];
    for (let i = 0; i < 2000; i += 1) {
      // 空白なしでつなげた形も混ぜる(連打を縮めるところで絵文字を半分にしないか)
      const s = r() < 0.5 ? sentence(r, tokens) : sentence(r, tokens).replace(/ /g, '');
      for (const opts of [{}, { skipSymbols: false }]) {
        const out = normalizeVoiceReadingBody(s, opts);
        expect(BROKEN_SURROGATE_RE.test(out), JSON.stringify(s)).toBe(false);
      }
    }
  });

  it('消えるもの(絵文字・顔文字・スタンプ名)だけのコメントは読まない(空文字)', () => {
    const r = rng(SEED + 2);
    for (let i = 0; i < 300; i += 1) {
      const s = sentence(r, VANISH_TOKENS);
      expect(normalizeVoiceReadingBody(s), JSON.stringify(s)).toBe('');
    }
  });

  it('連打を縮めるとき、サロゲートペアの字(𠮷)も絵文字も1文字として数える', () => {
    expect(normalizeVoiceReadingBody('𠮷'.repeat(9))).toBe('𠮷'.repeat(VOICE_REPEAT_KEEP));
    // 記号を読む設定(OFF)では絵文字が残る。縮めた結果も絵文字のまま(切れ端にならない)
    const kept = normalizeVoiceReadingBody(`すごい${'🎉'.repeat(8)}`, { skipSymbols: false });
    expect(kept).toBe(`すごい${'🎉'.repeat(VOICE_REPEAT_KEEP)}`);
  });

  it('わらわら: w の数で言い分ける(1〜2個=わら・3個以上=わらわら)・笑笑もわらわら', () => {
    expect(normalizeVoiceReadingBody('草ww')).toBe('草わら');
    expect(normalizeVoiceReadingBody('草www')).toBe('草わらわら');
    expect(normalizeVoiceReadingBody('草ｗｗｗｗｗｗｗｗ')).toBe('草わらわら');
    expect(normalizeVoiceReadingBody('それな笑笑')).toBe('それなわらわら');
    // わらわら を何度通しても わらわらわら… に伸びない
    expect(normalizeVoiceReadingBody(normalizeVoiceReadingBody('www'))).toBe('わらわら');
  });

  it('入力が文字列でなくても落ちない(数・null・オブジェクト)', () => {
    expect(normalizeVoiceReadingBody(12345)).toBe('12345');
    expect(normalizeVoiceReadingBody(undefined)).toBe('');
    expect(() => normalizeVoiceReadingBody({})).not.toThrow();
  });

  // 不具合 #1337(2026-12-14 直した): 笑い/拍手を言い換えた「あと」に残る w / 笑 も見るようにした。
  //   前は「www笑」が「わらわら ワライ」、「8888w」が「パチパチ ダブリュー」と読まれ、2回通すと直っていた(冪等でない)。
  it('不具合: 笑い・拍手のすぐ後ろの w / 笑 も1回で「わら」にする(www笑・8888w)', () => {
    expect(normalizeVoiceReadingBody('www笑')).toBe('わらわら');
    expect(normalizeVoiceReadingBody('8888w')).toBe('パチパチわら');
  });

  // 不具合 #1337(2026-12-14 直した): 空白をそろえてから言葉の繰り返しを数え、最後の1つも数えるようにした。
  //   前は絵文字・顔文字が消えて空白が並ぶと、同じ言葉の3回目が残った(「lol 😂 lol lol」→「わら わら わら」)。
  it('不具合: 絵文字が消えて空白がずれても、同じ言葉の繰り返しは2回まで', () => {
    expect(normalizeVoiceReadingBody('88888 (´・ω・`) 88888 88888')).toBe('パチパチ パチパチ');
    expect(normalizeVoiceReadingBody('lol 😂 lol lol')).toBe('わら わら');
  });
});

describe('声の割り当て(同じ人は版が変わっても同じ声)', () => {
  const STYLES = [2, 3, 8, 10, 14];

  it('割り当ての値を固定する(ハッシュや並べ方を変えると、聞き慣れた人の声が変わってしまう)', () => {
    expect(assignVoiceForUser('', STYLES)).toEqual({ styleId: 14, pitchOffset: 0.03, speedOffset: 0 });
    expect(assignVoiceForUser('12345', STYLES)).toEqual({ styleId: 10, pitchOffset: 0.06, speedOffset: 0.05 });
    expect(assignVoiceForUser('a:MyHashAbc123', STYLES)).toEqual({ styleId: 10, pitchOffset: -0.06, speedOffset: 0 });
    expect(assignVoiceForUser('たろう', STYLES)).toEqual({ styleId: 2, pitchOffset: -0.06, speedOffset: 0.05 });
    expect(assignVoiceForUser('UCabcdefghijklmnop', STYLES)).toEqual({ styleId: 10, pitchOffset: -0.06, speedOffset: 0.1 });
  });

  it('「u:」付きのキーは別人扱い(会場・コメビュ・スマホで同じ素の uid を使う)', () => {
    expect(assignVoiceForUser('u:12345', STYLES)).not.toEqual(assignVoiceForUser('12345', STYLES));
    expect(voiceSpeakerKeyForItem({ userId: '12345' })).toBe('12345');
  });

  it('声の一覧の順番を入れ替えると styleId は変わりうるが、ピッチと速さは変わらない(固定の種)', () => {
    const r = rng(SEED + 20);
    for (let i = 0; i < 200; i += 1) {
      const key = `user${Math.floor(r() * 1e9)}`;
      const a = assignVoiceForUser(key, STYLES);
      const b = assignVoiceForUser(key, [...STYLES].reverse());
      expect(STYLES).toContain(b.styleId);
      expect(b.pitchOffset).toBe(a.pitchOffset);
      expect(b.speedOffset).toBe(a.speedOffset);
    }
  });

  it('人のキーは uid → userKey → ニックネーム → 名前 → 番号 → anon の順・前後の空白は落とす', () => {
    expect(voiceSpeakerKeyForItem({ userId: ' 1 ', userKey: 'k', nickname: 'n', name: 'm', key: 'c' })).toBe('1');
    expect(voiceSpeakerKeyForItem({ userId: ' ', userKey: 'k', nickname: 'n' })).toBe('k');
    expect(voiceSpeakerKeyForItem({ nickname: 'ニック', name: '名前', key: 'c1' })).toBe('ニック');
    expect(voiceSpeakerKeyForItem({ name: '名前', key: 'c1' })).toBe('名前');
    expect(voiceSpeakerKeyForItem({ key: ' c1 ' })).toBe('c1');
    expect(voiceSpeakerKeyForItem(null)).toBe('anon');
    expect(voiceSpeakerKeyForItem({ nickname: '   ' })).toBe('anon');
  });

  it('手動の上書きは自分のキーのものだけ(toString など継承した名前は上書き扱いしない)', () => {
    expect(resolveVoiceForUser('toString', {}, STYLES)).toEqual(assignVoiceForUser('toString', STYLES));
    expect(resolveVoiceForUser('x', { x: 'こわれた' }, STYLES)).toEqual(assignVoiceForUser('x', STYLES));
    expect(resolveVoiceForUser('x', { x: { styleId: 'abc', pitchOffset: 0.1 } }, STYLES)).toEqual({
      styleId: assignVoiceForUser('x', STYLES).styleId,
      pitchOffset: 0.1,
      speedOffset: 0
    });
  });

  it('保存した割り当てが壊れていたら「割り当て無し」({})・正しいものはそのまま', () => {
    expect(voiceAssignmentMap(null)).toEqual({});
    expect(voiceAssignmentMap('abc')).toEqual({});
    expect(voiceAssignmentMap([{ styleId: 1 }])).toEqual({});
    expect(voiceAssignmentMap(42)).toEqual({});
    const ok = { a: { styleId: 1 } };
    expect(voiceAssignmentMap(ok)).toBe(ok);
  });
});

describe('comeviewVoiceReadName(名前読みで読む名前)', () => {
  it('ニックネーム(配信者が付けた呼び名)を先に読む', () => {
    expect(comeviewVoiceReadName({ nickname: 'ﾀﾛｳ123' }, { nickname: 'たろう' })).toBe('たろう');
  });

  it('呼び名が無い・空白だけなら元の名前', () => {
    expect(comeviewVoiceReadName({ nickname: ' 元の名前 ' }, { nickname: '  ' })).toBe('元の名前');
    expect(comeviewVoiceReadName({ nickname: '元の名前' }, null)).toBe('元の名前');
  });

  it('どちらも無ければ空(匿名番号は声では読まない)', () => {
    expect(comeviewVoiceReadName(null, undefined)).toBe('');
    expect(comeviewVoiceReadName({ nickname: '' }, {})).toBe('');
  });

  it('絵文字入りの呼び名も切らずにそのまま返す', () => {
    expect(comeviewVoiceReadName({}, { nickname: ' 🎤うたのひと👨‍👩‍👧 ' })).toBe('🎤うたのひと👨‍👩‍👧');
  });
});
