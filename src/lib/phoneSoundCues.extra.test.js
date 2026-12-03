import { describe, it, expect } from 'vitest';
import { giftRowSoundKey } from './phoneSoundCues.js';

// phoneSoundCues.extra.test.js — giftRowSoundKey のみ対象
// （pickPhoneGiftSound の既存テストとは重複させない）
// 期待値は src/lib/phoneSoundCues.js の実装に基づく:
// - row が truthy な object でなければ {} として扱う
// - userId が falsy なら name、itemName が falsy なら text にフォールバックする
// - at / point は Number(...) || 0 で、NaN や 0 系は 0、Infinity や負数はそのまま残る

describe('giftRowSoundKey', () => {
  describe('row 自体が不正な場合（デフォルトキー）', () => {
    it('undefined / null は g::0::0 を返す', () => {
      expect(giftRowSoundKey(undefined)).toBe('g::0::0');
      expect(giftRowSoundKey(null)).toBe('g::0::0');
    });

    it('引数なしは g::0::0 を返す', () => {
      expect(giftRowSoundKey()).toBe('g::0::0');
    });

    it('falsy なプリミティブは g::0::0 を返す', () => {
      expect(giftRowSoundKey(0)).toBe('g::0::0');
      expect(giftRowSoundKey('')).toBe('g::0::0');
      expect(giftRowSoundKey(false)).toBe('g::0::0');
      expect(giftRowSoundKey(NaN)).toBe('g::0::0');
    });

    it('truthy でも object でない値は g::0::0 を返す', () => {
      expect(giftRowSoundKey(123)).toBe('g::0::0');
      expect(giftRowSoundKey('作り物の文字列')).toBe('g::0::0');
      expect(giftRowSoundKey('🎁')).toBe('g::0::0');
      expect(giftRowSoundKey(true)).toBe('g::0::0');
      expect(giftRowSoundKey(() => {})).toBe('g::0::0');
    });

    it('空オブジェクト / 空配列は g::0::0 を返す', () => {
      expect(giftRowSoundKey({})).toBe('g::0::0');
      expect(giftRowSoundKey([])).toBe('g::0::0');
    });

    it('全フィールドが空・0系だけの場合は g::0::0 を返す', () => {
      expect(
        giftRowSoundKey({ userId: '', name: '', at: 0, itemName: '', text: '', point: 0 }),
      ).toBe('g::0::0');
      expect(
        giftRowSoundKey({ userId: null, name: undefined, at: null, itemName: null, text: undefined, point: null }),
      ).toBe('g::0::0');
    });
  });

  describe('正常系（全フィールド指定）', () => {
    it('文字列フィールドと数値をそのまま連結する', () => {
      expect(
        giftRowSoundKey({ userId: 'user-1', at: 1000, itemName: '作り物のアイテム', point: 250 }),
      ).toBe('g:user-1:1000:作り物のアイテム:250');
    });

    it('userId があれば name より userId を優先する', () => {
      expect(giftRowSoundKey({ userId: 'user-1', name: '作り物の名前', at: 1, itemName: 'item-a', point: 2 }))
        .toBe('g:user-1:1:item-a:2');
    });

    it('itemName があれば text より itemName を優先する', () => {
      expect(giftRowSoundKey({ userId: 'user-1', at: 1, itemName: 'item-a', text: '作り物の本文', point: 2 }))
        .toBe('g:user-1:1:item-a:2');
    });

    it('小数・負数もそのまま残る', () => {
      expect(giftRowSoundKey({ userId: 'u', at: 123.456, itemName: 'i', point: 99.9 }))
        .toBe('g:u:123.456:i:99.9');
      expect(giftRowSoundKey({ userId: 'u', at: -5, itemName: 'i', point: -10 }))
        .toBe('g:u:-5:i:-10');
    });
  });

  describe('userId / name のフォールバック', () => {
    it('userId が falsy なら name を使う', () => {
      expect(giftRowSoundKey({ name: '作り物の名前' })).toBe('g:作り物の名前:0::0');
      expect(giftRowSoundKey({ userId: '', name: '作り物の名前' })).toBe('g:作り物の名前:0::0');
      expect(giftRowSoundKey({ userId: 0, name: '作り物の名前' })).toBe('g:作り物の名前:0::0');
      expect(giftRowSoundKey({ userId: null, name: '作り物の名前' })).toBe('g:作り物の名前:0::0');
      expect(giftRowSoundKey({ userId: undefined, name: '作り物の名前' })).toBe('g:作り物の名前:0::0');
      expect(giftRowSoundKey({ userId: false, name: '作り物の名前' })).toBe('g:作り物の名前:0::0');
      expect(giftRowSoundKey({ userId: NaN, name: '作り物の名前' })).toBe('g:作り物の名前:0::0');
    });

    it('userId も name も falsy なら空文字になる', () => {
      expect(giftRowSoundKey({ userId: 0, name: 0 })).toBe('g::0::0');
      expect(giftRowSoundKey({ userId: false, name: '' })).toBe('g::0::0');
    });

    it('name が truthy な非文字列なら String 化される', () => {
      expect(giftRowSoundKey({ userId: false, name: true })).toBe('g:true:0::0');
      expect(giftRowSoundKey({ name: 42 })).toBe('g:42:0::0');
    });

    it('userId の数値・真偽値・配列・オブジェクトは String 化される', () => {
      expect(giftRowSoundKey({ userId: 123 })).toBe('g:123:0::0');
      expect(giftRowSoundKey({ userId: -1 })).toBe('g:-1:0::0');
      expect(giftRowSoundKey({ userId: true })).toBe('g:true:0::0');
      expect(giftRowSoundKey({ userId: ['a', 'b'] })).toBe('g:a,b:0::0');
      expect(giftRowSoundKey({ userId: {} })).toBe('g:[object Object]:0::0');
      expect(giftRowSoundKey({ userId: Symbol('x') })).toBe('g:Symbol(x):0::0');
      expect(giftRowSoundKey({ userId: { toString: () => 'custom-id' } })).toBe('g:custom-id:0::0');
    });
  });

  describe('itemName / text のフォールバック', () => {
    it('itemName が falsy なら text を使う', () => {
      expect(giftRowSoundKey({ text: '作り物の本文' })).toBe('g::0:作り物の本文:0');
      expect(giftRowSoundKey({ itemName: '', text: '作り物の本文' })).toBe('g::0:作り物の本文:0');
      expect(giftRowSoundKey({ itemName: 0, text: '作り物の本文' })).toBe('g::0:作り物の本文:0');
      expect(giftRowSoundKey({ itemName: null, text: '作り物の本文' })).toBe('g::0:作り物の本文:0');
      expect(giftRowSoundKey({ itemName: undefined, text: '作り物の本文' })).toBe('g::0:作り物の本文:0');
      expect(giftRowSoundKey({ itemName: false, text: '作り物の本文' })).toBe('g::0:作り物の本文:0');
    });

    it('itemName も text も falsy なら空文字になる', () => {
      expect(giftRowSoundKey({ itemName: '', text: '' })).toBe('g::0::0');
      expect(giftRowSoundKey({ itemName: 0, text: null })).toBe('g::0::0');
    });

    it('itemName の非文字列は String 化される', () => {
      expect(giftRowSoundKey({ itemName: 42 })).toBe('g::0:42:0');
      expect(giftRowSoundKey({ itemName: true })).toBe('g::0:true:0');
      expect(giftRowSoundKey({ itemName: {} })).toBe('g::0:[object Object]:0');
      expect(giftRowSoundKey({ itemName: { toString: () => 'custom-item' } })).toBe('g::0:custom-item:0');
    });
  });

  describe('at / point の数値化', () => {
    it('数値文字列は Number 化される', () => {
      expect(giftRowSoundKey({ at: '42', point: '250' })).toBe('g::42::250');
      expect(giftRowSoundKey({ at: ' 42 ', point: ' 7 ' })).toBe('g::42::7');
      expect(giftRowSoundKey({ at: '0x10', point: '1e3' })).toBe('g::16::1000');
    });

    it('Number 化できない値は 0 になる', () => {
      expect(giftRowSoundKey({ at: 'abc', point: 'xyz' })).toBe('g::0::0');
      expect(giftRowSoundKey({ at: NaN, point: NaN })).toBe('g::0::0');
      expect(giftRowSoundKey({ at: undefined, point: undefined })).toBe('g::0::0');
      expect(giftRowSoundKey({ at: {}, point: {} })).toBe('g::0::0');
    });

    it('空文字・空白・null・false は 0、true は 1 になる', () => {
      expect(giftRowSoundKey({ at: '', point: '' })).toBe('g::0::0');
      expect(giftRowSoundKey({ at: '  ', point: null })).toBe('g::0::0');
      expect(giftRowSoundKey({ at: false, point: true })).toBe('g::0::1');
    });

    it('-0 は 0 になる', () => {
      expect(giftRowSoundKey({ at: -0, point: -0 })).toBe('g::0::0');
    });

    it('Infinity / -Infinity はそのまま残る', () => {
      expect(giftRowSoundKey({ at: Infinity, point: -Infinity })).toBe('g::Infinity::-Infinity');
      expect(giftRowSoundKey({ at: 'Infinity', point: '-Infinity' })).toBe('g::Infinity::-Infinity');
    });

    it('配列は Number 化される（[5] は 5、[] は 0）', () => {
      expect(giftRowSoundKey({ at: [5], point: [7] })).toBe('g::5::7');
      expect(giftRowSoundKey({ at: [], point: [] })).toBe('g::0::0');
    });

    it('BigInt は Number 化・String 化される', () => {
      expect(giftRowSoundKey({ userId: 'u', at: 10n, point: 20n })).toBe('g:u:10::20');
    });
  });

  describe('境界値・巨大な値', () => {
    it('Number.MAX_SAFE_INTEGER はそのまま残る', () => {
      expect(
        giftRowSoundKey({ userId: 9007199254740991, at: 9007199254740991, point: 9007199254740991 }),
      ).toBe('g:9007199254740991:9007199254740991::9007199254740991');
    });

    it('1e21 は指数表記になる', () => {
      expect(giftRowSoundKey({ at: 1e21, point: 1e21 })).toBe('g::1e+21::1e+21');
    });

    it('非常に長い文字列でもそのまま連結する', () => {
      const longId = 'a'.repeat(10000);
      const longItem = 'b'.repeat(10000);
      expect(giftRowSoundKey({ userId: longId, itemName: longItem }))
        .toBe(`g:${longId}:0:${longItem}:0`);
    });
  });

  describe('全角文字・絵文字', () => {
    it('全角の userId / itemName はそのまま残る', () => {
      expect(
        giftRowSoundKey({ userId: 'ユーザー１２３', at: 1, itemName: '全角アイテム', point: 2 }),
      ).toBe('g:ユーザー１２３:1:全角アイテム:2');
    });

    it('絵文字の userId / itemName / text はそのまま残る', () => {
      expect(giftRowSoundKey({ userId: '🎁✨', itemName: '🎁アイテム' })).toBe('g:🎁✨:0:🎁アイテム:0');
      expect(giftRowSoundKey({ itemName: '', text: 'ｔｅｘｔ🎁' })).toBe('g::0:ｔｅｘｔ🎁:0');
    });

    it('全角数字・絵文字の at / point は Number 化できず 0 になる', () => {
      expect(giftRowSoundKey({ userId: 'n', at: '１２３', itemName: 'i', point: '🎁' }))
        .toBe('g:n:0:i:0');
    });

    it('区切り文字を含む値もエスケープされずそのまま入る', () => {
      expect(giftRowSoundKey({ userId: 'a:b', at: 1, itemName: 'x:y', point: 2 }))
        .toBe('g:a:b:1:x:y:2');
    });
  });
});
