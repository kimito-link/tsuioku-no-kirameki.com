import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  applyRecognitionResult,
  isVoiceCommentSupported,
  VOICE_COMMENT_MAX_CHARS,
} from './voiceComment.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

// 作り物の SpeechRecognitionResult（配列 + isFinal）を作る
function makeSeg(transcript, isFinal) {
  const seg = [{ transcript }];
  seg.isFinal = isFinal;
  return seg;
}

function makeSegWithAlt(alt, isFinal) {
  const seg = [alt];
  seg.isFinal = isFinal;
  return seg;
}

function makeItemResults(segs) {
  return {
    length: segs.length,
    item(i) {
      return i >= 0 && i < segs.length ? segs[i] : null;
    },
  };
}

describe('VOICE_COMMENT_MAX_CHARS', () => {
  it('250 である', () => {
    expect(VOICE_COMMENT_MAX_CHARS).toBe(250);
  });
});

describe('applyRecognitionResult: 基本動作（配列の results）', () => {
  it('結果が空のときは sessionFinals は変わらず、display は base + finals を trim したもの', () => {
    expect(applyRecognitionResult('', '', { resultIndex: 0, results: [] })).toEqual({
      sessionFinals: '',
      display: '',
    });
    expect(
      applyRecognitionResult('  下書き ', '確定済み', { resultIndex: 0, results: [] }),
    ).toEqual({
      sessionFinals: '確定済み',
      display: '下書き 確定済み',
    });
    expect(applyRecognitionResult('   ', '  ', { resultIndex: 0, results: [] })).toEqual({
      sessionFinals: '  ',
      display: '',
    });
  });

  it('isFinal の分だけが sessionFinals に足され、未確定分は display にだけ入る', () => {
    const out = applyRecognitionResult('土台:', '既確定 ', {
      resultIndex: 0,
      results: [makeSeg('新しい確定 ', true), makeSeg('まだ途中', false)],
    });
    expect(out.sessionFinals).toBe('既確定 新しい確定 ');
    expect(out.display).toBe('土台:既確定 新しい確定 まだ途中');
  });

  it('未確定だけのときは sessionFinals は元のまま', () => {
    const out = applyRecognitionResult('', '保持分', {
      resultIndex: 0,
      results: [makeSeg('途中1', false), makeSeg('途中2', false)],
    });
    expect(out.sessionFinals).toBe('保持分');
    expect(out.display).toBe('保持分途中1途中2');
  });

  it('確定だけのときは interim は空で、display は base + 確定分', () => {
    const out = applyRecognitionResult('A', '', {
      resultIndex: 0,
      results: [makeSeg('B', true), makeSeg('C', true)],
    });
    expect(out.sessionFinals).toBe('BC');
    expect(out.display).toBe('ABC');
  });

  it('確定と未確定が交互でも、display は「全ての確定分 → 全ての未確定分」の順に連結される', () => {
    const out = applyRecognitionResult('', '前', {
      resultIndex: 0,
      results: [
        makeSeg('A', true),
        makeSeg('B', false),
        makeSeg('C', true),
        makeSeg('D', false),
      ],
    });
    expect(out.sessionFinals).toBe('前AC');
    expect(out.display).toBe('前ACBD');
  });

  it('空文字の transcript は確定でも未確定でも何も足さない', () => {
    const out = applyRecognitionResult('元', '既', {
      resultIndex: 0,
      results: [makeSeg('', true), makeSeg('', false)],
    });
    expect(out.sessionFinals).toBe('既');
    expect(out.display).toBe('元既');
  });

  it('isFinal が無い / falsy な要素は未確定として扱われる', () => {
    const noFlag = [{ transcript: 'フラグ無し' }];
    const zeroFlag = makeSeg('ゼロ', 0);
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [noFlag, zeroFlag],
    });
    expect(out.sessionFinals).toBe('');
    expect(out.display).toBe('フラグ無しゼロ');
  });
});

