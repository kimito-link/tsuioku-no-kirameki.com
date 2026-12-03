import { describe, it, expect } from 'vitest';
import { excludeBroadcasterFromRankedRooms } from './excludeBroadcasterFromRankedRooms.js';

describe('excludeBroadcasterFromRankedRooms', () => {
  describe('rooms が配列でないとき [] を返す', () => {
    it('null のとき []', () => {
      expect(excludeBroadcasterFromRankedRooms(null, 'syn-user-1')).toEqual([]);
    });

    it('undefined のとき []', () => {
      expect(excludeBroadcasterFromRankedRooms(undefined, 'syn-user-1')).toEqual([]);
    });

    it('引数を省略したとき []', () => {
      expect(excludeBroadcasterFromRankedRooms()).toEqual([]);
    });

    it('オブジェクトのとき []', () => {
      expect(
        excludeBroadcasterFromRankedRooms({ userKey: 'syn-user-1' }, 'syn-user-1'),
      ).toEqual([]);
    });

    it('文字列のとき []', () => {
      expect(excludeBroadcasterFromRankedRooms('syn-user-1', 'syn-user-1')).toEqual([]);
    });

    it('数値のとき []', () => {
      expect(excludeBroadcasterFromRankedRooms(123, 'syn-user-1')).toEqual([]);
    });

    it('真偽値のとき []', () => {
      expect(excludeBroadcasterFromRankedRooms(true, 'syn-user-1')).toEqual([]);
      expect(excludeBroadcasterFromRankedRooms(false, 'syn-user-1')).toEqual([]);
    });

    it('broadcasterUid が空でも rooms が配列でなければ []', () => {
      expect(excludeBroadcasterFromRankedRooms(null, '')).toEqual([]);
      expect(excludeBroadcasterFromRankedRooms(undefined, null)).toEqual([]);
    });
  });

  describe('broadcasterUid が空・空白・null のとき元と別配列で同じ中身を返す', () => {
    const rooms = [
      { userKey: 'syn-user-1', label: 'syn-room-a' },
      { userKey: 'syn-user-2', label: 'syn-room-b' },
    ];

    it.each([
      ['空文字列', ''],
      ['半角空白のみ', '   '],
      ['タブと改行のみ', '\t\n\r '],
      ['全角空白のみ', '　'],
      ['全角空白と半角空白の混在', ' 　 '],
      ['null', null],
      ['undefined', undefined],
    ])('%s のときコピーを返す', (_name, uid) => {
      const result = excludeBroadcasterFromRankedRooms(rooms, uid);
      expect(result).toEqual(rooms);
      expect(result).not.toBe(rooms);
      expect(result[0]).toBe(rooms[0]);
      expect(result[1]).toBe(rooms[1]);
    });

    it('引数を省略したときコピーを返す', () => {
      const result = excludeBroadcasterFromRankedRooms(rooms);
      expect(result).toEqual(rooms);
      expect(result).not.toBe(rooms);
    });

    it('空配列でもコピーとして新しい空配列を返す', () => {
      const empty = [];
      const result = excludeBroadcasterFromRankedRooms(empty, '');
      expect(result).toEqual([]);
      expect(result).not.toBe(empty);
    });

    it('broadcasterUid が空のとき null 要素や欠けた room もそのまま残る', () => {
      const mixed = [null, undefined, {}, { userKey: 'syn-user-1' }];
      const result = excludeBroadcasterFromRankedRooms(mixed, '  ');
      expect(result).toEqual(mixed);
      expect(result).not.toBe(mixed);
      expect(result).toHaveLength(4);
    });

    it('元の配列を変更しない', () => {
      const input = [{ userKey: 'syn-user-1' }, { userKey: 'syn-user-2' }];
      excludeBroadcasterFromRankedRooms(input, '');
      expect(input).toEqual([{ userKey: 'syn-user-1' }, { userKey: 'syn-user-2' }]);
    });
  });

  describe('通常の除外', () => {
    it('該当する room だけを除外する', () => {
      const rooms = [
        { userKey: 'syn-user-1', label: 'syn-room-a' },
        { userKey: 'syn-caster-9', label: 'syn-room-caster' },
        { userKey: 'syn-user-2', label: 'syn-room-b' },
      ];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([
        { userKey: 'syn-user-1', label: 'syn-room-a' },
        { userKey: 'syn-user-2', label: 'syn-room-b' },
      ]);
    });

    it('該当なしのとき全て残り、新しい配列を返す', () => {
      const rooms = [{ userKey: 'syn-user-1' }, { userKey: 'syn-user-2' }];
      const result = excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9');
      expect(result).toEqual(rooms);
      expect(result).not.toBe(rooms);
    });

    it('複数該当のとき全て除外する', () => {
      const rooms = [
        { userKey: 'syn-caster-9', label: 'syn-1' },
        { userKey: 'syn-user-1', label: 'syn-2' },
        { userKey: 'syn-caster-9', label: 'syn-3' },
        { userKey: 'syn-caster-9', label: 'syn-4' },
      ];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([
        { userKey: 'syn-user-1', label: 'syn-2' },
      ]);
    });

    it('全て該当のとき [] を返す', () => {
      const rooms = [{ userKey: 'syn-caster-9' }, { userKey: 'syn-caster-9' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([]);
    });

    it('空配列に有効な uid を渡すと []', () => {
      expect(excludeBroadcasterFromRankedRooms([], 'syn-caster-9')).toEqual([]);
    });

    it('順序を保持する', () => {
      const rooms = [
        { userKey: 'syn-user-3' },
        { userKey: 'syn-caster-9' },
        { userKey: 'syn-user-1' },
        { userKey: 'syn-user-2' },
      ];
      expect(
        excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9').map((r) => r.userKey),
      ).toEqual(['syn-user-3', 'syn-user-1', 'syn-user-2']);
    });

    it('元の配列を変更しない', () => {
      const rooms = [{ userKey: 'syn-caster-9' }, { userKey: 'syn-user-1' }];
      excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9');
      expect(rooms).toHaveLength(2);
      expect(rooms[0].userKey).toBe('syn-caster-9');
    });

    it('残った要素は元のオブジェクトへの参照のまま', () => {
      const kept = { userKey: 'syn-user-1' };
      const rooms = [{ userKey: 'syn-caster-9' }, kept];
      const result = excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9');
      expect(result[0]).toBe(kept);
    });
  });

  describe('前後空白の扱い', () => {
    it('broadcasterUid の前後空白は trim される', () => {
      const rooms = [{ userKey: 'syn-caster-9' }, { userKey: 'syn-user-1' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, '  syn-caster-9  ')).toEqual([
        { userKey: 'syn-user-1' },
      ]);
      expect(excludeBroadcasterFromRankedRooms(rooms, '\t syn-caster-9 \n')).toEqual([
        { userKey: 'syn-user-1' },
      ]);
    });

    it('userKey の前後空白は trim される', () => {
      const rooms = [
        { userKey: '  syn-caster-9  ' },
        { userKey: '\tsyn-caster-9\n' },
        { userKey: 'syn-user-1' },
      ];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([
        { userKey: 'syn-user-1' },
      ]);
    });

    it('userKey の前後の全角空白は trim される', () => {
      const rooms = [{ userKey: '　syn-caster-9　' }, { userKey: 'syn-user-1' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([
        { userKey: 'syn-user-1' },
      ]);
    });

    it('broadcasterUid の前後の全角空白は trim される', () => {
      const rooms = [{ userKey: 'syn-caster-9' }, { userKey: 'syn-user-1' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, '　syn-caster-9　')).toEqual([
        { userKey: 'syn-user-1' },
      ]);
    });

    it('中間の空白は除去されない', () => {
      const rooms = [{ userKey: 'syn caster 9' }, { userKey: 'syn-caster-9' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn caster 9')).toEqual([
        { userKey: 'syn-caster-9' },
      ]);
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syncaster9')).toEqual(rooms);
    });
  });

  describe('userKey の型・欠け・null 要素', () => {
    it('userKey が数値型のとき文字列化して比較する', () => {
      const rooms = [{ userKey: 42 }, { userKey: '42' }, { userKey: 43 }];
      expect(excludeBroadcasterFromRankedRooms(rooms, '42')).toEqual([{ userKey: 43 }]);
    });

    it('broadcasterUid が数値型のとき文字列化して比較する', () => {
      const rooms = [{ userKey: '42' }, { userKey: 42 }, { userKey: '43' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 42)).toEqual([{ userKey: '43' }]);
    });

    it('broadcasterUid が 0 のとき文字列 "0" として扱い空扱いしない', () => {
      const rooms = [{ userKey: 0 }, { userKey: '0' }, { userKey: 'syn-user-1' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 0)).toEqual([
        { userKey: 'syn-user-1' },
      ]);
      expect(excludeBroadcasterFromRankedRooms(rooms, '0')).toEqual([
        { userKey: 'syn-user-1' },
      ]);
    });

    it('userKey が欠けた room は残る', () => {
      const rooms = [{ label: 'syn-no-key' }, { userKey: 'syn-caster-9' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([
        { label: 'syn-no-key' },
      ]);
    });

    it('userKey が null / undefined / 空文字列の room は残る', () => {
      const rooms = [
        { userKey: null },
        { userKey: undefined },
        { userKey: '' },
        { userKey: '   ' },
        { userKey: 'syn-caster-9' },
      ];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([
        { userKey: null },
        { userKey: undefined },
        { userKey: '' },
        { userKey: '   ' },
      ]);
    });

    it('null 要素・undefined 要素は残る', () => {
      const rooms = [null, undefined, { userKey: 'syn-caster-9' }, { userKey: 'syn-user-1' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([
        null,
        undefined,
        { userKey: 'syn-user-1' },
      ]);
    });

    it('プリミティブ要素は userKey を持たないものとして残る', () => {
      const rooms = ['syn-caster-9', 42, true, { userKey: 'syn-caster-9' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual([
        'syn-caster-9',
        42,
        true,
      ]);
    });

    it('userKey が真偽値のとき文字列化して比較する', () => {
      const rooms = [{ userKey: false }, { userKey: 'syn-user-1' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, false)).toEqual([
        { userKey: 'syn-user-1' },
      ]);
      expect(excludeBroadcasterFromRankedRooms(rooms, 'false')).toEqual([
        { userKey: 'syn-user-1' },
      ]);
    });
  });

  describe('境界値・大小・完全一致', () => {
    it('大文字小文字は区別される', () => {
      const rooms = [{ userKey: 'Syn-Caster-9' }, { userKey: 'SYN-CASTER-9' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual(rooms);
    });

    it('前方一致や部分一致では除外しない', () => {
      const rooms = [
        { userKey: 'syn-caster-9-extra' },
        { userKey: 'syn-caster' },
        { userKey: 'x-syn-caster-9' },
      ];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual(rooms);
    });

    it('1文字の uid でも完全一致だけを除外する', () => {
      const rooms = [{ userKey: 'a' }, { userKey: 'aa' }, { userKey: 'b' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'a')).toEqual([
        { userKey: 'aa' },
        { userKey: 'b' },
      ]);
    });
  });

  describe('全角文字・絵文字', () => {
    it('全角文字列同士の完全一致は除外する', () => {
      const rooms = [
        { userKey: 'ｓｙｎ－ｃａｓｔｅｒ－９' },
        { userKey: 'syn-user-1' },
      ];
      expect(
        excludeBroadcasterFromRankedRooms(rooms, 'ｓｙｎ－ｃａｓｔｅｒ－９'),
      ).toEqual([{ userKey: 'syn-user-1' }]);
    });

    it('全角と半角は正規化されず別物として残る', () => {
      const rooms = [{ userKey: 'ｓｙｎ－ｃａｓｔｅｒ－９' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9')).toEqual(rooms);
    });

    it('日本語の userKey の完全一致は除外する', () => {
      const rooms = [{ userKey: '合成配信者あ' }, { userKey: '合成視聴者い' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, '合成配信者あ')).toEqual([
        { userKey: '合成視聴者い' },
      ]);
    });

    it('絵文字を含む userKey の完全一致は除外する', () => {
      const rooms = [
        { userKey: '😀syn-caster🎉' },
        { userKey: '😀syn-user🎉' },
        { userKey: 'syn-caster' },
      ];
      expect(excludeBroadcasterFromRankedRooms(rooms, '😀syn-caster🎉')).toEqual([
        { userKey: '😀syn-user🎉' },
        { userKey: 'syn-caster' },
      ]);
    });

    it('絵文字のみの uid でも完全一致だけを除外する', () => {
      const rooms = [{ userKey: '😀' }, { userKey: '😀😀' }, { userKey: '🎉' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, '😀')).toEqual([
        { userKey: '😀😀' },
        { userKey: '🎉' },
      ]);
    });
  });

  describe('巨大な値', () => {
    it('大量の rooms から該当だけを除外する', () => {
      const rooms = Array.from({ length: 10000 }, (_, i) => ({
        userKey: `syn-user-${i}`,
      }));
      rooms.push({ userKey: 'syn-caster-9' });
      rooms.push({ userKey: 'syn-caster-9' });
      const result = excludeBroadcasterFromRankedRooms(rooms, 'syn-caster-9');
      expect(result).toHaveLength(10000);
      expect(result.every((r) => r.userKey !== 'syn-caster-9')).toBe(true);
      expect(result[0].userKey).toBe('syn-user-0');
      expect(result[9999].userKey).toBe('syn-user-9999');
    });

    it('巨大な文字列の uid は一致しなければ何も除外しない', () => {
      const hugeUid = 'syn-'.repeat(2500);
      const rooms = [{ userKey: 'syn-user-1' }, { userKey: 'syn-caster-9' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, hugeUid)).toEqual(rooms);
    });

    it('巨大な文字列同士の完全一致は除外する', () => {
      const hugeUid = 'syn-x'.repeat(2000);
      const rooms = [{ userKey: hugeUid }, { userKey: 'syn-user-1' }];
      expect(excludeBroadcasterFromRankedRooms(rooms, hugeUid)).toEqual([
        { userKey: 'syn-user-1' },
      ]);
    });

    it('巨大な空白文字列の uid は空扱いでコピーを返す', () => {
      const rooms = [{ userKey: 'syn-caster-9' }];
      const result = excludeBroadcasterFromRankedRooms(rooms, ' '.repeat(10000));
      expect(result).toEqual(rooms);
      expect(result).not.toBe(rooms);
    });
  });
});