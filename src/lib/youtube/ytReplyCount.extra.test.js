import { describe, it, expect } from 'vitest';
import { parseYtReplyCountLabel, countUnreadReplies } from './ytReplyCount.js';

describe('parseYtReplyCountLabel', () => {
  describe('基本的な文言', () => {
    it('日本語の「6 件の返信」を 6 と読む', () => {
      expect(parseYtReplyCountLabel('6 件の返信')).toBe(6);
    });

    it('英語の「View 6 replies」を 6 と読む', () => {
      expect(parseYtReplyCountLabel('View 6 replies')).toBe(6);
    });

    it('数字が 1 件の「1 件の返信」を 1 と読む', () => {
      expect(parseYtReplyCountLabel('1 件の返信')).toBe(1);
    });

    it('数字が 0 件の「0 件の返信」を null ではなく 0 と読む', () => {
      expect(parseYtReplyCountLabel('0 件の返信')).toBe(0);
    });

    it('英語の「0 replies」を 0 と読む', () => {
      expect(parseYtReplyCountLabel('0 replies')).toBe(0);
    });

    it('数字だけが含まれる「View 1 reply」を 1 と読む', () => {
      expect(parseYtReplyCountLabel('View 1 reply')).toBe(1);
    });
  });

  describe('数字なしの View reply / View replies', () => {
    it('「View reply」は 1 と読む', () => {
      expect(parseYtReplyCountLabel('View reply')).toBe(1);
    });

    it('「View replies」は 1 と読む', () => {
      expect(parseYtReplyCountLabel('View replies')).toBe(1);
    });

    it('小文字の「view reply」は 1 と読む', () => {
      expect(parseYtReplyCountLabel('view reply')).toBe(1);
    });

    it('大文字の「VIEW REPLIES」は 1 と読む', () => {
      expect(parseYtReplyCountLabel('VIEW REPLIES')).toBe(1);
    });

    it('前後空白と連続空白がある「  View   reply  」は 1 と読む', () => {
      expect(parseYtReplyCountLabel('  View   reply  ')).toBe(1);
    });

    it('タブと改行で区切られた「View\\treply」は空白を畳んで 1 と読む', () => {
      expect(parseYtReplyCountLabel('View\treply')).toBe(1);
      expect(parseYtReplyCountLabel('View\nreply')).toBe(1);
    });

    it('「View replies soon」は数字がなく末尾まで一致しないので null', () => {
      expect(parseYtReplyCountLabel('View replies soon')).toBeNull();
    });
  });

  describe('K / M / 万 の単位と小数の丸め', () => {
    it('「1.2K replies」は 1200 と読む', () => {
      expect(parseYtReplyCountLabel('1.2K replies')).toBe(1200);
    });

    it('「3M replies」は 3000000 と読む', () => {
      expect(parseYtReplyCountLabel('3M replies')).toBe(3000000);
    });

    it('小文字の「1.2k replies」も 1200 と読む', () => {
      expect(parseYtReplyCountLabel('1.2k replies')).toBe(1200);
    });

    it('小文字の「3m replies」も 3000000 と読む', () => {
      expect(parseYtReplyCountLabel('3m replies')).toBe(3000000);
    });

    it('「1万 件の返信」は 10000 と読む', () => {
      expect(parseYtReplyCountLabel('1万 件の返信')).toBe(10000);
    });

    it('「10万 件の返信」は 100000 と読む', () => {
      expect(parseYtReplyCountLabel('10万 件の返信')).toBe(100000);
    });

    it('「1.5万 件の返信」は 15000 と読む', () => {
      expect(parseYtReplyCountLabel('1.5万 件の返信')).toBe(15000);
    });

    it('「1.25K replies」は 1250 と読む', () => {
      expect(parseYtReplyCountLabel('1.25K replies')).toBe(1250);
    });

    it('「2.5M replies」は 2500000 と読む', () => {
      expect(parseYtReplyCountLabel('2.5M replies')).toBe(2500000);
    });

    it('「1.234K replies」は 1234 と読む', () => {
      expect(parseYtReplyCountLabel('1.234K replies')).toBe(1234);
    });

    it('「1.2344K replies」は 1234.4 を丸めて 1234 と読む', () => {
      expect(parseYtReplyCountLabel('1.2344K replies')).toBe(1234);
    });

    it('「1.2346K replies」は 1234.6 を丸めて 1235 と読む', () => {
      expect(parseYtReplyCountLabel('1.2346K replies')).toBe(1235);
    });

    it('「1.2345K replies」は 1234.5 を丸めて 1235 と読む', () => {
      expect(parseYtReplyCountLabel('1.2345K replies')).toBe(1235);
    });

    it('単位なしの小数「1.5 replies」は丸めて 2 と読む', () => {
      expect(parseYtReplyCountLabel('1.5 replies')).toBe(2);
    });

    it('単位なしの小数「0.4 replies」は丸めて 0 と読む', () => {
      expect(parseYtReplyCountLabel('0.4 replies')).toBe(0);
    });

    it('単位なしの小数「0.5 replies」は丸めて 1 と読む', () => {
      expect(parseYtReplyCountLabel('0.5 replies')).toBe(1);
    });

    it('「999K replies」は 999000 と読む', () => {
      expect(parseYtReplyCountLabel('999K replies')).toBe(999000);
    });
  });

  describe('カンマ区切りと大きな値', () => {
    it('「1,234 件の返信」は 1234 と読む', () => {
      expect(parseYtReplyCountLabel('1,234 件の返信')).toBe(1234);
    });

    it('「1,000,000 replies」は 1000000 と読む', () => {
      expect(parseYtReplyCountLabel('1,000,000 replies')).toBe(1000000);
    });

    it('「1,234.5K replies」は 1234500 と読む', () => {
      expect(parseYtReplyCountLabel('1,234.5K replies')).toBe(1234500);
    });

    it('巨大な値「999999999 replies」はそのまま読む', () => {
      expect(parseYtReplyCountLabel('999999999 replies')).toBe(999999999);
    });

    it('巨大な値「1234567890123 replies」はそのまま読む', () => {
      expect(parseYtReplyCountLabel('1234567890123 replies')).toBe(1234567890123);
    });
  });

  describe('全角文字', () => {
    it('全角数字の「６ 件の返信」は 6 と読む', () => {
      expect(parseYtReplyCountLabel('６ 件の返信')).toBe(6);
    });

    it('全角数字の「１２３ 件の返信」は 123 と読む', () => {
      expect(parseYtReplyCountLabel('１２３ 件の返信')).toBe(123);
    });

    it('全角カンマの「１，２３４ 件の返信」は 1234 と読む', () => {
      expect(parseYtReplyCountLabel('１，２３４ 件の返信')).toBe(1234);
    });

    it('全角ピリオドの「１．２K replies」は 1200 と読む', () => {
      expect(parseYtReplyCountLabel('１．２K replies')).toBe(1200);
    });

    it('半角数字と全角カンマの混在「1，234 件の返信」は 1234 と読む', () => {
      expect(parseYtReplyCountLabel('1，234 件の返信')).toBe(1234);
    });

    it('全角スペースで囲まれた「　6　件の返信　」は 6 と読む', () => {
      expect(parseYtReplyCountLabel('　6　件の返信　')).toBe(6);
    });

    it('全角の単位文字は変換されないため「１．２Ｋ replies」は単位なしとして丸めて 1 と読む', () => {
      expect(parseYtReplyCountLabel('１．２Ｋ replies')).toBe(1);
    });
  });

  describe('空白の正規化', () => {
    it('前後空白がある「  6 件の返信  」は 6 と読む', () => {
      expect(parseYtReplyCountLabel('  6 件の返信  ')).toBe(6);
    });

    it('連続空白がある「View   6   replies」は 6 と読む', () => {
      expect(parseYtReplyCountLabel('View   6   replies')).toBe(6);
    });

    it('改行とタブを含む「\\n\\t6 件の返信\\n」は 6 と読む', () => {
      expect(parseYtReplyCountLabel('\n\t6 件の返信\n')).toBe(6);
    });
  });

  describe('Hide の文言', () => {
    it('「Hide 6 replies」も仕様どおり 6 と読む', () => {
      expect(parseYtReplyCountLabel('Hide 6 replies')).toBe(6);
    });

    it('「Hide 1 reply」も 1 と読む', () => {
      expect(parseYtReplyCountLabel('Hide 1 reply')).toBe(1);
    });
  });

  describe('絵文字を含む文言', () => {
    it('前後に絵文字がある「🎉 6 replies 🎉」は 6 と読む', () => {
      expect(parseYtReplyCountLabel('🎉 6 replies 🎉')).toBe(6);
    });

    it('絵文字だけの文字列は数字も返信の語もないので null', () => {
      expect(parseYtReplyCountLabel('🎉🎉🎉')).toBeNull();
    });

    it('絵文字と数字だけの「🎉 6」は返信の語がないので null', () => {
      expect(parseYtReplyCountLabel('🎉 6')).toBeNull();
    });
  });

  describe('読めない文言', () => {
    it('返信の語がない「6 comments」は null', () => {
      expect(parseYtReplyCountLabel('6 comments')).toBeNull();
    });

    it('返信の語がない「6 件」は null', () => {
      expect(parseYtReplyCountLabel('6 件')).toBeNull();
    });

    it('返信の語がない「Show 6 more」は null', () => {
      expect(parseYtReplyCountLabel('Show 6 more')).toBeNull();
    });

    it('数字がない「返信」は null', () => {
      expect(parseYtReplyCountLabel('返信')).toBeNull();
    });

    it('数字がない「件の返信」は null', () => {
      expect(parseYtReplyCountLabel('件の返信')).toBeNull();
    });

    it('数字がない「replies」は null', () => {
      expect(parseYtReplyCountLabel('replies')).toBeNull();
    });

    it('数字がない「View all replies please」は null', () => {
      expect(parseYtReplyCountLabel('View all replies please')).toBeNull();
    });

    it('単位だけの「万 件の返信」は数字がないので null', () => {
      expect(parseYtReplyCountLabel('万 件の返信')).toBeNull();
    });

    it('単位だけの「K replies」は数字がないので null', () => {
      expect(parseYtReplyCountLabel('K replies')).toBeNull();
    });

    it('通常の文字列「hello world」は null', () => {
      expect(parseYtReplyCountLabel('hello world')).toBeNull();
    });

    it('マイナス記号は数字の一部として読まれず「-5 replies」は 5 と読む', () => {
      expect(parseYtReplyCountLabel('-5 replies')).toBe(5);
    });

    it('最初の数字を読むため「2 replies and 99 replies」は 2 と読む', () => {
      expect(parseYtReplyCountLabel('2 replies and 99 replies')).toBe(2);
    });
  });

  describe('空文字と文字列でない値', () => {
    it('空文字は null', () => {
      expect(parseYtReplyCountLabel('')).toBeNull();
    });

    it('空白だけの文字列は null', () => {
      expect(parseYtReplyCountLabel('   ')).toBeNull();
      expect(parseYtReplyCountLabel('\t\n ')).toBeNull();
      expect(parseYtReplyCountLabel('　')).toBeNull();
    });

    it('null は null', () => {
      expect(parseYtReplyCountLabel(null)).toBeNull();
    });

    it('undefined は null', () => {
      expect(parseYtReplyCountLabel(undefined)).toBeNull();
    });

    it('引数なしは null', () => {
      expect(parseYtReplyCountLabel()).toBeNull();
    });

    it('数値 6 は文字列ではないので null', () => {
      expect(parseYtReplyCountLabel(6)).toBeNull();
    });

    it('数値 0 は文字列ではないので null', () => {
      expect(parseYtReplyCountLabel(0)).toBeNull();
    });

    it('NaN は null', () => {
      expect(parseYtReplyCountLabel(Number.NaN)).toBeNull();
    });

    it('真偽値は null', () => {
      expect(parseYtReplyCountLabel(true)).toBeNull();
      expect(parseYtReplyCountLabel(false)).toBeNull();
    });

    it('オブジェクトは null', () => {
      expect(parseYtReplyCountLabel({})).toBeNull();
      expect(parseYtReplyCountLabel({ toString: () => '6 replies' })).toBeNull();
    });

    it('配列は null', () => {
      expect(parseYtReplyCountLabel(['6 replies'])).toBeNull();
    });
  });
});

