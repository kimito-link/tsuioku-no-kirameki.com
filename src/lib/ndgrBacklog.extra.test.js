import { describe, it, expect } from 'vitest';
import {
  mergeNdgrBacklogWithCap,
  shouldDeferNdgrFlushUntilLiveId,
} from './ndgrBacklog.js';

describe('mergeNdgrBacklogWithCap', () => {
  describe('並び順: incoming が先・existing が後', () => {
    it('incoming を先頭に、existing をその後に並べる', () => {
      const existing = ['old-1', 'old-2'];
      const incoming = ['new-1', 'new-2'];
      expect(mergeNdgrBacklogWithCap(existing, incoming, 10)).toEqual([
        'new-1',
        'new-2',
        'old-1',
        'old-2',
      ]);
    });

    it('incoming の内部順序と existing の内部順序を保つ', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-b', 'old-a'], ['new-b', 'new-a'], 10),
      ).toEqual(['new-b', 'new-a', 'old-b', 'old-a']);
    });

    it('重複した要素は除去せずそのまま残す', () => {
      expect(mergeNdgrBacklogWithCap(['dup', 'old-1'], ['dup'], 10)).toEqual([
        'dup',
        'dup',
        'old-1',
      ]);
    });

    it('オブジェクト要素は同一参照のまま並べる', () => {
      const oldItem = { id: 'item-old-1' };
      const newItem = { id: 'item-new-1' };
      const result = mergeNdgrBacklogWithCap([oldItem], [newItem], 10);
      expect(result).toEqual([{ id: 'item-new-1' }, { id: 'item-old-1' }]);
      expect(result[0]).toBe(newItem);
      expect(result[1]).toBe(oldItem);
    });

    it('数値・null・undefined・真偽値の要素もそのまま並べる', () => {
      expect(
        mergeNdgrBacklogWithCap([0, false, undefined], [1, null, ''], 10),
      ).toEqual([1, null, '', 0, false, undefined]);
    });
  });

  describe('空配列', () => {
    it('空配列どうしでは空配列を返す', () => {
      expect(mergeNdgrBacklogWithCap([], [], 5)).toEqual([]);
    });

    it('空配列どうしで cap が 0 でも空配列を返す', () => {
      expect(mergeNdgrBacklogWithCap([], [], 0)).toEqual([]);
    });

    it('incoming が空なら existing だけを返す', () => {
      expect(mergeNdgrBacklogWithCap(['old-1', 'old-2'], [], 10)).toEqual([
        'old-1',
        'old-2',
      ]);
    });

    it('existing が空なら incoming だけを返す', () => {
      expect(mergeNdgrBacklogWithCap([], ['new-1', 'new-2'], 10)).toEqual([
        'new-1',
        'new-2',
      ]);
    });
  });

  describe('cap の境界値: ちょうど / 超える / 未満', () => {
    it('連結後の長さが cap ちょうどなら全件返す', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1'], 3),
      ).toEqual(['new-1', 'old-1', 'old-2']);
    });

    it('連結後の長さが cap 未満なら全件返す', () => {
      expect(mergeNdgrBacklogWithCap(['old-1'], ['new-1'], 10)).toEqual([
        'new-1',
        'old-1',
      ]);
    });

    it('連結後の長さが cap を 1 超えたら末尾の最も古い 1 件だけ落とす', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1'], 2),
      ).toEqual(['new-1', 'old-1']);
    });

    it('cap を大きく超えたら先頭から cap 件だけ残し、末尾側を落とす', () => {
      expect(
        mergeNdgrBacklogWithCap(
          ['old-1', 'old-2', 'old-3'],
          ['new-1', 'new-2'],
          2,
        ),
      ).toEqual(['new-1', 'new-2']);
    });

    it('cap が 1 なら incoming の先頭 1 件だけ残す', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], 1),
      ).toEqual(['new-1']);
    });

    it('cap が 1 で incoming が空なら existing の先頭 1 件だけ残す', () => {
      expect(mergeNdgrBacklogWithCap(['old-1', 'old-2'], [], 1)).toEqual([
        'old-1',
      ]);
    });
  });

  describe('cap が 0 / 負数', () => {
    it('cap が 0 なら下限の 1 件まで切り詰める', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1'], 0),
      ).toEqual(['new-1']);
    });

    it('cap が -1 なら下限の 1 件まで切り詰める', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], -1),
      ).toEqual(['new-1']);
    });

    it('cap が大きな負数でも下限の 1 件まで切り詰める', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1'], -100),
      ).toEqual(['new-1']);
    });

    it('cap が -0.5 なら切り捨て後に下限の 1 件になる', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], -0.5),
      ).toEqual(['new-1']);
    });
  });

  describe('cap が小数', () => {
    it('cap が 2.9 なら 2 として扱う', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1'], 2.9),
      ).toEqual(['new-1', 'old-1']);
    });

    it('cap が 2.1 でも 2 として扱う', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1'], 2.1),
      ).toEqual(['new-1', 'old-1']);
    });

    it('cap が 2.0 なら 2 として扱う', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1'], 2.0),
      ).toEqual(['new-1', 'old-1']);
    });

    it('cap が 1.9 なら 1 として扱う', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], 1.9),
      ).toEqual(['new-1']);
    });

    it('cap が 0.9 なら切り捨てて 0 になり、下限の 1 として扱う', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], 0.9),
      ).toEqual(['new-1']);
    });
  });

  describe('cap が有限数でない / 数値でない場合（Number.isFinite が false → 1）', () => {
    it('cap が NaN なら 1 件だけ残す', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1'], Number.NaN),
      ).toEqual(['new-1']);
    });

    it('cap が Infinity なら 1 件だけ残す', () => {
      expect(
        mergeNdgrBacklogWithCap(
          ['old-1', 'old-2'],
          ['new-1'],
          Number.POSITIVE_INFINITY,
        ),
      ).toEqual(['new-1']);
    });

    it('cap が -Infinity なら 1 件だけ残す', () => {
      expect(
        mergeNdgrBacklogWithCap(
          ['old-1', 'old-2'],
          ['new-1'],
          Number.NEGATIVE_INFINITY,
        ),
      ).toEqual(['new-1']);
    });

    it("cap が文字列 '3' なら数値化せず 1 件だけ残す", () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1'], '3'),
      ).toEqual(['new-1']);
    });

    it("cap が文字列 '100' でも 1 件だけ残す", () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1', 'old-2'], ['new-1', 'new-2'], '100'),
      ).toEqual(['new-1']);
    });

    it("cap が空文字 '' なら 1 件だけ残す", () => {
      expect(mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], '')).toEqual(
        ['new-1'],
      );
    });

    it('cap が null なら 1 件だけ残す', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], null),
      ).toEqual(['new-1']);
    });

    it('cap が undefined なら 1 件だけ残す', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], undefined),
      ).toEqual(['new-1']);
    });

    it('cap が true なら 1 件だけ残す', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1', 'new-2'], true),
      ).toEqual(['new-1']);
    });
  });

  describe('巨大な cap / 巨大な入力', () => {
    it('cap が Number.MAX_SAFE_INTEGER なら全件返す', () => {
      expect(
        mergeNdgrBacklogWithCap(
          ['old-1', 'old-2'],
          ['new-1'],
          Number.MAX_SAFE_INTEGER,
        ),
      ).toEqual(['new-1', 'old-1', 'old-2']);
    });

    it('cap が Number.MAX_VALUE なら全件返す', () => {
      expect(
        mergeNdgrBacklogWithCap(['old-1'], ['new-1'], Number.MAX_VALUE),
      ).toEqual(['new-1', 'old-1']);
    });

    it('cap が 1e9 なら全件返す', () => {
      expect(mergeNdgrBacklogWithCap(['old-1'], ['new-1'], 1e9)).toEqual([
        'new-1',
        'old-1',
      ]);
    });

    it('要素が 1000 件あっても cap 件だけ先頭から残す', () => {
      const incoming = Array.from({ length: 1000 }, (_, i) => `new-${i}`);
      const result = mergeNdgrBacklogWithCap([], incoming, 3);
      expect(result).toEqual(['new-0', 'new-1', 'new-2']);
      expect(result).toHaveLength(3);
    });

    it('existing と incoming 合わせて巨大でも cap で末尾を落とす', () => {
      const existing = Array.from({ length: 500 }, (_, i) => `old-${i}`);
      const incoming = Array.from({ length: 500 }, (_, i) => `new-${i}`);
      const result = mergeNdgrBacklogWithCap(existing, incoming, 4);
      expect(result).toEqual(['new-0', 'new-1', 'new-2', 'new-3']);
    });
  });

  describe('元の配列を書き換えないこと', () => {
    it('切り詰めが発生しても existing と incoming を変更しない', () => {
      const existing = ['old-1', 'old-2'];
      const incoming = ['new-1', 'new-2'];
      mergeNdgrBacklogWithCap(existing, incoming, 1);
      expect(existing).toEqual(['old-1', 'old-2']);
      expect(incoming).toEqual(['new-1', 'new-2']);
    });

    it('全件返す場合でも existing と incoming を変更しない', () => {
      const existing = ['old-1'];
      const incoming = ['new-1'];
      mergeNdgrBacklogWithCap(existing, incoming, 10);
      expect(existing).toEqual(['old-1']);
      expect(incoming).toEqual(['new-1']);
    });

    it('戻り値は existing でも incoming でもない新しい配列である', () => {
      const existing = ['old-1'];
      const incoming = ['new-1'];
      const result = mergeNdgrBacklogWithCap(existing, incoming, 10);
      expect(result).not.toBe(existing);
      expect(result).not.toBe(incoming);
    });

    it('戻り値を変更しても元の配列には影響しない', () => {
      const existing = ['old-1'];
      const incoming = ['new-1'];
      const result = mergeNdgrBacklogWithCap(existing, incoming, 10);
      result.push('added-1');
      expect(existing).toEqual(['old-1']);
      expect(incoming).toEqual(['new-1']);
    });
  });

  describe('全角文字・絵文字を含む要素', () => {
    it('全角文字の要素をそのまま並べ、cap で切り詰める', () => {
      expect(
        mergeNdgrBacklogWithCap(['あいう', 'ＡＢＣ'], ['新規コメント'], 2),
      ).toEqual(['新規コメント', 'あいう']);
    });

    it('絵文字の要素をそのまま並べる', () => {
      expect(mergeNdgrBacklogWithCap(['😀🎉'], ['🚀'], 10)).toEqual([
        '🚀',
        '😀🎉',
      ]);
    });

    it('空文字の要素も 1 要素として数える', () => {
      expect(mergeNdgrBacklogWithCap([''], [''], 10)).toEqual(['', '']);
      expect(mergeNdgrBacklogWithCap(['old-1'], [''], 1)).toEqual(['']);
    });
  });

  describe('異常な入力', () => {
    it('existing が null なら TypeError を投げる', () => {
      expect(() => mergeNdgrBacklogWithCap(null, [], 5)).toThrow(TypeError);
    });

    it('existing が undefined なら TypeError を投げる', () => {
      expect(() => mergeNdgrBacklogWithCap(undefined, [], 5)).toThrow(
        TypeError,
      );
    });

    it('incoming が null なら TypeError を投げる', () => {
      expect(() => mergeNdgrBacklogWithCap([], null, 5)).toThrow(TypeError);
    });

    it('incoming が undefined なら TypeError を投げる', () => {
      expect(() => mergeNdgrBacklogWithCap([], undefined, 5)).toThrow(
        TypeError,
      );
    });

    it('incoming が数値なら TypeError を投げる', () => {
      expect(() => mergeNdgrBacklogWithCap([], 123, 5)).toThrow(TypeError);
    });

    it('文字列の incoming は文字ごとに展開される', () => {
      expect(mergeNdgrBacklogWithCap([], 'ab', 5)).toEqual(['a', 'b']);
    });

    it('文字列の existing は文字ごとに展開される', () => {
      expect(mergeNdgrBacklogWithCap('あい', [], 5)).toEqual(['あ', 'い']);
    });

    it('絵文字文字列の incoming はコードポイントごとに展開される', () => {
      expect(mergeNdgrBacklogWithCap([], '😀x', 5)).toEqual(['😀', 'x']);
    });
  });
});

