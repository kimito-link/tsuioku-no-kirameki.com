import { describe, it, expect } from 'vitest';
import { entriesRelatedForStoryDetail } from './storyDetailRelatedEntries.js';

const entry = (userId, commentNo, text = '作り物のテキスト') => ({
  userId,
  commentNo,
  text,
});

describe('entriesRelatedForStoryDetail', () => {
  describe('基本動作と順序', () => {
    it('同一 userId の行だけを末尾（新しい順）から返し、順序を逆転する', () => {
      const all = [
        entry('user-alpha', '1'),
        entry('user-beta', '2'),
        entry('user-alpha', '3'),
        entry('user-alpha', '4'),
      ];

      const result = entriesRelatedForStoryDetail(all, entry('user-alpha', '99'));

      expect(result.map((r) => r.commentNo)).toEqual(['4', '3', '1']);
      expect(result).toEqual([all[3], all[2], all[0]]);
    });

    it('一致する行が無ければ空配列を返す', () => {
      const all = [entry('user-alpha', '1'), entry('user-beta', '2')];

      expect(entriesRelatedForStoryDetail(all, entry('user-gamma', '9'))).toEqual([]);
    });

    it('空配列からは空配列を返す', () => {
      expect(entriesRelatedForStoryDetail([], entry('user-alpha', '1'))).toEqual([]);
    });

    it('元のオブジェクトへの参照をそのまま返す（コピーしない）', () => {
      const target = entry('user-alpha', '1');
      const result = entriesRelatedForStoryDetail([target], { userId: 'user-alpha' });

      expect(result).toHaveLength(1);
      expect(result[0]).toBe(target);
    });
  });

  describe('focusEntry / userId が空・欠落の場合', () => {
    it('userId が空文字のとき空配列を返す', () => {
      const all = [entry('', '1'), entry('user-alpha', '2')];

      expect(entriesRelatedForStoryDetail(all, { userId: '' })).toEqual([]);
    });

    it('userId が空白だけ（半角スペース／タブ／改行）のとき空配列を返す', () => {
      const all = [entry('   ', '1'), entry('user-alpha', '2')];

      expect(entriesRelatedForStoryDetail(all, { userId: '   ' })).toEqual([]);
      expect(entriesRelatedForStoryDetail(all, { userId: '\t\n\r ' })).toEqual([]);
    });

    it('userId が全角スペースだけのときも trim されて空配列を返す', () => {
      const all = [entry('　', '1'), entry('user-alpha', '2')];

      expect(entriesRelatedForStoryDetail(all, { userId: '　' })).toEqual([]);
      expect(entriesRelatedForStoryDetail(all, { userId: ' 　 ' })).toEqual([]);
    });

    it('userId が null / undefined / 欠落のとき空配列を返す', () => {
      const all = [entry('user-alpha', '1')];

      expect(entriesRelatedForStoryDetail(all, { userId: null })).toEqual([]);
      expect(entriesRelatedForStoryDetail(all, { userId: undefined })).toEqual([]);
      expect(entriesRelatedForStoryDetail(all, {})).toEqual([]);
    });

    it('userId が falsy な 0 / false のとき空配列を返す', () => {
      const all = [entry('0', '1'), entry('false', '2')];

      expect(entriesRelatedForStoryDetail(all, { userId: 0 })).toEqual([]);
      expect(entriesRelatedForStoryDetail(all, { userId: false })).toEqual([]);
    });

    it('focusEntry 自体が null / undefined のとき空配列を返す', () => {
      const all = [entry('user-alpha', '1')];

      expect(entriesRelatedForStoryDetail(all, null)).toEqual([]);
      expect(entriesRelatedForStoryDetail(all, undefined)).toEqual([]);
    });

    it('userId が無い行どうしを同じ人とみなさない', () => {
      const all = [
        { commentNo: '1', text: '作り物のテキスト1' },
        { userId: null, commentNo: '2', text: '作り物のテキスト2' },
        { userId: undefined, commentNo: '3', text: '作り物のテキスト3' },
        { userId: '', commentNo: '4', text: '作り物のテキスト4' },
        { userId: '   ', commentNo: '5', text: '作り物のテキスト5' },
      ];

      expect(entriesRelatedForStoryDetail(all, { userId: '' })).toEqual([]);
      expect(entriesRelatedForStoryDetail(all, { userId: null })).toEqual([]);
      expect(entriesRelatedForStoryDetail(all, {})).toEqual([]);
      // focus に userId がある場合も、userId の無い行は混ざらない
      expect(
        entriesRelatedForStoryDetail(
          [...all, entry('user-alpha', '6')],
          { userId: 'user-alpha' },
        ).map((r) => r.commentNo),
      ).toEqual(['6']);
    });
  });

  describe('userId の前後空白の同一視', () => {
    it('focusEntry 側の前後空白を無視して照合する', () => {
      const all = [entry('user-alpha', '1'), entry('user-alpha', '2')];

      expect(
        entriesRelatedForStoryDetail(all, { userId: '  user-alpha  ' }).map((r) => r.commentNo),
      ).toEqual(['2', '1']);
      expect(
        entriesRelatedForStoryDetail(all, { userId: '\tuser-alpha\n' }).map((r) => r.commentNo),
      ).toEqual(['2', '1']);
      expect(
        entriesRelatedForStoryDetail(all, { userId: '　user-alpha　' }).map((r) => r.commentNo),
      ).toEqual(['2', '1']);
    });

    it('行側の前後空白を無視して照合する', () => {
      const all = [
        entry(' user-alpha ', '1'),
        entry('\tuser-alpha', '2'),
        entry('user-alpha　', '3'),
        entry('user-alpha-x', '4'),
      ];

      expect(
        entriesRelatedForStoryDetail(all, { userId: 'user-alpha' }).map((r) => r.commentNo),
      ).toEqual(['3', '2', '1']);
    });

    it('中間の空白は除去されず、異なる userId として扱う', () => {
      const all = [entry('user alpha', '1'), entry('user  alpha', '2'), entry('useralpha', '3')];

      expect(
        entriesRelatedForStoryDetail(all, { userId: 'user alpha' }).map((r) => r.commentNo),
      ).toEqual(['1']);
    });

    it('大文字小文字は同一視しない', () => {
      const all = [entry('User-Alpha', '1'), entry('USER-ALPHA', '2'), entry('user-alpha', '3')];

      expect(
        entriesRelatedForStoryDetail(all, { userId: 'user-alpha' }).map((r) => r.commentNo),
      ).toEqual(['3']);
    });
  });

  describe('limit の境界値', () => {
    const seven = () => [
      entry('user-alpha', '1'),
      entry('user-alpha', '2'),
      entry('user-alpha', '3'),
      entry('user-alpha', '4'),
      entry('user-alpha', '5'),
      entry('user-alpha', '6'),
      entry('user-alpha', '7'),
    ];
    const focus = { userId: 'user-alpha' };

    it('未指定（opts 省略 / 空オブジェクト / undefined）のとき既定の 5 件を返す', () => {
      expect(entriesRelatedForStoryDetail(seven(), focus).map((r) => r.commentNo)).toEqual([
        '7', '6', '5', '4', '3',
      ]);
      expect(entriesRelatedForStoryDetail(seven(), focus, {}).map((r) => r.commentNo)).toEqual([
        '7', '6', '5', '4', '3',
      ]);
      expect(
        entriesRelatedForStoryDetail(seven(), focus, { limit: undefined }).map((r) => r.commentNo),
      ).toEqual(['7', '6', '5', '4', '3']);
    });

    it('limit が 0 / 負数 / NaN / null / 空文字 / 数値でない文字列のとき既定の 5 件になる', () => {
      const expected = ['7', '6', '5', '4', '3'];

      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 0 }).map((r) => r.commentNo)).toEqual(expected);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: -1 }).map((r) => r.commentNo)).toEqual(expected);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: -100 }).map((r) => r.commentNo)).toEqual(expected);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: NaN }).map((r) => r.commentNo)).toEqual(expected);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: null }).map((r) => r.commentNo)).toEqual(expected);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: '' }).map((r) => r.commentNo)).toEqual(expected);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 'abc' }).map((r) => r.commentNo)).toEqual(expected);
    });

    it('limit が 1 のとき最新 1 件だけを返す', () => {
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 1 }).map((r) => r.commentNo)).toEqual(['7']);
    });

    it('limit が一致件数と等しい／より大きいとき全件を新しい順に返す', () => {
      const expected = ['7', '6', '5', '4', '3', '2', '1'];

      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 7 }).map((r) => r.commentNo)).toEqual(expected);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 100 }).map((r) => r.commentNo)).toEqual(expected);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: Infinity }).map((r) => r.commentNo)).toEqual(expected);
    });

    it('limit が文字列数値のとき数値として扱う', () => {
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: '3' }).map((r) => r.commentNo)).toEqual([
        '7', '6', '5',
      ]);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: ' 2 ' }).map((r) => r.commentNo)).toEqual([
        '7', '6',
      ]);
      // 文字列の '0' は 0 と同じく既定の 5 件になる
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: '0' }).map((r) => r.commentNo)).toEqual([
        '7', '6', '5', '4', '3',
      ]);
    });

    it('limit が小数のとき slice の整数化により切り捨て方向で扱われる（2.5 / 2.9 は 2 件）', () => {
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 2.5 }).map((r) => r.commentNo)).toEqual([
        '7', '6',
      ]);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 2.9 }).map((r) => r.commentNo)).toEqual([
        '7', '6',
      ]);
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 1.1 }).map((r) => r.commentNo)).toEqual(['7']);
    });

    it('limit が 0.5 のとき slice(-0.5) が全件側に倒れ、一致する全件を返す', () => {
      expect(entriesRelatedForStoryDetail(seven(), focus, { limit: 0.5 }).map((r) => r.commentNo)).toEqual([
        '7', '6', '5', '4', '3', '2', '1',
      ]);
    });

    it('limit は一致した行に対してだけ効き、他ユーザーの行は数えない', () => {
      const all = [
        entry('user-alpha', '1'),
        entry('user-beta', '2'),
        entry('user-alpha', '3'),
        entry('user-beta', '4'),
        entry('user-alpha', '5'),
      ];

      expect(
        entriesRelatedForStoryDetail(all, focus, { limit: 2 }).map((r) => r.commentNo),
      ).toEqual(['5', '3']);
    });
  });

  describe('allEntries の異常な入力', () => {
    const focus = { userId: 'user-alpha' };

    it('allEntries が null / undefined のとき空配列を返す', () => {
      expect(entriesRelatedForStoryDetail(null, focus)).toEqual([]);
      expect(entriesRelatedForStoryDetail(undefined, focus)).toEqual([]);
    });

    it('allEntries が配列でない値のとき空配列を返す', () => {
      expect(entriesRelatedForStoryDetail('user-alpha', focus)).toEqual([]);
      expect(entriesRelatedForStoryDetail(123, focus)).toEqual([]);
      expect(entriesRelatedForStoryDetail(true, focus)).toEqual([]);
      expect(entriesRelatedForStoryDetail({ userId: 'user-alpha', commentNo: '1' }, focus)).toEqual([]);
    });

    it('null / undefined / プリミティブな要素を含んでも落とさず、それらを除外する', () => {
      const all = [
        null,
        entry('user-alpha', '1'),
        undefined,
        null,
        'user-alpha',
        42,
        entry('user-alpha', '2'),
      ];

      expect(entriesRelatedForStoryDetail(all, focus).map((r) => r.commentNo)).toEqual(['2', '1']);
    });

    it('userId を持たないオブジェクト要素は除外する', () => {
      const all = [{}, { commentNo: '1' }, { userId: null, commentNo: '2' }, entry('user-alpha', '3')];

      expect(entriesRelatedForStoryDetail(all, focus).map((r) => r.commentNo)).toEqual(['3']);
    });
  });

  describe('元の配列を書き換えないこと', () => {
    it('入力配列の順序・内容を変更せず、返り値は別の配列になる', () => {
      const all = [
        entry('user-alpha', '1'),
        entry('user-beta', '2'),
        entry('user-alpha', '3'),
      ];
      const before = all.map((r) => ({ ...r }));

      const result = entriesRelatedForStoryDetail(all, { userId: 'user-alpha' }, { limit: 5 });

      expect(result).not.toBe(all);
      expect(all).toEqual(before);
      expect(all.map((r) => r.commentNo)).toEqual(['1', '2', '3']);
    });

    it('凍結した入力配列でもエラーにならず結果を返す', () => {
      const all = Object.freeze([
        Object.freeze(entry('user-alpha', '1')),
        Object.freeze(entry('user-alpha', '2')),
      ]);

      expect(
        entriesRelatedForStoryDetail(all, { userId: 'user-alpha' }).map((r) => r.commentNo),
      ).toEqual(['2', '1']);
    });
  });

  describe('全角文字・絵文字・巨大な値', () => {
    it('全角文字の userId はそのまま完全一致で照合し、半角とは同一視しない', () => {
      const all = [
        entry('ｕｓｅｒ－α', '1'),
        entry('user-α', '2'),
        entry('ｕｓｅｒ－α', '3'),
      ];

      expect(
        entriesRelatedForStoryDetail(all, { userId: 'ｕｓｅｒ－α' }).map((r) => r.commentNo),
      ).toEqual(['3', '1']);
    });

    it('全角日本語の userId を照合できる', () => {
      const all = [
        entry('作り物ユーザー甲', '1'),
        entry('作り物ユーザー乙', '2'),
        entry('作り物ユーザー甲', '3'),
      ];

      expect(
        entriesRelatedForStoryDetail(all, { userId: '作り物ユーザー甲' }).map((r) => r.commentNo),
      ).toEqual(['3', '1']);
    });

    it('絵文字を含む userId はそのまま照合し、絵文字違いは別ユーザーとして扱う', () => {
      const all = [
        entry('user-😀', '1'),
        entry('user-😃', '2'),
        entry('user-😀', '3'),
        entry('😀', '4'),
      ];

      expect(
        entriesRelatedForStoryDetail(all, { userId: 'user-😀' }).map((r) => r.commentNo),
      ).toEqual(['3', '1']);
      expect(
        entriesRelatedForStoryDetail(all, { userId: '😀' }).map((r) => r.commentNo),
      ).toEqual(['4']);
    });

    it('サロゲートペアや ZWJ を含む userId でも壊れず完全一致で照合する', () => {
      const id = 'user-👨‍👩‍👧-𐮷';
      const all = [entry(id, '1'), entry('user-👨‍👩‍👧', '2'), entry(id, '3')];

      expect(entriesRelatedForStoryDetail(all, { userId: id }).map((r) => r.commentNo)).toEqual([
        '3', '1',
      ]);
    });

    it('非常に長い userId（10000文字）でも照合できる', () => {
      const longId = `user-${'a'.repeat(10000)}`;
      const all = [entry(longId, '1'), entry(`${longId}x`, '2'), entry(longId, '3')];

      expect(entriesRelatedForStoryDetail(all, { userId: longId }).map((r) => r.commentNo)).toEqual([
        '3', '1',
      ]);
      expect(entriesRelatedForStoryDetail(all, { userId: ` ${longId} ` }).map((r) => r.commentNo)).toEqual([
        '3', '1',
      ]);
    });

    it('大量の行（1000件）からでも末尾 limit 件を新しい順に返す', () => {
      const all = [];
      for (let i = 1; i <= 1000; i += 1) {
        all.push(entry(i % 2 === 0 ? 'user-alpha' : 'user-beta', String(i)));
      }

      const result = entriesRelatedForStoryDetail(all, { userId: 'user-alpha' }, { limit: 3 });

      expect(result.map((r) => r.commentNo)).toEqual(['1000', '998', '996']);
      expect(all).toHaveLength(1000);
      expect(all[0].commentNo).toBe('1');
      expect(all[999].commentNo).toBe('1000');
    });

    it('巨大な limit を指定しても一致件数を超えて返さない', () => {
      const all = [entry('user-alpha', '1'), entry('user-alpha', '2')];

      expect(
        entriesRelatedForStoryDetail(all, { userId: 'user-alpha' }, { limit: Number.MAX_SAFE_INTEGER })
          .map((r) => r.commentNo),
      ).toEqual(['2', '1']);
    });

    it('text や commentNo が欠落した行も userId が合えば返す', () => {
      const all = [
        { userId: 'user-alpha' },
        { userId: 'user-alpha', commentNo: '2' },
        { userId: 'user-alpha', text: '作り物のテキスト' },
      ];

      const result = entriesRelatedForStoryDetail(all, { userId: 'user-alpha' });

      expect(result).toEqual([all[2], all[1], all[0]]);
    });

    it('数値風の userId は文字列として照合する', () => {
      const all = [entry('123', '1'), entry('0123', '2'), entry('123', '3')];

      expect(
        entriesRelatedForStoryDetail(all, { userId: '123' }).map((r) => r.commentNo),
      ).toEqual(['3', '1']);
      expect(
        entriesRelatedForStoryDetail(all, { userId: 123 }).map((r) => r.commentNo),
      ).toEqual(['3', '1']);
    });
  });
});