import { describe, it, expect } from 'vitest';
import { subBoardWords } from './platformSubBoard.js';

// platformSubBoard.extra.test.js — subBoardWords のみ対象
// （normalizeSubBoardPayload / subBoardToNicoadApiValue / subBoardLaneWording /
//   subBoardCelebrationWording / subBoardSig の既存テストとは重複させない）
// 期待値は実装に基づく:
// - PERIOD_WORDS は period を String(board.period || '') で引く完全一致のみ
// - 未知・空の period は inSentence / inHeading ともに ''
// - unit は String(board.unit || 'pt')、falsy な unit は 'pt'
// - label は `${board.title}`、p.name / board.title はそのまま文字列化される
// - p または board 自体が null / undefined の場合はプロパティ参照で TypeError

describe('subBoardWords', () => {
  describe('既知の period（通常系）', () => {
    it('ALLTIME は文中「これまでの累計」・見出し「累計」を使う', () => {
      expect(
        subBoardWords(
          { name: 'サービスA' },
          { title: '応援ランキング', unit: 'pt', period: 'ALLTIME' },
        ),
      ).toEqual({
        label: '応援ランキング',
        sublabel:
          'サービスA 公式の応援ランキングです（これまでの累計・数は サービスA 公式の値そのまま）。',
        note: 'サービスA 公式の応援ランキング（累計）。数は サービスA が出している値そのままです',
        unit: 'pt',
      });
    });

    it('MONTH は文中・見出しともに「今月」を使う', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '応援ランキング', period: 'MONTH' },
      );
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキングです（今月・数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング（今月）。数は サービスA が出している値そのままです',
      );
    });

    it('WEEK は文中・見出しともに「今週」を使う', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '応援ランキング', period: 'WEEK' },
      );
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキングです（今週・数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング（今週）。数は サービスA が出している値そのままです',
      );
    });

    it('DAY は文中・見出しともに「今日」を使う', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '応援ランキング', period: 'DAY' },
      );
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキングです（今日・数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング（今日）。数は サービスA が出している値そのままです',
      );
    });

    it('STREAM は文中・見出しともに「この配信」を使う', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '応援ランキング', period: 'STREAM' },
      );
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキングです（この配信・数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング（この配信）。数は サービスA が出している値そのままです',
      );
    });

    it('EVENT は文中と見出しで言葉が異なる', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '応援ランキング', period: 'EVENT' },
      );
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキングです（いま出ているイベントの期間・数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング（イベント期間）。数は サービスA が出している値そのままです',
      );
    });

    it('返り値は label / sublabel / note / unit の4キーだけである', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '見出しB', period: 'DAY' },
      );
      expect(Object.keys(result)).toEqual(['label', 'sublabel', 'note', 'unit']);
    });
  });

  describe('未知・空の period は期間の言葉を付けない', () => {
    it.each([
      ['未知の文字列', 'YEAR'],
      ['空文字', ''],
      ['null', null],
      ['undefined', undefined],
      ['数値 0', 0],
      ['false', false],
      ['数値', 123],
      ['小文字 month', 'month'],
      ['先頭大文字 Month', 'Month'],
      ['小文字 alltime', 'alltime'],
      ['前空白付き', ' MONTH'],
      ['後空白付き', 'MONTH '],
      ['全角空白付き', '　MONTH'],
      ['全角文字', 'ＭＯＮＴＨ'],
      ['絵文字', '📅'],
    ])('%s の場合は期間なしの文になる', (_label, period) => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '応援ランキング', period },
      );
      expect(result.label).toBe('応援ランキング');
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキングです（数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング。数は サービスA が出している値そのままです',
      );
    });

    it('period プロパティ自体が無い場合も期間なしになる', () => {
      const result = subBoardWords({ name: 'サービスA' }, { title: '応援ランキング' });
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキングです（数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング。数は サービスA が出している値そのままです',
      );
    });

    it('period が配列 ["MONTH"] の場合は String 化されて MONTH として一致する', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '応援ランキング', period: ['MONTH'] },
      );
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキングです（今月・数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング（今月）。数は サービスA が出している値そのままです',
      );
    });
  });

  describe('unit の扱い', () => {
    it.each([
      ['未指定', undefined],
      ['null', null],
      ['空文字', ''],
      ['数値 0', 0],
      ['false', false],
      ['NaN', NaN],
    ])('unit が %s の場合は既定の "pt" になる', (_label, unit) => {
      const board =
        unit === undefined
          ? { title: '見出しB', period: 'DAY' }
          : { title: '見出しB', unit, period: 'DAY' };
      expect(subBoardWords({ name: 'サービスA' }, board).unit).toBe('pt');
    });

    it.each([
      ['通常の単位', '個', '個'],
      ['ポイント', 'ポイント', 'ポイント'],
      ['全角文字', 'ＰＴ', 'ＰＴ'],
      ['絵文字', '⭐', '⭐'],
      ['空白のみ', ' ', ' '],
      ['数値 100', 100, '100'],
      ['負数 -5', -5, '-5'],
      ['小数 1.5', 1.5, '1.5'],
      ['true', true, 'true'],
    ])('unit が %s の場合は String 化された値になる', (_label, unit, expected) => {
      expect(
        subBoardWords({ name: 'サービスA' }, { title: '見出しB', unit }).unit,
      ).toBe(expected);
    });

    it('巨大な unit 文字列はそのまま返る', () => {
      const unit = 'pt'.repeat(1000);
      expect(
        subBoardWords({ name: 'サービスA' }, { title: '見出しB', unit }).unit,
      ).toBe(unit);
    });
  });

  describe('title の扱い', () => {
    it('空文字の title は label が空になり、文にもそのまま入る', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '', period: 'DAY' },
      );
      expect(result.label).toBe('');
      expect(result.sublabel).toBe(
        'サービスA 公式のです（今日・数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の（今日）。数は サービスA が出している値そのままです',
      );
    });

    it.each([
      ['undefined', undefined, 'undefined'],
      ['null', null, 'null'],
      ['数値 0', 0, '0'],
      ['数値 123', 123, '123'],
      ['false', false, 'false'],
    ])('title が %s の場合は文字列化されて label になる', (_label, title, expected) => {
      expect(subBoardWords({ name: 'サービスA' }, { title }).label).toBe(expected);
    });

    it('全角文字・絵文字を含む title はそのまま使われる', () => {
      const result = subBoardWords(
        { name: 'サービスA' },
        { title: '応援ランキング🎉　特集', period: 'WEEK' },
      );
      expect(result.label).toBe('応援ランキング🎉　特集');
      expect(result.sublabel).toBe(
        'サービスA 公式の応援ランキング🎉　特集です（今週・数は サービスA 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスA 公式の応援ランキング🎉　特集（今週）。数は サービスA が出している値そのままです',
      );
    });

    it('巨大な title はそのまま使われる', () => {
      const title = '見出し'.repeat(1000);
      const result = subBoardWords({ name: 'サービスA' }, { title, period: 'DAY' });
      expect(result.label).toBe(title);
      expect(result.label.length).toBe(3000);
    });
  });

  describe('p.name の扱い', () => {
    it('name が無い p では "undefined" として文に入る', () => {
      const result = subBoardWords({}, { title: '見出しB', period: 'DAY' });
      expect(result.sublabel).toBe(
        'undefined 公式の見出しBです（今日・数は undefined 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'undefined 公式の見出しB（今日）。数は undefined が出している値そのままです',
      );
    });

    it('空文字の name は先頭の空白だけが残る形で文に入る', () => {
      const result = subBoardWords({ name: '' }, { title: '見出しB' });
      expect(result.sublabel).toBe(' 公式の見出しBです（数は  公式の値そのまま）。');
      expect(result.note).toBe(' 公式の見出しB。数は  が出している値そのままです');
    });

    it('null の name は "null" として文に入る', () => {
      const result = subBoardWords({ name: null }, { title: '見出しB' });
      expect(result.sublabel).toBe(
        'null 公式の見出しBです（数は null 公式の値そのまま）。',
      );
    });

    it('全角文字・絵文字を含む name はそのまま使われる', () => {
      const result = subBoardWords(
        { name: 'サービスＡ🎉' },
        { title: '見出しB', period: 'STREAM' },
      );
      expect(result.sublabel).toBe(
        'サービスＡ🎉 公式の見出しBです（この配信・数は サービスＡ🎉 公式の値そのまま）。',
      );
      expect(result.note).toBe(
        'サービスＡ🎉 公式の見出しB（この配信）。数は サービスＡ🎉 が出している値そのままです',
      );
    });

    it('巨大な name はそのまま使われる', () => {
      const name = 'サービス'.repeat(500);
      const result = subBoardWords({ name }, { title: '見出しB' });
      expect(result.sublabel).toBe(
        `${name} 公式の見出しBです（数は ${name} 公式の値そのまま）。`,
      );
    });

    it('p が文字列の場合は name が undefined として扱われる', () => {
      const result = subBoardWords('サービスA', { title: '見出しB' });
      expect(result.sublabel).toBe(
        'undefined 公式の見出しBです（数は undefined 公式の値そのまま）。',
      );
    });
  });

  describe('異常な入力', () => {
    it('p が null の場合は TypeError を投げる', () => {
      expect(() => subBoardWords(null, { title: '見出しB' })).toThrow(TypeError);
    });

    it('p が undefined の場合は TypeError を投げる', () => {
      expect(() => subBoardWords(undefined, { title: '見出しB' })).toThrow(TypeError);
    });

    it('board が null の場合は TypeError を投げる', () => {
      expect(() => subBoardWords({ name: 'サービスA' }, null)).toThrow(TypeError);
    });

    it('board が undefined の場合は TypeError を投げる', () => {
      expect(() => subBoardWords({ name: 'サービスA' }, undefined)).toThrow(TypeError);
    });

    it('board が空オブジェクトの場合は title / period / unit が既定扱いになる', () => {
      expect(subBoardWords({ name: 'サービスA' }, {})).toEqual({
        label: 'undefined',
        sublabel: 'サービスA 公式のundefinedです（数は サービスA 公式の値そのまま）。',
        note: 'サービスA 公式のundefined。数は サービスA が出している値そのままです',
        unit: 'pt',
      });
    });

    it('board が文字列の場合は title 等が undefined として扱われる', () => {
      const result = subBoardWords({ name: 'サービスA' }, '文字列');
      expect(result.label).toBe('undefined');
      expect(result.unit).toBe('pt');
    });
  });
});