describe('applyRecognitionResult: resultIndex', () => {
  it('resultIndex より前の要素は確定でも未確定でも見ない', () => {
    const out = applyRecognitionResult('', '既', {
      resultIndex: 2,
      results: [
        makeSeg('見ない確定', true),
        makeSeg('見ない途中', false),
        makeSeg('見る確定', true),
        makeSeg('見る途中', false),
      ],
    });
    expect(out.sessionFinals).toBe('既見る確定');
    expect(out.display).toBe('既見る確定見る途中');
  });

  it('resultIndex が results.length と等しい / より大きいときは何も足されない', () => {
    const results = [makeSeg('確定', true), makeSeg('途中', false)];
    expect(applyRecognitionResult('基', '既', { resultIndex: 2, results })).toEqual({
      sessionFinals: '既',
      display: '基既',
    });
    expect(applyRecognitionResult('基', '既', { resultIndex: 99, results })).toEqual({
      sessionFinals: '既',
      display: '基既',
    });
  });

  it('resultIndex が負のときは -1 の要素（undefined）が飛ばされ、0 以降は処理される', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: -1,
      results: [makeSeg('最初', true)],
    });
    expect(out.sessionFinals).toBe('最初');
    expect(out.display).toBe('最初');
  });
});

describe('applyRecognitionResult: item() を持つ results', () => {
  it('配列でなく item() 経由でも確定 / 未確定が同じように処理される', () => {
    const results = makeItemResults([makeSeg('確定分', true), makeSeg('途中分', false)]);
    const out = applyRecognitionResult('基', '既', { resultIndex: 0, results });
    expect(out.sessionFinals).toBe('既確定分');
    expect(out.display).toBe('基既確定分途中分');
  });

  it('item() 経由でも resultIndex より前は見ない', () => {
    const results = makeItemResults([makeSeg('見ない', true), makeSeg('見る', true)]);
    const out = applyRecognitionResult('', '', { resultIndex: 1, results });
    expect(out.sessionFinals).toBe('見る');
    expect(out.display).toBe('見る');
  });

  it('item が関数のときは添字アクセスではなく item の戻り値が使われる', () => {
    const results = {
      length: 1,
      0: makeSeg('添字側', true),
      item: () => makeSeg('item側', true),
    };
    const out = applyRecognitionResult('', '', { resultIndex: 0, results });
    expect(out.sessionFinals).toBe('item側');
    expect(out.display).toBe('item側');
  });

  it('item() が null / undefined を返す要素は飛ばされる', () => {
    const results = {
      length: 3,
      item: (i) => [null, undefined, makeSeg('残る', true)][i],
    };
    const out = applyRecognitionResult('', '', { resultIndex: 0, results });
    expect(out.sessionFinals).toBe('残る');
    expect(out.display).toBe('残る');
  });

  it('item が関数でない値のときは添字アクセスにフォールバックする', () => {
    const results = {
      length: 1,
      item: 'not-a-function',
      0: makeSeg('添字分', true),
    };
    const out = applyRecognitionResult('', '', { resultIndex: 0, results });
    expect(out.sessionFinals).toBe('添字分');
    expect(out.display).toBe('添字分');
  });
});

describe('applyRecognitionResult: 異常な要素・欠けた要素', () => {
  it('要素が null / undefined / 疎（穴）の配列でも飛ばして残りを処理する', () => {
    const sparse = [];
    sparse[2] = makeSeg('疎の確定', true);
    expect(sparse.length).toBe(3);

    expect(
      applyRecognitionResult('', '', {
        resultIndex: 0,
        results: [null, undefined, makeSeg('残る', false)],
      }),
    ).toEqual({ sessionFinals: '', display: '残る' });

    expect(applyRecognitionResult('', '', { resultIndex: 0, results: sparse })).toEqual({
      sessionFinals: '疎の確定',
      display: '疎の確定',
    });
  });

  it('seg[0] が無い要素は空文字扱いで飛ばされる（確定でも何も足さない）', () => {
    const emptySeg = [];
    emptySeg.isFinal = true;
    const objectSeg = { isFinal: true, length: 0 };
    const out = applyRecognitionResult('', '既', {
      resultIndex: 0,
      results: [emptySeg, objectSeg, makeSeg('後続', true)],
    });
    expect(out.sessionFinals).toBe('既後続');
    expect(out.display).toBe('既後続');
  });

  it('seg[0] が null / undefined、transcript が無い / null / undefined のときは空文字扱い', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [
        makeSegWithAlt(null, true),
        makeSegWithAlt(undefined, true),
        makeSegWithAlt({}, true),
        makeSegWithAlt({ transcript: null }, true),
        makeSegWithAlt({ transcript: undefined }, false),
        makeSeg('有効', true),
      ],
    });
    expect(out.sessionFinals).toBe('有効');
    expect(out.display).toBe('有効');
  });

  it('transcript が文字列でない値（数値）のときは文字列化されて足される', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSegWithAlt({ transcript: 123 }, true)],
    });
    expect(out.sessionFinals).toBe('123');
    expect(out.display).toBe('123');
  });
});

