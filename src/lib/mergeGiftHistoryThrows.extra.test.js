import { describe, it, expect } from 'vitest';
import { aggregateGiftHistoryThrows } from './mergeGiftHistoryThrows.js';

describe('aggregateGiftHistoryThrows', () => {
  describe('incoming が配列でない・空の場合', () => {
    it('null は空結果を返す', () => {
      expect(aggregateGiftHistoryThrows(null, 123)).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('undefined は空結果を返す', () => {
      expect(aggregateGiftHistoryThrows(undefined, 123)).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('引数なしは空結果を返す', () => {
      expect(aggregateGiftHistoryThrows()).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('空配列は空結果を返す', () => {
      expect(aggregateGiftHistoryThrows([], 123)).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('文字列は配列ではないので空結果を返す', () => {
      expect(aggregateGiftHistoryThrows('仮名A', 123)).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('数値は配列ではないので空結果を返す', () => {
      expect(aggregateGiftHistoryThrows(123, 123)).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('通常のオブジェクトは配列ではないので空結果を返す', () => {
      expect(
        aggregateGiftHistoryThrows({ senderName: '仮名A', points: 10 }, 123),
      ).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('真偽値は配列ではないので空結果を返す', () => {
      expect(aggregateGiftHistoryThrows(true, 123)).toEqual({
        next: [],
        storageTouched: false,
      });
    });
  });

  describe('無効な行だけの場合', () => {
    it('null / undefined / プリミティブ要素は捨てられる', () => {
      expect(
        aggregateGiftHistoryThrows([null, undefined, 0, '仮名A', true], 123),
      ).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('senderName が空文字の行は捨てられる', () => {
      expect(
        aggregateGiftHistoryThrows([{ senderName: '', points: 10 }], 123),
      ).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('senderName が空白だけの行は捨てられる', () => {
      expect(
        aggregateGiftHistoryThrows(
          [
            { senderName: '   ', points: 10 },
            { senderName: '\t\n ', points: 20 },
            { senderName: '　', points: 30 },
          ],
          123,
        ),
      ).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('senderName が欠けている行は捨てられる', () => {
      expect(
        aggregateGiftHistoryThrows([{ points: 10 }, {}, { senderName: null }, { senderName: undefined }], 123),
      ).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('senderName が 0 / false の行は捨てられる', () => {
      expect(
        aggregateGiftHistoryThrows(
          [
            { senderName: 0, points: 10 },
            { senderName: false, points: 10 },
          ],
          123,
        ),
      ).toEqual({
        next: [],
        storageTouched: false,
      });
    });

    it('有効な行が 1 つも無ければ storageTouched は false のまま', () => {
      const result = aggregateGiftHistoryThrows(
        [null, { senderName: '  ' }, { senderName: '' }],
        999,
      );
      expect(result.next).toEqual([]);
      expect(result.storageTouched).toBe(false);
    });
  });

  describe('基本集約と提示された例', () => {
    it('提示例どおりに集約する', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: ' 仮名A ', points: '10.9', senderAvatarUrl: '' },
          { senderName: '仮名A', points: -5, senderAvatarUrl: 'https://example.invalid/a.png' },
          { senderName: '  ' },
          null,
          { senderName: '仮名B', points: NaN },
        ],
        123,
      );

      expect(result.storageTouched).toBe(true);
      expect(result.next).toHaveLength(2);

      expect(result.next[0]).toEqual({
        userId: '__anon_仮名A',
        nickname: '仮名A',
        throwCount: 2,
        totalPoints: 10,
        capturedAt: 123,
        avatarUrl: 'https://example.invalid/a.png',
      });

      expect(result.next[1]).toEqual({
        userId: '__anon_仮名B',
        nickname: '仮名B',
        throwCount: 1,
        totalPoints: 0,
        capturedAt: 123,
      });
      expect('avatarUrl' in result.next[1]).toBe(false);
    });

    it('単一の有効な行は 1 件になり storageTouched が true になる', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: '仮名C', points: 5 }],
        1000,
      );
      expect(result).toEqual({
        next: [
          {
            userId: '__anon_仮名C',
            nickname: '仮名C',
            throwCount: 1,
            totalPoints: 5,
            capturedAt: 1000,
          },
        ],
        storageTouched: true,
      });
    });

    it('出てきた順を保持する', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名B', points: 1 },
          { senderName: '仮名A', points: 1 },
          { senderName: '仮名B', points: 1 },
          { senderName: '仮名D', points: 1 },
          { senderName: '仮名A', points: 1 },
        ],
        42,
      );
      expect(result.next.map((x) => x.nickname)).toEqual(['仮名B', '仮名A', '仮名D']);
      expect(result.next.map((x) => x.throwCount)).toEqual([2, 2, 1]);
    });

    it('前後の空白は trim され、内部の空白は保持される', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: '  仮名 A B  ', points: 3 }],
        7,
      );
      expect(result.next[0].nickname).toBe('仮名 A B');
      expect(result.next[0].userId).toBe('__anon_仮名 A B');
    });

    it('trim 後に同じになる名前は同一人物として集約される', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 1 },
          { senderName: ' 仮名A ', points: 2 },
          { senderName: '\t仮名A\n', points: 3 },
        ],
        7,
      );
      expect(result.next).toHaveLength(1);
      expect(result.next[0].throwCount).toBe(3);
      expect(result.next[0].totalPoints).toBe(6);
    });

    it('大文字小文字が異なる名前は別人物として扱われる', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: 'kameiA', points: 1 },
          { senderName: 'KAMEIA', points: 1 },
        ],
        7,
      );
      expect(result.next).toHaveLength(2);
    });

    it('itemName / time / thumbnailUrl など他のフィールドは出力に含まれない', () => {
      const result = aggregateGiftHistoryThrows(
        [
          {
            senderName: '仮名E',
            points: 10,
            itemName: '架空アイテム',
            time: '12:34',
            thumbnailUrl: 'https://example.invalid/thumb.png',
          },
        ],
        55,
      );
      expect(Object.keys(result.next[0]).sort()).toEqual(
        ['capturedAt', 'nickname', 'throwCount', 'totalPoints', 'userId'].sort(),
      );
    });
  });

  describe('points の境界値と異常値', () => {
    it('小数 points は floor される', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 10.9 },
          { senderName: '仮名A', points: 0.9 },
          { senderName: '仮名A', points: 1.1 },
        ],
        1,
      );
      expect(result.next[0].totalPoints).toBe(11);
      expect(result.next[0].throwCount).toBe(3);
    });

    it('文字列の数値 points は Number 化して floor される', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: '仮名A', points: '10.9' }],
        1,
      );
      expect(result.next[0].totalPoints).toBe(10);
    });

    it('負の points は 0 として扱われるが throwCount は数える', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: -5 },
          { senderName: '仮名A', points: -0.1 },
        ],
        1,
      );
      expect(result.next[0].totalPoints).toBe(0);
      expect(result.next[0].throwCount).toBe(2);
    });

    it('NaN / abc / Infinity / -Infinity は 0 として扱われる', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: NaN },
          { senderName: '仮名A', points: 'abc' },
          { senderName: '仮名A', points: Infinity },
          { senderName: '仮名A', points: -Infinity },
        ],
        1,
      );
      expect(result.next[0].totalPoints).toBe(0);
      expect(result.next[0].throwCount).toBe(4);
    });

    it('points が欠落 / null / 空文字の場合は 0 になる', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A' },
          { senderName: '仮名A', points: null },
          { senderName: '仮名A', points: undefined },
          { senderName: '仮名A', points: '' },
        ],
        1,
      );
      expect(result.next[0].totalPoints).toBe(0);
      expect(result.next[0].throwCount).toBe(4);
    });

    it('points が 0 の場合は totalPoints は 0 のまま', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: '仮名A', points: 0 }],
        1,
      );
      expect(result.next[0].totalPoints).toBe(0);
    });

    it('巨大な points でも floor して加算される', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 1e15 },
          { senderName: '仮名A', points: '2000000000000000' },
        ],
        1,
      );
      expect(result.next[0].totalPoints).toBe(3000000000000000);
    });

    it('Number.MAX_SAFE_INTEGER の points を保持する', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: '仮名A', points: Number.MAX_SAFE_INTEGER }],
        1,
      );
      expect(result.next[0].totalPoints).toBe(Number.MAX_SAFE_INTEGER);
    });

    it('真偽値の points は Number 化される（true は 1）', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: true },
          { senderName: '仮名A', points: false },
        ],
        1,
      );
      expect(result.next[0].totalPoints).toBe(1);
    });
  });

  describe('senderAvatarUrl の扱い', () => {
    it('空でない avatar は保持され trim される', () => {
      const result = aggregateGiftHistoryThrows(
        [
          {
            senderName: '仮名A',
            points: 1,
            senderAvatarUrl: '  https://example.invalid/x.png  ',
          },
        ],
        1,
      );
      expect(result.next[0].avatarUrl).toBe('https://example.invalid/x.png');
    });

    it('後の非空 avatar で上書きされる', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 1, senderAvatarUrl: 'https://example.invalid/first.png' },
          { senderName: '仮名A', points: 1, senderAvatarUrl: 'https://example.invalid/second.png' },
        ],
        1,
      );
      expect(result.next[0].avatarUrl).toBe('https://example.invalid/second.png');
    });

    it('後の空 avatar では上書きされない', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 1, senderAvatarUrl: 'https://example.invalid/first.png' },
          { senderName: '仮名A', points: 1, senderAvatarUrl: '' },
          { senderName: '仮名A', points: 1, senderAvatarUrl: '   ' },
          { senderName: '仮名A', points: 1 },
        ],
        1,
      );
      expect(result.next[0].avatarUrl).toBe('https://example.invalid/first.png');
    });

    it('最初が空で後から非空が来たら avatar が付く', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 1, senderAvatarUrl: '' },
          { senderName: '仮名A', points: 1, senderAvatarUrl: 'https://example.invalid/later.png' },
        ],
        1,
      );
      expect(result.next[0].avatarUrl).toBe('https://example.invalid/later.png');
    });

    it('最後まで空なら avatarUrl キー自体を持たない', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 1, senderAvatarUrl: '' },
          { senderName: '仮名A', points: 1, senderAvatarUrl: '  ' },
          { senderName: '仮名A', points: 1, senderAvatarUrl: null },
          { senderName: '仮名A', points: 1 },
        ],
        1,
      );
      expect('avatarUrl' in result.next[0]).toBe(false);
      expect(result.next[0].avatarUrl).toBeUndefined();
      expect(Object.prototype.hasOwnProperty.call(result.next[0], 'avatarUrl')).toBe(false);
    });

    it('人物ごとに avatar の有無は独立している', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 1, senderAvatarUrl: 'https://example.invalid/a.png' },
          { senderName: '仮名B', points: 1 },
        ],
        1,
      );
      expect('avatarUrl' in result.next[0]).toBe(true);
      expect('avatarUrl' in result.next[1]).toBe(false);
    });
  });

  describe('capturedAt', () => {
    it('capturedAt は渡された now がそのまま使われる', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: '仮名A', points: 1 }],
        1700000000000,
      );
      expect(result.next[0].capturedAt).toBe(1700000000000);
    });

    it('集約された entry の capturedAt は最初に作ったときの now で統一される', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '仮名A', points: 1 },
          { senderName: '仮名A', points: 2 },
        ],
        123,
      );
      expect(result.next).toHaveLength(1);
      expect(result.next[0].capturedAt).toBe(123);
    });

    it('now が 0 でもそのまま保持される', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: '仮名A', points: 1 }],
        0,
      );
      expect(result.next[0].capturedAt).toBe(0);
    });
  });

  describe('senderName の型強制', () => {
    it('数値の senderName は文字列化される', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: 123, points: 5 }],
        9,
      );
      expect(result.next[0].nickname).toBe('123');
      expect(result.next[0].userId).toBe('__anon_123');
    });

    it('数値と文字列で同じ表記になる名前は集約される', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: 123, points: 1 },
          { senderName: '123', points: 2 },
        ],
        9,
      );
      expect(result.next).toHaveLength(1);
      expect(result.next[0].throwCount).toBe(2);
      expect(result.next[0].totalPoints).toBe(3);
    });
  });

  describe('全角文字・絵文字・長い名前', () => {
    it('全角文字の名前もそのままキーになる', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: 'カメイＡＢＣ１２３', points: 10 },
          { senderName: 'カメイＡＢＣ１２３', points: 20 },
        ],
        321,
      );
      expect(result.next).toHaveLength(1);
      expect(result.next[0].nickname).toBe('カメイＡＢＣ１２３');
      expect(result.next[0].userId).toBe('__anon_カメイＡＢＣ１２３');
      expect(result.next[0].throwCount).toBe(2);
      expect(result.next[0].totalPoints).toBe(30);
    });

    it('全角と半角は別人物として扱われる', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: 'ABC', points: 1 },
          { senderName: 'ＡＢＣ', points: 1 },
        ],
        1,
      );
      expect(result.next).toHaveLength(2);
    });

    it('絵文字を含む名前もそのままキーになる', () => {
      const result = aggregateGiftHistoryThrows(
        [
          { senderName: '🎁仮名✨', points: 7 },
          { senderName: '🎁仮名✨', points: 3 },
        ],
        88,
      );
      expect(result.next).toHaveLength(1);
      expect(result.next[0].nickname).toBe('🎁仮名✨');
      expect(result.next[0].userId).toBe('__anon_🎁仮名✨');
      expect(result.next[0].totalPoints).toBe(10);
    });

    it('絵文字だけの名前も有効である', () => {
      const result = aggregateGiftHistoryThrows(
        [{ senderName: '🎉🎉', points: 1 }],
        88,
      );
      expect(result.next[0].nickname).toBe('🎉🎉');
      expect(result.next[0].userId).toBe('__anon_🎉🎉');
    });

    it('非常に長い名前もそのまま保持される', () => {
      const longName = '仮'.repeat(1000);
      const result = aggregateGiftHistoryThrows(
        [{ senderName: longName, points: 1 }],
        1,
      );
      expect(result.next[0].nickname).toBe(longName);
      expect(result.next[0].userId).toBe(`__anon_${longName}`);
    });

    it('大量の行でも集約される', () => {
      const incoming = Array.from({ length: 1000 }, () => ({
        senderName: '仮名大量',
        points: 2,
      }));
      const result = aggregateGiftHistoryThrows(incoming, 5);
      expect(result.next).toHaveLength(1);
      expect(result.next[0].throwCount).toBe(1000);
      expect(result.next[0].totalPoints).toBe(2000);
    });
  });

  describe('冪等性', () => {
    it('同じ入力を 2 回渡しても結果が倍にならない', () => {
      const incoming = [
        { senderName: '仮名A', points: 10, senderAvatarUrl: 'https://example.invalid/a.png' },
        { senderName: '仮名A', points: 5 },
        { senderName: '仮名B', points: 3 },
      ];
      const first = aggregateGiftHistoryThrows(incoming, 123);
      const second = aggregateGiftHistoryThrows(incoming, 123);
      expect(second).toEqual(first);
      expect(second.next[0].throwCount).toBe(2);
      expect(second.next[0].totalPoints).toBe(15);
      expect(second.next[1].throwCount).toBe(1);
    });

    it('入力配列や要素を変更しない', () => {
      const item = { senderName: ' 仮名A ', points: 10.9, senderAvatarUrl: '' };
      const incoming = [item];
      const snapshot = JSON.stringify(incoming);
      aggregateGiftHistoryThrows(incoming, 123);
      expect(JSON.stringify(incoming)).toBe(snapshot);
      expect(item).toEqual({ senderName: ' 仮名A ', points: 10.9, senderAvatarUrl: '' });
    });

    it('毎回新しい配列と新しいオブジェクトを返す', () => {
      const incoming = [{ senderName: '仮名A', points: 1 }];
      const a = aggregateGiftHistoryThrows(incoming, 1);
      const b = aggregateGiftHistoryThrows(incoming, 1);
      expect(a.next).not.toBe(b.next);
      expect(a.next[0]).not.toBe(b.next[0]);
      expect(a).toEqual(b);
    });
  });
});