describe('shouldDeferNdgrFlushUntilLiveId', () => {
  describe('recording / locationAllows / liveId の組み合わせ', () => {
    it.each([
      // [recording, locationAllows, liveId, expected]
      [true, true, '', true],
      [true, true, 'live-dummy-001', false],
      [false, true, '', false],
      [false, true, 'live-dummy-001', false],
      [true, false, '', false],
      [true, false, 'live-dummy-001', false],
      [false, false, '', false],
      [false, false, 'live-dummy-001', false],
    ])(
      'recording=%s, locationAllows=%s, liveId=%j → %s',
      (recording, locationAllows, liveId, expected) => {
        expect(
          shouldDeferNdgrFlushUntilLiveId({ recording, locationAllows, liveId }),
        ).toBe(expected);
      },
    );

    it('liveId が未指定なら（キー自体が無ければ）遅延する', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({ recording: true, locationAllows: true }),
      ).toBe(true);
    });

    it('liveId が前後の空白付きで実質空なら遅延する', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: '   ',
        }),
      ).toBe(true);
    });

    it('liveId が空白だけ（タブ・改行のみ）なら遅延する', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: ' \t\r\n ',
        }),
      ).toBe(true);
    });

    it('liveId が全角スペースだけなら trim で空になり遅延する', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: '　',
        }),
      ).toBe(true);
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: ' 　 ',
        }),
      ).toBe(true);
    });

    it('liveId の前後に空白があっても中身があれば遅延しない', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: '  live-dummy-001  ',
        }),
      ).toBe(false);
    });

    it('liveId が全角文字なら遅延しない', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: 'あ',
        }),
      ).toBe(false);
    });

    it('liveId が絵文字なら遅延しない', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: '🎥',
        }),
      ).toBe(false);
    });

    it("liveId が '0' なら空ではないので遅延しない", () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: '0',
        }),
      ).toBe(false);
    });
  });

  describe('liveId が null / undefined の場合', () => {
    it('liveId が null なら空として扱い遅延する', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: null,
        }),
      ).toBe(true);
    });

    it('liveId が undefined なら空として扱い遅延する', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: undefined,
        }),
      ).toBe(true);
    });

    it('liveId が null でも recording が false なら遅延しない', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: false,
          locationAllows: true,
          liveId: null,
        }),
      ).toBe(false);
    });

    it('liveId が undefined でも locationAllows が false なら遅延しない', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: false,
          liveId: undefined,
        }),
      ).toBe(false);
    });

    it('liveId が数値 0 なら falsy のため空として扱い遅延する', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: 0,
        }),
      ).toBe(true);
    });

    it('liveId が false なら空として扱い遅延する', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: false,
        }),
      ).toBe(true);
    });

    it('liveId が数値 123 なら文字列化されて空ではないので遅延しない', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: true,
          liveId: 123,
        }),
      ).toBe(false);
    });
  });

  describe('opts が null / undefined / 空の場合', () => {
    it('opts が null なら遅延しない', () => {
      expect(shouldDeferNdgrFlushUntilLiveId(null)).toBe(false);
    });

    it('opts が undefined なら遅延しない', () => {
      expect(shouldDeferNdgrFlushUntilLiveId(undefined)).toBe(false);
    });

    it('引数なしで呼ぶと遅延しない', () => {
      expect(shouldDeferNdgrFlushUntilLiveId()).toBe(false);
    });

    it('opts が空オブジェクトなら遅延しない', () => {
      expect(shouldDeferNdgrFlushUntilLiveId({})).toBe(false);
    });

    it('recording だけ true で locationAllows が無ければ遅延しない', () => {
      expect(shouldDeferNdgrFlushUntilLiveId({ recording: true })).toBe(false);
    });

    it('locationAllows だけ true で recording が無ければ遅延しない', () => {
      expect(shouldDeferNdgrFlushUntilLiveId({ locationAllows: true })).toBe(
        false,
      );
    });
  });

  describe('真偽値への変換', () => {
    it('recording と locationAllows が truthy な値なら true として扱う', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: 1,
          locationAllows: 'yes',
          liveId: '',
        }),
      ).toBe(true);
    });

    it('recording が 0 なら false として扱う', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: 0,
          locationAllows: true,
          liveId: '',
        }),
      ).toBe(false);
    });

    it("recording が空文字 '' なら false として扱う", () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: '',
          locationAllows: true,
          liveId: '',
        }),
      ).toBe(false);
    });

    it('locationAllows が null なら false として扱う', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: null,
          liveId: '',
        }),
      ).toBe(false);
    });

    it('locationAllows が undefined なら false として扱う', () => {
      expect(
        shouldDeferNdgrFlushUntilLiveId({
          recording: true,
          locationAllows: undefined,
          liveId: '',
        }),
      ).toBe(false);
    });
  });
});