describe('countUnreadReplies', () => {
  describe('基本的な数え方', () => {
    it('空配列は 0', () => {
      expect(countUnreadReplies([])).toBe(0);
    });

    it('1スレッドで total 6 / loaded 2 なら 4', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: 2 }])).toBe(4);
    });

    it('loadedReplies が未指定なら total がそのまま未読になる', () => {
      expect(countUnreadReplies([{ label: '6 件の返信' }])).toBe(6);
    });

    it('loadedReplies が 0 なら total がそのまま未読になる', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: 0 }])).toBe(6);
    });

    it('loadedReplies が total と同じなら 0', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: 6 }])).toBe(0);
    });

    it('複数スレッドの未読を合計する', () => {
      expect(
        countUnreadReplies([
          { label: '6 件の返信', loadedReplies: 2 },
          { label: 'View 10 replies', loadedReplies: 10 },
          { label: '1.2K replies', loadedReplies: 200 },
          { label: 'View reply', loadedReplies: 0 },
        ]),
      ).toBe(4 + 0 + 1000 + 1);
    });

    it('「View replies」は total 1 として数える', () => {
      expect(countUnreadReplies([{ label: 'View replies', loadedReplies: 0 }])).toBe(1);
      expect(countUnreadReplies([{ label: 'View replies', loadedReplies: 1 }])).toBe(0);
    });

    it('「Hide 6 replies」は total 6 として数え loadedReplies を引く', () => {
      expect(countUnreadReplies([{ label: 'Hide 6 replies', loadedReplies: 6 }])).toBe(0);
      expect(countUnreadReplies([{ label: 'Hide 6 replies', loadedReplies: 1 }])).toBe(5);
    });
  });

  describe('threads が配列でない場合', () => {
    it('null は 0', () => {
      expect(countUnreadReplies(null)).toBe(0);
    });

    it('undefined は 0', () => {
      expect(countUnreadReplies(undefined)).toBe(0);
    });

    it('引数なしは 0', () => {
      expect(countUnreadReplies()).toBe(0);
    });

    it('文字列は 0', () => {
      expect(countUnreadReplies('6 件の返信')).toBe(0);
    });

    it('数値は 0', () => {
      expect(countUnreadReplies(6)).toBe(0);
    });

    it('配列でないオブジェクトは 0', () => {
      expect(countUnreadReplies({ label: '6 件の返信', loadedReplies: 0 })).toBe(0);
    });

    it('真偽値は 0', () => {
      expect(countUnreadReplies(true)).toBe(0);
    });
  });

  describe('配列内の異常な要素', () => {
    it('null 要素は数えない', () => {
      expect(countUnreadReplies([null])).toBe(0);
    });

    it('undefined 要素は数えない', () => {
      expect(countUnreadReplies([undefined])).toBe(0);
    });

    it('文字列・数値・真偽値の要素は数えない', () => {
      expect(countUnreadReplies(['6 件の返信', 6, true, false])).toBe(0);
    });

    it('null 要素が混ざっても他のスレッドは数える', () => {
      expect(
        countUnreadReplies([
          null,
          { label: '6 件の返信', loadedReplies: 1 },
          undefined,
          null,
        ]),
      ).toBe(5);
    });

    it('空オブジェクトは label が読めないので数えない', () => {
      expect(countUnreadReplies([{}])).toBe(0);
    });

    it('配列要素自体はオブジェクト扱いだが label がなければ数えない', () => {
      expect(countUnreadReplies([[]])).toBe(0);
    });
  });

  describe('label が読めないスレッドは数えない', () => {
    it('label が未指定のスレッドは数えない', () => {
      expect(countUnreadReplies([{ loadedReplies: 0 }])).toBe(0);
    });

    it('label が null のスレッドは数えない', () => {
      expect(countUnreadReplies([{ label: null, loadedReplies: 0 }])).toBe(0);
    });

    it('label が undefined のスレッドは数えない', () => {
      expect(countUnreadReplies([{ label: undefined, loadedReplies: 0 }])).toBe(0);
    });

    it('label が空文字のスレッドは数えない', () => {
      expect(countUnreadReplies([{ label: '', loadedReplies: 0 }])).toBe(0);
    });

    it('label が数値のスレッドは数えない', () => {
      expect(countUnreadReplies([{ label: 6, loadedReplies: 0 }])).toBe(0);
    });

    it('label に返信の語がないスレッドは数えない', () => {
      expect(countUnreadReplies([{ label: '6 comments', loadedReplies: 0 }])).toBe(0);
    });

    it('label に数字がないスレッドは数えない', () => {
      expect(countUnreadReplies([{ label: '返信', loadedReplies: 0 }])).toBe(0);
    });

    it('読めないスレッドが混ざっても読めるスレッドだけ数える', () => {
      expect(
        countUnreadReplies([
          { label: 'hello', loadedReplies: 0 },
          { label: null, loadedReplies: 0 },
          { label: '3 件の返信', loadedReplies: 1 },
          { label: '', loadedReplies: 0 },
        ]),
      ).toBe(2);
    });

    it('total が 0 のスレッドは未読 0 として扱う', () => {
      expect(countUnreadReplies([{ label: '0 件の返信', loadedReplies: 0 }])).toBe(0);
    });
  });

  describe('loadedReplies の境界値と異常な値', () => {
    it('loadedReplies が total より多い場合は 0 になる', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: 7 }])).toBe(0);
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: 100 }])).toBe(0);
    });

    it('loadedReplies が負の場合は 0 として扱い total が未読になる', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: -1 }])).toBe(6);
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: -100 }])).toBe(6);
    });

    it('loadedReplies が NaN の場合は 0 として扱う', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: Number.NaN }])).toBe(6);
    });

    it('loadedReplies が文字列の NaN 相当の場合は 0 として扱う', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: 'abc' }])).toBe(6);
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: '' }])).toBe(6);
    });

    it('loadedReplies が null の場合は 0 として扱う', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: null }])).toBe(6);
    });

    it('loadedReplies が文字列数値 "3" の場合は 3 として引く', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: '3' }])).toBe(3);
    });

    it('loadedReplies が文字列数値 "0" の場合は引かない', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: '0' }])).toBe(6);
    });

    it('loadedReplies が文字列数値 "-2" の場合は 0 として扱う', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: '-2' }])).toBe(6);
    });

    it('loadedReplies が Infinity の場合は有限でないので 0 として扱う', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: Infinity }])).toBe(6);
    });

    it('loadedReplies が真偽値 true の場合は Number(true) の 1 として引く', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: true }])).toBe(5);
    });

    it('loadedReplies が小数 2.5 の場合はそのまま引いて 3.5 になる', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: 2.5 }])).toBe(3.5);
    });

    it('loadedReplies が巨大な値の場合は 0 になる', () => {
      expect(countUnreadReplies([{ label: '6 件の返信', loadedReplies: 999999999 }])).toBe(0);
    });
  });
});