describe('applyRecognitionResult: trim と 250 文字切り', () => {
  it('display の前後の空白だけが trim され、中間の空白は残る', () => {
    const out = applyRecognitionResult('  前 半分 ', '', {
      resultIndex: 0,
      results: [makeSeg('後 半分  ', true)],
    });
    expect(out.sessionFinals).toBe('後 半分  ');
    expect(out.display).toBe('前 半分 後 半分');
  });

  it('ちょうど 249 / 250 文字は切られず、251 文字は 250 文字に切られる', () => {
    const run = (n) =>
      applyRecognitionResult('', '', {
        resultIndex: 0,
        results: [makeSeg('a'.repeat(n), true)],
      });
    expect(run(249).display).toBe('a'.repeat(249));
    expect(run(250).display).toBe('a'.repeat(250));
    expect(run(250).display).toHaveLength(250);
    expect(run(251).display).toBe('a'.repeat(250));
    expect(run(251).display).toHaveLength(250);
  });

  it('sessionFinals は切られない（251 文字以上でも全文が返る）', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSeg('a'.repeat(251), true)],
    });
    expect(out.sessionFinals).toBe('a'.repeat(251));
    expect(out.sessionFinals).toHaveLength(251);
    expect(out.display).toHaveLength(250);
  });

  it('巨大な値でも display は 250 文字、sessionFinals は全文', () => {
    const huge = 'x'.repeat(10000);
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSeg(huge, true)],
    });
    expect(out.sessionFinals).toBe(huge);
    expect(out.sessionFinals).toHaveLength(10000);
    expect(out.display).toBe('x'.repeat(250));
  });

  it('trim は slice より先に行われる（先頭の空白は 250 文字に数えない）', () => {
    const out = applyRecognitionResult('   ', '', {
      resultIndex: 0,
      results: [makeSeg('a'.repeat(251), true)],
    });
    expect(out.display).toBe('a'.repeat(250));
    expect(out.display).toHaveLength(250);
  });

  it('末尾の空白は trim で消えるため、切り捨て前に長さが縮む', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSeg('a'.repeat(249) + '   ', true)],
    });
    expect(out.sessionFinals).toBe('a'.repeat(249) + '   ');
    expect(out.display).toBe('a'.repeat(249));
    expect(out.display).toHaveLength(249);
  });

  it('切り捨ては base + 既確定 + 新確定 + 未確定 の合計に対して行われる', () => {
    const out = applyRecognitionResult('b'.repeat(100), 'f'.repeat(100), {
      resultIndex: 0,
      results: [makeSeg('n'.repeat(100), true)],
    });
    expect(out.sessionFinals).toBe('f'.repeat(100) + 'n'.repeat(100));
    expect(out.display).toBe('b'.repeat(100) + 'f'.repeat(100) + 'n'.repeat(50));
    expect(out.display).toHaveLength(250);
  });

  it('未確定分も display の 250 文字に数えるが sessionFinals には入らない', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSeg('i'.repeat(251), false)],
    });
    expect(out.sessionFinals).toBe('');
    expect(out.display).toBe('i'.repeat(250));
  });
});

