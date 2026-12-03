import { describe, it, expect } from 'vitest';
import { computePseudoLvForVideoId, isYtPseudoLvShape } from './ytPseudoLv.js';

describe('computePseudoLvForVideoId', () => {
  it('空文字は空文字を返す', () => {
    expect(computePseudoLvForVideoId('')).toBe('');
  });

  it('null / undefined は空文字を返す', () => {
    expect(computePseudoLvForVideoId(null)).toBe('');
    expect(computePseudoLvForVideoId(undefined)).toBe('');
    expect(computePseudoLvForVideoId()).toBe('');
  });

  it('falsy な 0 / false / NaN は空文字を返す', () => {
    expect(computePseudoLvForVideoId(0)).toBe('');
    expect(computePseudoLvForVideoId(false)).toBe('');
    expect(computePseudoLvForVideoId(NaN)).toBe('');
  });

  it('空配列は String 化すると空文字になるため空文字を返す', () => {
    expect(computePseudoLvForVideoId([])).toBe('');
  });

  it('1文字の作り物の入力に対する決まった値を返す', () => {
    expect(computePseudoLvForVideoId('a')).toBe('lv902220347562');
    expect(computePseudoLvForVideoId('A')).toBe('lv918412463434');
    expect(computePseudoLvForVideoId('0')).toBe('lv922063914871');
    expect(computePseudoLvForVideoId('-')).toBe('lv913016910854');
    expect(computePseudoLvForVideoId('_')).toBe('lv926030797660');
  });

  it('短い文字列に対する決まった値を返す', () => {
    expect(computePseudoLvForVideoId('abc')).toBe('lv920331194495');
    expect(computePseudoLvForVideoId('test')).toBe('lv973445283281');
    expect(computePseudoLvForVideoId('TEST')).toBe('lv949509159249');
  });

  it('大文字小文字を区別する', () => {
    expect(computePseudoLvForVideoId('test')).not.toBe(computePseudoLvForVideoId('TEST'));
    expect(computePseudoLvForVideoId('aaaaaaaaaaa')).toBe('lv988890315542');
    expect(computePseudoLvForVideoId('AAAAAAAAAAA')).toBe('lv903130126198');
    expect(computePseudoLvForVideoId('aaaaaaaaaaa')).not.toBe(computePseudoLvForVideoId('AAAAAAAAAAA'));
  });

  it('11文字の作り物の videoId に対する決まった値を返す', () => {
    expect(computePseudoLvForVideoId('fakeVideo01')).toBe('lv980660054898');
    expect(computePseudoLvForVideoId('FAKE-VIDEO_')).toBe('lv969563269465');
    expect(computePseudoLvForVideoId('00000000000')).toBe('lv964871297231');
    expect(computePseudoLvForVideoId('___________')).toBe('lv925068861272');
    expect(computePseudoLvForVideoId('-----------')).toBe('lv936190715354');
    expect(computePseudoLvForVideoId('12345678901')).toBe('lv958831525359');
  });

  it('同じ入力では常に同じ結果を返す', () => {
    expect(computePseudoLvForVideoId('fakeVideo01')).toBe(computePseudoLvForVideoId('fakeVideo01'));
    expect(computePseudoLvForVideoId('abc')).toBe(computePseudoLvForVideoId('abc'));
  });

  it('異なる入力では異なる結果を返す', () => {
    expect(computePseudoLvForVideoId('fakeVideo01')).not.toBe(computePseudoLvForVideoId('fakeVideo02'));
    expect(computePseudoLvForVideoId('a')).not.toBe(computePseudoLvForVideoId('A'));
  });

  it('前後の空白を除去せず、そのままハッシュ対象にする', () => {
    expect(computePseudoLvForVideoId(' ')).toBe('lv980159356935');
    expect(computePseudoLvForVideoId('  ')).toBe('lv923533183083');
    expect(computePseudoLvForVideoId('fakeVideo01 ')).toBe('lv930268045450');
    expect(computePseudoLvForVideoId(' fakeVideo01')).toBe('lv949346559542');
    expect(computePseudoLvForVideoId('fakeVideo01 ')).not.toBe(computePseudoLvForVideoId('fakeVideo01'));
    expect(computePseudoLvForVideoId(' fakeVideo01')).not.toBe(computePseudoLvForVideoId('fakeVideo01'));
  });

  it('タブや改行もそのままハッシュ対象にする', () => {
    expect(computePseudoLvForVideoId('\t')).toBe('lv939684916210');
    expect(computePseudoLvForVideoId('\n')).toBe('lv972541138581');
  });

  it('数値は文字列化してからハッシュする', () => {
    expect(computePseudoLvForVideoId(123)).toBe('lv998011208879');
    expect(computePseudoLvForVideoId(123)).toBe(computePseudoLvForVideoId('123'));
    expect(computePseudoLvForVideoId(true)).toBe('lv915621272849');
  });

  it('配列やオブジェクトは文字列化してからハッシュする', () => {
    expect(computePseudoLvForVideoId(['a'])).toBe('lv902220347562');
    expect(computePseudoLvForVideoId(['a'])).toBe(computePseudoLvForVideoId('a'));
    expect(computePseudoLvForVideoId({})).toBe('lv957727359821');
  });

  it('日本語・全角文字に対する決まった値を返す', () => {
    expect(computePseudoLvForVideoId('あいうえおかきくけこさ')).toBe('lv983349907719');
    expect(computePseudoLvForVideoId('全角テスト動画０１')).toBe('lv908421401565');
    expect(computePseudoLvForVideoId('ＡＢＣ')).toBe('lv955147977791');
    expect(computePseudoLvForVideoId('ABC')).toBe('lv966763393311');
    expect(computePseudoLvForVideoId('ＡＢＣ')).not.toBe(computePseudoLvForVideoId('ABC'));
  });

  it('絵文字に対する決まった値を返す（サロゲートペア単位で処理される）', () => {
    expect(computePseudoLvForVideoId('😀')).toBe('lv936472803742');
    expect(computePseudoLvForVideoId('😀😀😀')).toBe('lv947504350710');
    expect(computePseudoLvForVideoId('a😀b')).toBe('lv914209169689');
  });

  it('lv の形をした文字列も通常の videoId としてハッシュする', () => {
    expect(computePseudoLvForVideoId('lv900000000000')).toBe('lv969934259496');
  });

  it('巨大な入力でも lv9 + 11桁の形で決まった値を返す', () => {
    expect(computePseudoLvForVideoId('a'.repeat(100))).toBe('lv938585374411');
    expect(computePseudoLvForVideoId('x'.repeat(1000))).toBe('lv970661828723');
    expect(computePseudoLvForVideoId('あ'.repeat(50))).toBe('lv947557194707');
  });

  it('空文字以外の戻り値は常に isYtPseudoLvShape を満たす', () => {
    const inputs = [
      'a',
      'abc',
      'fakeVideo01',
      'FAKE-VIDEO_',
      'あいうえおかきくけこさ',
      '全角テスト動画０１',
      '😀',
      ' ',
      'a'.repeat(1000),
    ];
    for (const input of inputs) {
      const result = computePseudoLvForVideoId(input);
      expect(result).toMatch(/^lv9\d{11}$/);
      expect(result).toHaveLength(14);
      expect(isYtPseudoLvShape(result)).toBe(true);
    }
  });
});

