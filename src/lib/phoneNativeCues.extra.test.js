import { describe, it, expect } from 'vitest';
import { pickNewGiftsForNotice, giftNoticeText } from './phoneNativeCues.js';

const gift = (over = {}) => ({
  kind: 'gift',
  userId: 'fake-user-1',
  name: '作り物の名前',
  itemName: '作り物アイテム',
  point: 100,
  at: 1000,
  ...over,
});

describe('pickNewGiftsForNotice', () => {
  describe('異常な引数・空入力', () => {
    it('引数が null の場合は空の結果と空の Set を返す', () => {
      const r = pickNewGiftsForNotice(null);
      expect(r.gifts).toEqual([]);
      expect(r.seen).toBeInstanceOf(Set);
      expect(r.seen.size).toBe(0);
    });

    it('引数が undefined の場合は空の結果と空の Set を返す', () => {
      const r = pickNewGiftsForNotice(undefined);
      expect(r.gifts).toEqual([]);
      expect(r.seen).toBeInstanceOf(Set);
      expect(r.seen.size).toBe(0);
    });

    it('引数が空オブジェクトの場合は空の結果を返す', () => {
      const r = pickNewGiftsForNotice({});
      expect(r.gifts).toEqual([]);
      expect(r.seen.size).toBe(0);
    });

    it('rows が配列でない場合は無視する', () => {
      for (const rows of [null, undefined, 'gift', 123, true, {}]) {
        const r = pickNewGiftsForNotice({ rows, seen: new Set() });
        expect(r.gifts).toEqual([]);
        expect(r.seen.size).toBe(0);
      }
    });

    it('rows が空配列の場合は既存 seen をコピーして返す', () => {
      const seen = new Set(['g:old:1:作り物:10']);
      const r = pickNewGiftsForNotice({ rows: [], seen });
      expect(r.gifts).toEqual([]);
      expect(r.seen).toEqual(new Set(['g:old:1:作り物:10']));
      expect(r.seen).not.toBe(seen);
    });

    it('rows 内の null / undefined / 文字列 / 数値は無視する', () => {
      const r = pickNewGiftsForNotice({
        rows: [null, undefined, 'gift', 0, false],
        seen: new Set(),
      });
      expect(r.gifts).toEqual([]);
      expect(r.seen.size).toBe(0);
    });
  });

  describe('初回 (first) の判定', () => {
    it('seen が null の初回はギフトを通知せず seen だけに登録する', () => {
      const r = pickNewGiftsForNotice({ rows: [gift()], seen: null });
      expect(r.gifts).toEqual([]);
      expect(r.seen.has('g:fake-user-1:1000:作り物アイテム:100')).toBe(true);
      expect(r.seen.size).toBe(1);
    });

    it('seen が undefined の初回はギフトを通知しない', () => {
      const r = pickNewGiftsForNotice({ rows: [gift()] });
      expect(r.gifts).toEqual([]);
      expect(r.seen.size).toBe(1);
    });

    it('seen が Set でない値 (配列・オブジェクト・文字列・数値) の場合は初回扱いになる', () => {
      for (const seen of [[], {}, 'set', 1, true]) {
        const r = pickNewGiftsForNotice({ rows: [gift()], seen });
        expect(r.gifts).toEqual([]);
        expect(r.seen).toBeInstanceOf(Set);
        expect(r.seen.size).toBe(1);
      }
    });

    it('初回は複数ギフトがあってもすべて通知せず seen に登録する', () => {
      const rows = [gift({ at: 1 }), gift({ at: 2 }), gift({ at: 3 })];
      const r = pickNewGiftsForNotice({ rows, seen: null });
      expect(r.gifts).toEqual([]);
      expect(r.seen.size).toBe(3);
    });

    it('初回の次回呼び出しでは新しいギフトだけが通知される', () => {
      const first = pickNewGiftsForNotice({ rows: [gift({ at: 1 })], seen: null });
      const second = pickNewGiftsForNotice({
        rows: [gift({ at: 1 }), gift({ at: 2, itemName: '作り物アイテム2' })],
        seen: first.seen,
      });
      expect(second.gifts).toEqual([
        { name: '作り物の名前', itemName: '作り物アイテム2', point: 100 },
      ]);
      expect(second.seen.size).toBe(2);
    });
  });

  describe('2回目以降の抽出', () => {
    it('新しいギフトを name / itemName / point の形で返す', () => {
      const r = pickNewGiftsForNotice({ rows: [gift()], seen: new Set() });
      expect(r.gifts).toEqual([
        { name: '作り物の名前', itemName: '作り物アイテム', point: 100 },
      ]);
    });

    it('kind が gift 以外の行は無視し seen にも入れない', () => {
      const rows = [
        gift({ kind: 'comment', at: 1 }),
        gift({ kind: 'Gift', at: 2 }),
        gift({ kind: 'GIFT', at: 3 }),
        gift({ kind: '', at: 4 }),
        gift({ kind: undefined, at: 5 }),
        { at: 6 },
      ];
      const r = pickNewGiftsForNotice({ rows, seen: new Set() });
      expect(r.gifts).toEqual([]);
      expect(r.seen.size).toBe(0);
    });

    it('既に seen にあるギフトは通知しない', () => {
      const seen = new Set(['g:fake-user-1:1000:作り物アイテム:100']);
      const r = pickNewGiftsForNotice({ rows: [gift()], seen });
      expect(r.gifts).toEqual([]);
      expect(r.seen.size).toBe(1);
    });

    it('同じ更新内に重複するギフトは1件だけ通知する', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift(), gift(), gift()],
        seen: new Set(),
      });
      expect(r.gifts).toHaveLength(1);
      expect(r.seen.size).toBe(1);
    });

    it('入力の seen 自体は変更しない (コピーを返す)', () => {
      const seen = new Set(['g:old:1:作り物:10']);
      const r = pickNewGiftsForNotice({ rows: [gift()], seen });
      expect(seen.size).toBe(1);
      expect(seen.has('g:fake-user-1:1000:作り物アイテム:100')).toBe(false);
      expect(r.seen.size).toBe(2);
      expect(r.seen).not.toBe(seen);
    });

    it('複数の新しいギフトは行の順序どおりに返す', () => {
      const rows = [
        gift({ at: 3, itemName: 'アイテムC' }),
        gift({ at: 1, itemName: 'アイテムA' }),
        gift({ at: 2, itemName: 'アイテムB' }),
      ];
      const r = pickNewGiftsForNotice({ rows, seen: new Set() });
      expect(r.gifts.map((g) => g.itemName)).toEqual(['アイテムC', 'アイテムA', 'アイテムB']);
    });
  });

  describe('キーの同一判定 (giftRowSoundKey の仕様)', () => {
    it('point が数値でも数値文字列でも同じキーになる', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ point: 100 }), gift({ point: '100' })],
        seen: new Set(),
      });
      expect(r.gifts).toHaveLength(1);
    });

    it('point が違えば別のギフトとして扱う', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ point: 100 }), gift({ point: 200 })],
        seen: new Set(),
      });
      expect(r.gifts).toHaveLength(2);
    });

    it('at が違えば別のギフトとして扱い、at の null と 0 は同じキーになる', () => {
      const diff = pickNewGiftsForNotice({
        rows: [gift({ at: 1000 }), gift({ at: 1001 })],
        seen: new Set(),
      });
      expect(diff.gifts).toHaveLength(2);

      const same = pickNewGiftsForNotice({
        rows: [gift({ at: null }), gift({ at: 0 })],
        seen: new Set(),
      });
      expect(same.gifts).toHaveLength(1);
    });

    it('userId がある場合は name が違っても同じキーになる', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ name: '名前A' }), gift({ name: '名前B' })],
        seen: new Set(),
      });
      expect(r.gifts).toHaveLength(1);
      expect(r.gifts[0].name).toBe('名前A');
    });

    it('userId が無い場合は name が違えば別のギフトになる', () => {
      const r = pickNewGiftsForNotice({
        rows: [
          gift({ userId: '', name: '名前A' }),
          gift({ userId: undefined, name: '名前B' }),
        ],
        seen: new Set(),
      });
      expect(r.gifts).toHaveLength(2);
    });

    it('itemName が無ければ text がキーにも表示名にも使われる', () => {
      const row = gift({ itemName: '', text: '作り物のテキスト' });
      const r = pickNewGiftsForNotice({ rows: [row, { ...row }], seen: new Set() });
      expect(r.gifts).toEqual([
        { name: '作り物の名前', itemName: '作り物のテキスト', point: 100 },
      ]);
      expect(r.seen.has('g:fake-user-1:1000:作り物のテキスト:100')).toBe(true);
    });
  });

  describe('name / itemName の正規化', () => {
    it('前後の空白 (半角・全角・タブ) を取り除く', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ name: '　 作り物 太郎 \t', itemName: '  作り物 アイテム　' })],
        seen: new Set(),
      });
      expect(r.gifts[0]).toEqual({ name: '作り物 太郎', itemName: '作り物 アイテム', point: 100 });
    });

    it('name / itemName が null・undefined の場合は空文字になる', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ name: null, itemName: undefined, text: undefined })],
        seen: new Set(),
      });
      expect(r.gifts[0]).toEqual({ name: '', itemName: '', point: 100 });
    });

    it('name が数値の場合は文字列化する', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ userId: 'u-num', name: 12345 })],
        seen: new Set(),
      });
      expect(r.gifts[0].name).toBe('12345');
    });

    it('itemName が空文字で text も無い場合は空文字になる', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ itemName: '', text: '' })],
        seen: new Set(),
      });
      expect(r.gifts[0].itemName).toBe('');
    });

    it('itemName が空白だけの文字列は真値として優先され、trim されて空文字になる', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ itemName: '   ', text: '作り物のテキスト' })],
        seen: new Set(),
      });
      expect(r.gifts[0].itemName).toBe('');
    });

    it('全角文字と絵文字はそのまま保持する', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ name: 'ゼンカク🎁名前', itemName: '絵文字✨アイテム①' })],
        seen: new Set(),
      });
      expect(r.gifts[0]).toEqual({ name: 'ゼンカク🎁名前', itemName: '絵文字✨アイテム①', point: 100 });
    });

    it('最小のギフト行 (kind だけ) は空文字と 0 で返る', () => {
      const r = pickNewGiftsForNotice({ rows: [{ kind: 'gift' }], seen: new Set() });
      expect(r.gifts).toEqual([{ name: '', itemName: '', point: 0 }]);
      expect(r.seen.has('g::0::0')).toBe(true);
    });
  });

  describe('point の正規化', () => {
    it.each([
      [100, 100],
      [100.9, 100],
      [0.9, 0],
      [0, 0],
      [-1, 0],
      [-0.5, 0],
      [-100.9, 0],
      ['250', 250],
      ['12.9', 12],
      [' 50 ', 50],
      ['abc', 0],
      ['', 0],
      [null, 0],
      [undefined, 0],
      [NaN, 0],
      [true, 1],
      [9999999999, 9999999999],
    ])('point=%s の場合は %s になる', (point, expected) => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ point, at: 777 })],
        seen: new Set(),
      });
      expect(r.gifts[0].point).toBe(expected);
    });

    it('point が Infinity の場合は Infinity のままになる', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ point: Infinity, at: 778 })],
        seen: new Set(),
      });
      expect(r.gifts[0].point).toBe(Infinity);
    });
  });

  describe('seen の上限 (400件)', () => {
    it('ちょうど400件では削除しない', () => {
      const rows = Array.from({ length: 400 }, (_, i) => gift({ at: i + 1 }));
      const r = pickNewGiftsForNotice({ rows, seen: null });
      expect(r.seen.size).toBe(400);
      expect(r.seen.has('g:fake-user-1:1:作り物アイテム:100')).toBe(true);
    });

    it('401件になると最も古い1件から削除する', () => {
      const rows = Array.from({ length: 401 }, (_, i) => gift({ at: i + 1 }));
      const r = pickNewGiftsForNotice({ rows, seen: null });
      expect(r.seen.size).toBe(400);
      expect(r.seen.has('g:fake-user-1:1:作り物アイテム:100')).toBe(false);
      expect(r.seen.has('g:fake-user-1:2:作り物アイテム:100')).toBe(true);
      expect(r.seen.has('g:fake-user-1:401:作り物アイテム:100')).toBe(true);
    });

    it('既存400件に1件追加すると最も古い既存キーが削除される', () => {
      const seen = new Set(Array.from({ length: 400 }, (_, i) => `old-${i}`));
      const r = pickNewGiftsForNotice({
        rows: [gift({ userId: 'new-user', at: 9999, itemName: '新規アイテム', point: 10 })],
        seen,
      });
      expect(r.gifts).toHaveLength(1);
      expect(r.seen.size).toBe(400);
      expect(r.seen.has('old-0')).toBe(false);
      expect(r.seen.has('old-1')).toBe(true);
      expect(r.seen.has('g:new-user:9999:新規アイテム:10')).toBe(true);
    });

    it('大量の行 (1000件) でも seen は400件に収まる', () => {
      const rows = Array.from({ length: 1000 }, (_, i) => gift({ at: i + 1 }));
      const r = pickNewGiftsForNotice({ rows, seen: new Set() });
      expect(r.gifts).toHaveLength(1000);
      expect(r.seen.size).toBe(400);
      expect(r.seen.has('g:fake-user-1:600:作り物アイテム:100')).toBe(false);
      expect(r.seen.has('g:fake-user-1:601:作り物アイテム:100')).toBe(true);
      expect(r.seen.has('g:fake-user-1:1000:作り物アイテム:100')).toBe(true);
    });
  });
});

