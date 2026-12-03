import { describe, it, expect } from 'vitest';
import { commentPostErrorWarrantsFrameDiscovery } from './commentPostRetriable.js';

describe('commentPostErrorWarrantsFrameDiscovery: true を返す文言', () => {
  it('「このフレームにはコメント欄がありません」単体で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('このフレームにはコメント欄がありません')).toBe(true);
  });

  it('「このフレームにはコメント欄がありません」の前後に別の文字があっても true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('prefix: このフレームにはコメント欄がありません :suffix')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('エラー[abc123]このフレームにはコメント欄がありませんでした')).toBe(true);
  });

  it('「コメント欄のあるwatchフレームが見つかりません」単体で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメント欄のあるwatchフレームが見つかりません')).toBe(true);
  });

  it('「コメント欄のあるwatchフレームが見つかりません」の前後に別の文字があっても true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('>>> コメント欄のあるwatchフレームが見つかりません <<<')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('失敗: コメント欄のあるwatchフレームが見つかりませんでした (code=001)')).toBe(true);
  });

  it('「コメント入力欄が見つかりません」単体で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメント入力欄が見つかりません')).toBe(true);
  });

  it('「コメント入力欄が見つかりません」の前後に別の文字があっても true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('abcコメント入力欄が見つかりませんxyz')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('コメント入力欄が見つかりませんでした')).toBe(true);
  });

  it('英語文言「Receiving end does not exist」単体で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('Receiving end does not exist')).toBe(true);
  });

  it('英語文言「Could not establish connection」単体で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('Could not establish connection')).toBe(true);
  });

  it('英語文言の前後に別の文字があっても true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('Error: Receiving end does not exist. Retrying...')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('[messaging] Could not establish connection (detail=xyz)')).toBe(true);
  });

  it('英語文言の大文字小文字違いでも true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('receiving end does not exist')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('RECEIVING END DOES NOT EXIST')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('ReCeIvInG EnD DoEs NoT ExIsT')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('could not establish connection')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('COULD NOT ESTABLISH CONNECTION')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('CoUlD NoT EsTaBlIsH CoNnEcTiOn')).toBe(true);
  });
});

describe('commentPostErrorWarrantsFrameDiscovery: false を返す文言', () => {
  it('「コメント送信を確認できませんでした」単体で false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメント送信を確認できませんでした')).toBe(false);
  });

  it('「コメント送信を確認できませんでした」の前後に別の文字があっても false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('prefix: コメント送信を確認できませんでした :suffix')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('送信結果: コメント送信を確認できませんでした。')).toBe(false);
  });

  it('「公式の送信ボタンを見つけられませんでした」単体で false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('公式の送信ボタンを見つけられませんでした')).toBe(false);
  });

  it('「公式の送信ボタンを見つけられませんでした」の前後に別の文字があっても false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('abc公式の送信ボタンを見つけられませんでしたxyz')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('[001] 公式の送信ボタンを見つけられませんでした')).toBe(false);
  });

  it('「コメントが空です」単体で false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが空です')).toBe(false);
  });

  it('「コメントが空です」の前後に別の文字があっても false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('エラー: コメントが空です')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが空です!')).toBe(false);
  });

  it('前後の空白・改行・タブに囲まれた false 文言でも false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('  コメントが空です  ')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('\n\tコメント送信を確認できませんでした\r\n')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('　公式の送信ボタンを見つけられませんでした　')).toBe(false);
  });

  it('false 文言が複数入っていても false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが空です / コメント送信を確認できませんでした')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('公式の送信ボタンを見つけられませんでした / コメントが空です')).toBe(false);
  });
});

describe('commentPostErrorWarrantsFrameDiscovery: true 側と false 側が両方入っているとき', () => {
  it('true 文言が先、false 文言が後でも true（true 側が先に判定される）', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('このフレームにはコメント欄がありません / コメントが空です')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('コメント入力欄が見つかりません / コメント送信を確認できませんでした')).toBe(true);
  });

  it('false 文言が先、true 文言が後でも true（文字列内の順序ではなく判定順で決まる）', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが空です / このフレームにはコメント欄がありません')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('コメント送信を確認できませんでした / コメント欄のあるwatchフレームが見つかりません')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('公式の送信ボタンを見つけられませんでした / コメント入力欄が見つかりません')).toBe(true);
  });

  it('英語の true 文言と日本語の false 文言が両方入っていると true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが空です: Receiving end does not exist')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('Could not establish connection / コメント送信を確認できませんでした')).toBe(true);
  });
});