describe('isYtPseudoLvShape', () => {
  it('lv9 + 11桁の数字は true', () => {
    expect(isYtPseudoLvShape('lv900000000000')).toBe(true);
    expect(isYtPseudoLvShape('lv999999999999')).toBe(true);
    expect(isYtPseudoLvShape('lv912345678901')).toBe(true);
  });

  it('大文字小文字を区別しない', () => {
    expect(isYtPseudoLvShape('LV900000000000')).toBe(true);
    expect(isYtPseudoLvShape('Lv912345678901')).toBe(true);
  });

  it('桁数が違うものは false', () => {
    expect(isYtPseudoLvShape('lv91234567890')).toBe(false);
    expect(isYtPseudoLvShape('lv9123456789012')).toBe(false);
    expect(isYtPseudoLvShape('lv9000000000000')).toBe(false);
    expect(isYtPseudoLvShape('lv9')).toBe(false);
    expect(isYtPseudoLvShape('lv')).toBe(false);
  });

  it('先頭が lv9 でないものは false', () => {
    expect(isYtPseudoLvShape('lv812345678901')).toBe(false);
    expect(isYtPseudoLvShape('lv012345678901')).toBe(false);
    expect(isYtPseudoLvShape('900000000000')).toBe(false);
    expect(isYtPseudoLvShape('av900000000000')).toBe(false);
  });

  it('数字以外の文字を含むものは false', () => {
    expect(isYtPseudoLvShape('lv90000000000a')).toBe(false);
    expect(isYtPseudoLvShape('lv90000000000あ')).toBe(false);
    expect(isYtPseudoLvShape('lv90000000000😀')).toBe(false);
    expect(isYtPseudoLvShape('lv9００００００００００')).toBe(false);
  });

  it('前後の空白や改行があるものは false', () => {
    expect(isYtPseudoLvShape(' lv900000000000')).toBe(false);
    expect(isYtPseudoLvShape('lv900000000000 ')).toBe(false);
    expect(isYtPseudoLvShape('lv900000000000\n')).toBe(false);
    expect(isYtPseudoLvShape('\tlv900000000000')).toBe(false);
  });

  it('空文字・null・undefined は false', () => {
    expect(isYtPseudoLvShape('')).toBe(false);
    expect(isYtPseudoLvShape(null)).toBe(false);
    expect(isYtPseudoLvShape(undefined)).toBe(false);
    expect(isYtPseudoLvShape()).toBe(false);
  });

  it('文字列でない入力は文字列化されて判定され、形に合わなければ false', () => {
    expect(isYtPseudoLvShape(0)).toBe(false);
    expect(isYtPseudoLvShape(900000000000)).toBe(false);
    expect(isYtPseudoLvShape(false)).toBe(false);
    expect(isYtPseudoLvShape(true)).toBe(false);
    expect(isYtPseudoLvShape({})).toBe(false);
    expect(isYtPseudoLvShape([])).toBe(false);
  });
});