describe('applyRecognitionResult: 全角文字と絵文字', () => {
  it('全角文字は 1 文字 = 長さ 1 として 250 文字で切られる', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSeg('あ'.repeat(251), true)],
    });
    expect(out.sessionFinals).toBe('あ'.repeat(251));
    expect(out.display).toBe('あ'.repeat(250));
    expect(out.display).toHaveLength(250);
  });

  it('全角の混在テキストはそのまま保持される', () => {
    const out = applyRecognitionResult('漢字', '', {
      resultIndex: 0,
      results: [makeSeg('テスト１２３', true), makeSeg('途中', false)],
    });
    expect(out.sessionFinals).toBe('テスト１２３');
    expect(out.display).toBe('漢字テスト１２３途中');
  });

  it('絵文字はサロゲートペアで長さ 2、125 個でちょうど 250 になる', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSeg('😀'.repeat(125), true)],
    });
    expect(out.display).toBe('😀'.repeat(125));
    expect(out.display).toHaveLength(250);
  });

  it('絵文字 126 個は 125 個（250）に切られ、ペアの途中では切れない', () => {
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSeg('😀'.repeat(126), true)],
    });
    expect(out.sessionFinals).toBe('😀'.repeat(126));
    expect(out.display).toBe('😀'.repeat(125));
    expect(out.display).toHaveLength(250);
  });

  it('切断位置がサロゲートペアの途中に来ると、実装どおり上位サロゲートだけが残る', () => {
    // 'a'(1) + '😀'×124(248) = 249 の次に次の絵文字の上位サロゲートが 250 文字目に入る
    const out = applyRecognitionResult('', '', {
      resultIndex: 0,
      results: [makeSeg('a' + '😀'.repeat(130), true)],
    });
    expect(out.display).toHaveLength(250);
    expect(out.display).toBe('a' + '😀'.repeat(124) + '\uD83D');
    expect(out.display.charCodeAt(249)).toBe(0xd83d);
  });

  it('絵文字を含む未確定分も display にだけ入る', () => {
    const out = applyRecognitionResult('', '確定🎉', {
      resultIndex: 0,
      results: [makeSeg('途中😀', false)],
    });
    expect(out.sessionFinals).toBe('確定🎉');
    expect(out.display).toBe('確定🎉途中😀');
  });
});

describe('isVoiceCommentSupported', () => {
  it('window が無いときは false', () => {
    vi.stubGlobal('window', undefined);
    expect(isVoiceCommentSupported()).toBe(false);
  });

  it('window はあるが認識コンストラクタが無いときは false', () => {
    vi.stubGlobal('window', {});
    expect(isVoiceCommentSupported()).toBe(false);
    vi.stubGlobal('window', { SpeechRecognition: undefined, webkitSpeechRecognition: undefined });
    expect(isVoiceCommentSupported()).toBe(false);
  });

  it('SpeechRecognition が関数のときは true', () => {
    vi.stubGlobal('window', { SpeechRecognition: function SpeechRecognition() {} });
    expect(isVoiceCommentSupported()).toBe(true);
  });

  it('SpeechRecognition がクラス（typeof は function）のときも true', () => {
    vi.stubGlobal('window', { SpeechRecognition: class {} });
    expect(isVoiceCommentSupported()).toBe(true);
  });

  it('webkitSpeechRecognition だけが関数のときも true', () => {
    vi.stubGlobal('window', { webkitSpeechRecognition: () => {} });
    expect(isVoiceCommentSupported()).toBe(true);
  });

  it('SpeechRecognition が falsy な値なら webkitSpeechRecognition にフォールバックする', () => {
    for (const falsy of [undefined, null, '', 0, false]) {
      vi.stubGlobal('window', {
        SpeechRecognition: falsy,
        webkitSpeechRecognition: function webkitSpeechRecognition() {},
      });
      expect(isVoiceCommentSupported()).toBe(true);
    }
  });

  it('コンストラクタが関数でない値のときは false', () => {
    for (const bad of [123, 'SpeechRecognition', {}, [], true]) {
      vi.stubGlobal('window', { SpeechRecognition: bad });
      expect(isVoiceCommentSupported()).toBe(false);
    }
    vi.stubGlobal('window', { webkitSpeechRecognition: 123 });
    expect(isVoiceCommentSupported()).toBe(false);
  });

  it('SpeechRecognition が truthy な非関数だと webkit 側が関数でも false（|| で先に選ばれる）', () => {
    vi.stubGlobal('window', {
      SpeechRecognition: 'not-a-function',
      webkitSpeechRecognition: function webkitSpeechRecognition() {},
    });
    expect(isVoiceCommentSupported()).toBe(false);
  });

  it('SpeechRecognition が関数なら webkit 側が非関数でも true', () => {
    vi.stubGlobal('window', {
      SpeechRecognition: function SpeechRecognition() {},
      webkitSpeechRecognition: 123,
    });
    expect(isVoiceCommentSupported()).toBe(true);
  });
});