describe('commentPostErrorWarrantsFrameDiscovery: 空・null / undefined・空白だけ', () => {
  it('null で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery(null)).toBe(true);
  });

  it('undefined で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery(undefined)).toBe(true);
  });

  it('空文字で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('')).toBe(true);
  });

  it('空白だけで true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery(' ')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('     ')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('\t')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('\n\r\n')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery(' \t\n\r ')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('　')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery(' ')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery(' '.repeat(10000))).toBe(true);
  });
});

describe('commentPostErrorWarrantsFrameDiscovery: 異常な型の入力', () => {
  it('falsy な非文字列は空扱いで true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery(0)).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery(false)).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery(NaN)).toBe(true);
  });

  it('数値・真偽値・オブジェクト・配列は文字列化されて判定され、既定で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery(12345)).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery(-1)).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery(true)).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery({})).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery([])).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery(['abc', 'def'])).toBe(true);
  });

  it('文字列化すると false 文言になる配列は false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery(['コメントが空です'])).toBe(false);
  });

  it('文字列化すると true 文言になる配列は true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery(['コメント入力欄が見つかりません'])).toBe(true);
  });
});

describe('commentPostErrorWarrantsFrameDiscovery: どの文言にも一致しない入力は既定で true', () => {
  it('無関係な日本語文言で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('何か別のエラーが発生しました')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('タイムアウトしました')).toBe(true);
  });

  it('無関係な英語文言で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('Something went wrong')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('Unknown error: 12345')).toBe(true);
  });
});

describe('commentPostErrorWarrantsFrameDiscovery: 境界値・部分一致・近似文言', () => {
  it('false 文言の末尾が欠けると一致せず true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが空')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが空で')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('コメント送信を確認できませんでし')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('コメント送信を確認できませんでした'.slice(0, -1))).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('公式の送信ボタンを見つけられませんでし')).toBe(true);
  });

  it('false 文言の途中に別の文字が入ると一致せず true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが\n空です')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('コメントが 空です')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('コメント送信を、確認できませんでした')).toBe(true);
  });

  it('英語文言の末尾が欠けると一致せず、既定の true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('Receiving end does not exis')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('Could not establish connectio')).toBe(true);
  });

  it('英語文言の単語間に余分な空白があると一致せず、既定の true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('Receiving  end  does  not  exist')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('Could  not  establish  connection')).toBe(true);
  });

  it('1文字だけの入力で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('a')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('あ')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('0')).toBe(true);
  });
});

describe('commentPostErrorWarrantsFrameDiscovery: 巨大な値', () => {
  it('巨大な無関係文字列で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('x'.repeat(100000))).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('あ'.repeat(100000))).toBe(true);
  });

  it('巨大な文字列の末尾にある false 文言で false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('x'.repeat(50000) + 'コメントが空です')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('コメント送信を確認できませんでした' + 'y'.repeat(50000))).toBe(false);
  });

  it('巨大な文字列の中にある true 文言で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('x'.repeat(50000) + 'コメント入力欄が見つかりません' + 'y'.repeat(50000))).toBe(true);
  });

  it('巨大な文字列に true 文言と false 文言が両方あれば true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('z'.repeat(50000) + 'コメントが空です' + 'z'.repeat(50000) + 'Receiving end does not exist')).toBe(true);
  });
});

describe('commentPostErrorWarrantsFrameDiscovery: 全角文字・絵文字', () => {
  it('絵文字だけで true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('😀😀😀')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('🎬✨🔥')).toBe(true);
  });

  it('全角文字だけで true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('ゼンカクモジダケノエラーデス')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('ＡＢＣ１２３')).toBe(true);
  });

  it('全角英語は英語文言に一致せず、既定の true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('Ｒｅｃｅｉｖｉｎｇ ｅｎｄ ｄｏｅｓ ｎｏｔ ｅｘｉｓｔ')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('Ｃｏｕｌｄ ｎｏｔ ｅｓｔａｂｌｉｓｈ ｃｏｎｎｅｃｔｉｏｎ')).toBe(true);
  });

  it('全角文字や絵文字に囲まれた false 文言でも false', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('＠＠＠コメントが空です＠＠＠')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('😀コメント送信を確認できませんでした😀')).toBe(false);
    expect(commentPostErrorWarrantsFrameDiscovery('✨✨公式の送信ボタンを見つけられませんでした✨✨')).toBe(false);
  });

  it('全角文字や絵文字に囲まれた true 文言でも true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('😀このフレームにはコメント欄がありません😀')).toBe(true);
    expect(commentPostErrorWarrantsFrameDiscovery('＠＠＠コメント入力欄が見つかりません＠＠＠')).toBe(true);
  });

  it('絵文字を含む無関係な文言で true', () => {
    expect(commentPostErrorWarrantsFrameDiscovery('😀 何か失敗しました 🎬')).toBe(true);
  });
});