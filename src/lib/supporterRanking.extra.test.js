import { describe, it, expect } from 'vitest';
import { isAnonymousUserId } from './supporterRanking.js';

// supporterRanking.extra.test.js — isAnonymousUserId のみ対象
// （buildSupporterRanking / buildSupporterRankingLines の既存テストとは重複させない）
// 期待値は実装に基づく:
// - String(userId || '').trim() し、空なら true
// - /^(__anon_|anon:|a:)/i に前方一致すれば true、それ以外は false

describe('isAnonymousUserId', () => {
  describe('空・falsy な入力は匿名（true）', () => {
    it('null / undefined / 空文字は true', () => {
      expect(isAnonymousUserId(null)).toBe(true);
      expect(isAnonymousUserId(undefined)).toBe(true);
      expect(isAnonymousUserId('')).toBe(true);
    });

    it('引数なしは true', () => {
      expect(isAnonymousUserId()).toBe(true);
    });

    it('空白だけの文字列は trim されて true', () => {
      expect(isAnonymousUserId(' ')).toBe(true);
      expect(isAnonymousUserId('   ')).toBe(true);
      expect(isAnonymousUserId('\t')).toBe(true);
      expect(isAnonymousUserId('\n')).toBe(true);
      expect(isAnonymousUserId('\r\n')).toBe(true);
      expect(isAnonymousUserId(' \t\n ')).toBe(true);
      expect(isAnonymousUserId('\u00A0')).toBe(true);
    });

    it('全角スペースだけは trim されて true', () => {
      expect(isAnonymousUserId('　')).toBe(true);
      expect(isAnonymousUserId('　　　')).toBe(true);
      expect(isAnonymousUserId('　 \t　')).toBe(true);
    });

    it('大量の空白だけは true', () => {
      expect(isAnonymousUserId(' '.repeat(10000))).toBe(true);
      expect(isAnonymousUserId('　'.repeat(1000))).toBe(true);
    });

    it('falsy な数値・真偽値・NaN は true', () => {
      expect(isAnonymousUserId(0)).toBe(true);
      expect(isAnonymousUserId(-0)).toBe(true);
      expect(isAnonymousUserId(false)).toBe(true);
      expect(isAnonymousUserId(NaN)).toBe(true);
      expect(isAnonymousUserId(0n)).toBe(true);
    });

    it('空配列は String 化すると空文字になるので true', () => {
      expect(isAnonymousUserId([])).toBe(true);
    });
  });

  describe('a: prefix は匿名（true）', () => {
    it('a: で始まれば true', () => {
      expect(isAnonymousUserId('a:')).toBe(true);
      expect(isAnonymousUserId('a:1')).toBe(true);
      expect(isAnonymousUserId('a:abc123')).toBe(true);
      expect(isAnonymousUserId('a::')).toBe(true);
      expect(isAnonymousUserId('a: ')).toBe(true);
    });

    it('大文字 A: も true（case-insensitive）', () => {
      expect(isAnonymousUserId('A:')).toBe(true);
      expect(isAnonymousUserId('A:xyz')).toBe(true);
    });

    it('前後の空白は trim されてから判定される', () => {
      expect(isAnonymousUserId('  a:xyz  ')).toBe(true);
      expect(isAnonymousUserId('\ta:xyz\n')).toBe(true);
      expect(isAnonymousUserId('　a:xyz　')).toBe(true);
    });

    it('a: の後ろが絵文字・全角でも prefix が合えば true', () => {
      expect(isAnonymousUserId('a:😀')).toBe(true);
      expect(isAnonymousUserId('a:あいうえお')).toBe(true);
      expect(isAnonymousUserId('a:ＡＢＣ')).toBe(true);
    });

    it('巨大な値でも a: で始まれば true', () => {
      expect(isAnonymousUserId('a:' + 'x'.repeat(100000))).toBe(true);
    });

    it('配列が String 化されて a: で始まれば true', () => {
      expect(isAnonymousUserId(['a:synthetic-1'])).toBe(true);
    });
  });

  describe('anon: prefix は匿名（true）', () => {
    it('anon: で始まれば true', () => {
      expect(isAnonymousUserId('anon:')).toBe(true);
      expect(isAnonymousUserId('anon:1')).toBe(true);
      expect(isAnonymousUserId('anon:synthetic-user')).toBe(true);
      expect(isAnonymousUserId('anon::double')).toBe(true);
    });

    it('大文字・混合ケースも true', () => {
      expect(isAnonymousUserId('ANON:1')).toBe(true);
      expect(isAnonymousUserId('AnOn:1')).toBe(true);
      expect(isAnonymousUserId('aNoN:xyz')).toBe(true);
    });

    it('前後の空白は trim されてから判定される', () => {
      expect(isAnonymousUserId('  anon:1  ')).toBe(true);
      expect(isAnonymousUserId('\n anon:1 \t')).toBe(true);
    });

    it('anon: の後ろが絵文字でも true', () => {
      expect(isAnonymousUserId('anon:😀😀')).toBe(true);
    });
  });

  describe('__anon_ prefix は匿名（true）', () => {
    it('__anon_ で始まれば true', () => {
      expect(isAnonymousUserId('__anon_')).toBe(true);
      expect(isAnonymousUserId('__anon_1')).toBe(true);
      expect(isAnonymousUserId('__anon_synthetic')).toBe(true);
      expect(isAnonymousUserId('__anon__')).toBe(true);
    });

    it('大文字・混合ケースも true', () => {
      expect(isAnonymousUserId('__ANON_1')).toBe(true);
      expect(isAnonymousUserId('__AnOn_1')).toBe(true);
      expect(isAnonymousUserId('__aNoN_xyz')).toBe(true);
    });

    it('前後の空白は trim されてから判定される', () => {
      expect(isAnonymousUserId('  __anon_1  ')).toBe(true);
      expect(isAnonymousUserId('\t__anon_1\n')).toBe(true);
    });

    it('__anon_ の後ろが絵文字・全角でも true', () => {
      expect(isAnonymousUserId('__anon_😀')).toBe(true);
      expect(isAnonymousUserId('__anon_テスト')).toBe(true);
    });
  });

  describe('通常の userId は匿名ではない（false）', () => {
    it('一般的な作り物の ID は false', () => {
      expect(isAnonymousUserId('user-001')).toBe(false);
      expect(isAnonymousUserId('synthetic-user-123')).toBe(false);
      expect(isAnonymousUserId('test_user_42')).toBe(false);
      expect(isAnonymousUserId('abc123')).toBe(false);
      expect(isAnonymousUserId('0')).toBe(false);
      expect(isAnonymousUserId('123')).toBe(false);
    });

    it('前後の空白を除いても通常 ID は false', () => {
      expect(isAnonymousUserId('  user-001  ')).toBe(false);
      expect(isAnonymousUserId('\tuser-001\n')).toBe(false);
    });

    it('数値・真値は String 化されて判定され false', () => {
      expect(isAnonymousUserId(1)).toBe(false);
      expect(isAnonymousUserId(123)).toBe(false);
      expect(isAnonymousUserId(-1)).toBe(false);
      expect(isAnonymousUserId(1.5)).toBe(false);
      expect(isAnonymousUserId(Infinity)).toBe(false);
      expect(isAnonymousUserId(-Infinity)).toBe(false);
      expect(isAnonymousUserId(true)).toBe(false);
      expect(isAnonymousUserId(123n)).toBe(false);
      expect(isAnonymousUserId(9007199254740991)).toBe(false);
    });

    it('オブジェクトは String 化されて判定され false', () => {
      expect(isAnonymousUserId({})).toBe(false);
      expect(isAnonymousUserId(['user-001'])).toBe(false);
    });

    it('巨大な通常 ID は false', () => {
      expect(isAnonymousUserId('u'.repeat(100000))).toBe(false);
      expect(isAnonymousUserId('user-' + '9'.repeat(10000))).toBe(false);
    });
  });

  describe('prefix の境界値（false になるケース）', () => {
    it('a だけ・a の後にコロンがない場合は false', () => {
      expect(isAnonymousUserId('a')).toBe(false);
      expect(isAnonymousUserId('A')).toBe(false);
      expect(isAnonymousUserId('a1')).toBe(false);
      expect(isAnonymousUserId('aa:1')).toBe(false);
      expect(isAnonymousUserId('ab:1')).toBe(false);
      expect(isAnonymousUserId('a-1')).toBe(false);
      expect(isAnonymousUserId('a_1')).toBe(false);
    });

    it('a とコロンの間に空白がある場合は false', () => {
      expect(isAnonymousUserId('a :1')).toBe(false);
      expect(isAnonymousUserId('a :')).toBe(false);
    });

    it('anon だけ・anon の後にコロンがない場合は false', () => {
      expect(isAnonymousUserId('anon')).toBe(false);
      expect(isAnonymousUserId('ANON')).toBe(false);
      expect(isAnonymousUserId('anon1')).toBe(false);
      expect(isAnonymousUserId('anons:1')).toBe(false);
      expect(isAnonymousUserId('anon-1')).toBe(false);
      expect(isAnonymousUserId('anon_1')).toBe(false);
      expect(isAnonymousUserId('ano:1')).toBe(false);
      expect(isAnonymousUserId('an:1')).toBe(false);
    });

    it('anon とコロンの間に空白がある場合は false', () => {
      expect(isAnonymousUserId('anon :1')).toBe(false);
    });

    it('__anon だけ・末尾のアンダースコアがない場合は false', () => {
      expect(isAnonymousUserId('__anon')).toBe(false);
      expect(isAnonymousUserId('__ANON')).toBe(false);
      expect(isAnonymousUserId('__anon1')).toBe(false);
      expect(isAnonymousUserId('__ano_1')).toBe(false);
      expect(isAnonymousUserId('_anon_1')).toBe(false);
      expect(isAnonymousUserId('___anon_1')).toBe(false);
      expect(isAnonymousUserId('__anonn_1')).toBe(false);
    });

    it('prefix が先頭にない場合は false', () => {
      expect(isAnonymousUserId('xa:1')).toBe(false);
      expect(isAnonymousUserId('user-a:1')).toBe(false);
      expect(isAnonymousUserId('xanon:1')).toBe(false);
      expect(isAnonymousUserId('user-anon:1')).toBe(false);
      expect(isAnonymousUserId('x__anon_1')).toBe(false);
      expect(isAnonymousUserId(' __anon_1 x'.replace(' x', 'x'))).toBe(true);
      expect(isAnonymousUserId('z __anon_1')).toBe(false);
    });

    it('prefix の手前に空白以外の文字がある場合は false', () => {
      expect(isAnonymousUserId('.a:1')).toBe(false);
      expect(isAnonymousUserId('-anon:1')).toBe(false);
      expect(isAnonymousUserId('_a:1')).toBe(false);
    });
  });

  describe('全角文字・絵文字・日本語', () => {
    it('全角の ａ： は ASCII の a: ではないので false', () => {
      expect(isAnonymousUserId('ａ：1')).toBe(false);
      expect(isAnonymousUserId('Ａ：1')).toBe(false);
      expect(isAnonymousUserId('ａ:1')).toBe(false);
      expect(isAnonymousUserId('a：1')).toBe(false);
    });

    it('全角の anon は false', () => {
      expect(isAnonymousUserId('ａｎｏｎ：1')).toBe(false);
      expect(isAnonymousUserId('あのん：1')).toBe(false);
    });

    it('日本語だけの ID は false', () => {
      expect(isAnonymousUserId('テストユーザー')).toBe(false);
      expect(isAnonymousUserId('作り物の名前')).toBe(false);
      expect(isAnonymousUserId('あ')).toBe(false);
    });

    it('絵文字だけ・絵文字で始まる ID は false', () => {
      expect(isAnonymousUserId('😀')).toBe(false);
      expect(isAnonymousUserId('😀😀😀')).toBe(false);
      expect(isAnonymousUserId('😀a:1')).toBe(false);
      expect(isAnonymousUserId('😀anon:1')).toBe(false);
      expect(isAnonymousUserId('😀__anon_1')).toBe(false);
    });

    it('通常 ID の後ろに絵文字があっても false のまま', () => {
      expect(isAnonymousUserId('user-001😀')).toBe(false);
    });
  });
});