describe('giftNoticeText', () => {
  describe('空・異常な入力', () => {
    it('null / undefined / 配列でない値 / 空配列は null を返す', () => {
      for (const gifts of [null, undefined, 'gift', 123, true, {}, []]) {
        expect(giftNoticeText(gifts)).toBeNull();
      }
    });

    it('要素が null の1件は TypeError を投げる', () => {
      expect(() => giftNoticeText([null])).toThrow(TypeError);
    });

    it('複数件の中に null があると TypeError を投げる', () => {
      expect(() => giftNoticeText([{ name: '名前', itemName: '品物', point: 1 }, null])).toThrow(TypeError);
    });
  });

  describe('1件の場合', () => {
    it('名前・アイテム・ポイントを文面にする', () => {
      expect(giftNoticeText([{ name: '作り物の名前', itemName: '作り物アイテム', point: 100 }])).toEqual({
        title: '🎁 ギフトが届きました',
        body: '作り物の名前 さんから 作り物アイテム(100pt)',
      });
    });

    it('point が 0 の場合はポイント表記を付けない', () => {
      expect(giftNoticeText([{ name: '作り物の名前', itemName: '作り物アイテム', point: 0 }])).toEqual({
        title: '🎁 ギフトが届きました',
        body: '作り物の名前 さんから 作り物アイテム',
      });
    });

    it('point が無い場合はポイント表記を付けない', () => {
      expect(giftNoticeText([{ name: '作り物の名前', itemName: '作り物アイテム' }]).body)
        .toBe('作り物の名前 さんから 作り物アイテム');
    });

    it('point が負数の場合はそのまま表記する', () => {
      expect(giftNoticeText([{ name: '名前', itemName: '品物', point: -5 }]).body)
        .toBe('名前 さんから 品物(-5pt)');
    });

    it('point が文字列の場合はそのまま連結する', () => {
      expect(giftNoticeText([{ name: '名前', itemName: '品物', point: '100' }]).body)
        .toBe('名前 さんから 品物(100pt)');
    });

    it('名前が空文字・無い場合は「だれか」になる', () => {
      expect(giftNoticeText([{ name: '', itemName: '作り物アイテム', point: 10 }]).body)
        .toBe('だれかから 作り物アイテム(10pt)');
      expect(giftNoticeText([{ itemName: '作り物アイテム', point: 10 }]).body)
        .toBe('だれかから 作り物アイテム(10pt)');
    });

    it('アイテム名が空文字・無い場合は「ギフト」になる', () => {
      expect(giftNoticeText([{ name: '作り物の名前', itemName: '', point: 10 }]).body)
        .toBe('作り物の名前 さんから ギフト(10pt)');
      expect(giftNoticeText([{ name: '作り物の名前', point: 10 }]).body)
        .toBe('作り物の名前 さんから ギフト(10pt)');
    });

    it('空オブジェクト1件は「だれかから ギフト」になる', () => {
      expect(giftNoticeText([{}])).toEqual({
        title: '🎁 ギフトが届きました',
        body: 'だれかから ギフト',
      });
    });

    it('名前の空白は trim せずそのまま使う', () => {
      expect(giftNoticeText([{ name: ' ', itemName: '品物', point: 0 }]).body)
        .toBe('  さんから 品物');
    });

    it('全角文字と絵文字はそのまま保持する', () => {
      expect(giftNoticeText([{ name: 'ゼンカク🎁', itemName: '絵文字✨アイテム', point: 1 }])).toEqual({
        title: '🎁 ギフトが届きました',
        body: 'ゼンカク🎁 さんから 絵文字✨アイテム(1pt)',
      });
    });
  });

  describe('複数件の場合', () => {
    it('件数をタイトルに、合計ポイントを本文にする', () => {
      const gifts = [
        { name: '名前A', itemName: '品物A', point: 100 },
        { name: '名前B', itemName: '品物B', point: 250 },
      ];
      expect(giftNoticeText(gifts)).toEqual({
        title: '🎁 ギフトが 2 件届きました',
        body: '合計 350pt',
      });
    });

    it('合計が 0 の場合は確認を促す本文になる', () => {
      const gifts = [
        { name: '名前A', itemName: '品物A', point: 0 },
        { name: '名前B', itemName: '品物B', point: 0 },
      ];
      expect(giftNoticeText(gifts)).toEqual({
        title: '🎁 ギフトが 2 件届きました',
        body: 'アプリを開いて確かめてください',
      });
    });

    it('point が無い要素は 0 として合計する', () => {
      const gifts = [{ name: '名前A', itemName: '品物A' }, { name: '名前B', itemName: '品物B', point: NaN }];
      expect(giftNoticeText(gifts).body).toBe('アプリを開いて確かめてください');
    });

    it('合計が負数の場合はそのまま表記する', () => {
      const gifts = [
        { name: '名前A', itemName: '品物A', point: -10 },
        { name: '名前B', itemName: '品物B', point: 5 },
      ];
      expect(giftNoticeText(gifts).body).toBe('合計 -5pt');
    });

    it('3件以上でも個別の名前・アイテムは本文に出ない', () => {
      const gifts = [
        { name: '名前A', itemName: '品物A', point: 10 },
        { name: '名前B', itemName: '品物B', point: 20 },
        { name: '名前C', itemName: '品物C', point: 30 },
      ];
      expect(giftNoticeText(gifts)).toEqual({
        title: '🎁 ギフトが 3 件届きました',
        body: '合計 60pt',
      });
    });

    it('大量の件数 (10000件) でも件数と合計を正しく出す', () => {
      const gifts = Array.from({ length: 10000 }, () => ({ name: '名前', itemName: '品物', point: 1 }));
      expect(giftNoticeText(gifts)).toEqual({
        title: '🎁 ギフトが 10000 件届きました',
        body: '合計 10000pt',
      });
    });
  });

  describe('pickNewGiftsForNotice との連携', () => {
    it('初回は通知文が作れず、2回目の新規分からは文が作れる', () => {
      const first = pickNewGiftsForNotice({ rows: [gift({ at: 1 })], seen: null });
      expect(giftNoticeText(first.gifts)).toBeNull();

      const second = pickNewGiftsForNotice({ rows: [gift({ at: 2 })], seen: first.seen });
      expect(giftNoticeText(second.gifts)).toEqual({
        title: '🎁 ギフトが届きました',
        body: '作り物の名前 さんから 作り物アイテム(100pt)',
      });
    });

    it('1回の更新で複数増えた場合はまとめた文になる', () => {
      const r = pickNewGiftsForNotice({
        rows: [gift({ at: 1, point: 10 }), gift({ at: 2, point: 20 })],
        seen: new Set(),
      });
      expect(giftNoticeText(r.gifts)).toEqual({
        title: '🎁 ギフトが 2 件届きました',
        body: '合計 30pt',
      });
    });
  });
});
