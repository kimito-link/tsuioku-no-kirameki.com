import { describe, expect, it } from 'vitest';
import { isStatValuePlaceholderText, statTextHasNoObtainableNumber } from './liveStatValuePlaceholder.js';

describe('statTextHasNoObtainableNumber（数が取れない欄を隠す判定）', () => {
  it('空・空白だけ・null・undefined は隠す', () => {
    expect(statTextHasNoObtainableNumber('')).toBe(true);
    expect(statTextHasNoObtainableNumber(' ')).toBe(true);
    expect(statTextHasNoObtainableNumber('\t\n')).toBe(true);
    expect(statTextHasNoObtainableNumber('　')).toBe(true);
    expect(statTextHasNoObtainableNumber(null)).toBe(true);
    expect(statTextHasNoObtainableNumber(undefined)).toBe(true);
  });

  it('各種ダッシュだけの欄は隠す（前後の空白・全角空白も除いて判定）', () => {
    expect(statTextHasNoObtainableNumber('—')).toBe(true);
    expect(statTextHasNoObtainableNumber('-')).toBe(true);
    expect(statTextHasNoObtainableNumber('–')).toBe(true);
    expect(statTextHasNoObtainableNumber('−')).toBe(true);
    expect(statTextHasNoObtainableNumber(' — ')).toBe(true);
    expect(statTextHasNoObtainableNumber('　–　')).toBe(true);
  });

  it('ダッシュで始まり数字が無い説明は隠す', () => {
    expect(statTextHasNoObtainableNumber('— 非公開')).toBe(true);
    expect(statTextHasNoObtainableNumber('- 非公開')).toBe(true);
    expect(statTextHasNoObtainableNumber('–（取得不可）')).toBe(true);
    expect(statTextHasNoObtainableNumber('—　非公開')).toBe(true);
  });

  // BUG: '−' だけなら隠すのに、'− 非公開' は先頭ダッシュの判定から '−' が漏れていて隠れない
  it.fails('マイナス記号で始まり数字が無い説明も隠す', () => {
    expect(statTextHasNoObtainableNumber('− 非公開')).toBe(true);
    expect(statTextHasNoObtainableNumber('−（取得不可）')).toBe(true);
  });

  it('ダッシュで始まっても数字があれば残す（全角数字も数字として見る）', () => {
    expect(statTextHasNoObtainableNumber('–3')).toBe(false);
    expect(statTextHasNoObtainableNumber('-3')).toBe(false);
    expect(statTextHasNoObtainableNumber('—3')).toBe(false);
    expect(statTextHasNoObtainableNumber('−3')).toBe(false);
    expect(statTextHasNoObtainableNumber('– 3')).toBe(false);
    expect(statTextHasNoObtainableNumber('— ０')).toBe(false);
    expect(statTextHasNoObtainableNumber('-１２３')).toBe(false);
  });

  it('読み込み中・計測中・時間・金額は残す', () => {
    expect(statTextHasNoObtainableNumber('読み込み中')).toBe(false);
    expect(statTextHasNoObtainableNumber('計測中…')).toBe(false);
    expect(statTextHasNoObtainableNumber('2時間36分')).toBe(false);
    expect(statTextHasNoObtainableNumber('約¥1,200')).toBe(false);
  });

  it('0 は読めた数として残す（文字列でも数値でも、全角でも）', () => {
    expect(statTextHasNoObtainableNumber('0')).toBe(false);
    expect(statTextHasNoObtainableNumber(0)).toBe(false);
    expect(statTextHasNoObtainableNumber('０')).toBe(false);
    expect(statTextHasNoObtainableNumber('1,234')).toBe(false);
    expect(statTextHasNoObtainableNumber('~250')).toBe(false);
  });

  it('ダッシュで始まらない説明は、数字が無くても隠さない', () => {
    expect(statTextHasNoObtainableNumber('非公開')).toBe(false);
    expect(statTextHasNoObtainableNumber('（取得不可）')).toBe(false);
  });

  it('全角空白で囲まれた全角数字は残す', () => {
    expect(statTextHasNoObtainableNumber('　１，２３４　')).toBe(false);
  });
});

describe('isStatValuePlaceholderText（小さい字にする判定）', () => {
  it('空・空白だけ・null・undefined・ダッシュ系は小さい字にする', () => {
    expect(isStatValuePlaceholderText('')).toBe(true);
    expect(isStatValuePlaceholderText(' ')).toBe(true);
    expect(isStatValuePlaceholderText('　')).toBe(true);
    expect(isStatValuePlaceholderText(null)).toBe(true);
    expect(isStatValuePlaceholderText(undefined)).toBe(true);
    expect(isStatValuePlaceholderText('—')).toBe(true);
    expect(isStatValuePlaceholderText('-')).toBe(true);
    expect(isStatValuePlaceholderText('–')).toBe(true);
    expect(isStatValuePlaceholderText('−')).toBe(true);
    expect(isStatValuePlaceholderText('— 非公開')).toBe(true);
    expect(isStatValuePlaceholderText('（取得不可）')).toBe(true);
  });

  it('カンマ区切り・先頭~・0 は数値扱いで小さい字にしない', () => {
    expect(isStatValuePlaceholderText('1,234')).toBe(false);
    expect(isStatValuePlaceholderText('~250')).toBe(false);
    expect(isStatValuePlaceholderText('0')).toBe(false);
    expect(isStatValuePlaceholderText(0)).toBe(false);
    expect(isStatValuePlaceholderText('193')).toBe(false);
    expect(isStatValuePlaceholderText('1，234')).toBe(false);
  });

  it('前後の半角・全角空白は除いて数値判定する', () => {
    expect(isStatValuePlaceholderText(' ~250 ')).toBe(false);
    expect(isStatValuePlaceholderText('　1,234　')).toBe(false);
  });

  it('数字を含んでいても純粋な数値表記でなければ小さい字にする', () => {
    expect(isStatValuePlaceholderText('読み込み中')).toBe(true);
    expect(isStatValuePlaceholderText('計測中…')).toBe(true);
    expect(isStatValuePlaceholderText('2時間36分')).toBe(true);
    expect(isStatValuePlaceholderText('約¥1,200')).toBe(true);
    expect(isStatValuePlaceholderText('–3')).toBe(true);
    expect(isStatValuePlaceholderText('-3')).toBe(true);
    expect(isStatValuePlaceholderText('~ 250')).toBe(true);
    expect(isStatValuePlaceholderText('1 234')).toBe(true);
  });

  it('全角数字・全角チルダは数値扱いにならず小さい字にする', () => {
    expect(isStatValuePlaceholderText('１２３')).toBe(true);
    expect(isStatValuePlaceholderText('１，２３４')).toBe(true);
    expect(isStatValuePlaceholderText('～250')).toBe(true);
  });
});

describe('2つの判定の違い（隠す判定と小さい字にする判定）', () => {
  it('空とダッシュ説明は、隠しもするし小さい字にもする', () => {
    expect(statTextHasNoObtainableNumber('')).toBe(true);
    expect(isStatValuePlaceholderText('')).toBe(true);
    expect(statTextHasNoObtainableNumber('— 非公開')).toBe(true);
    expect(isStatValuePlaceholderText('— 非公開')).toBe(true);
  });

  it('読み込み中・時間・金額・ダッシュ付き数字は、残すが小さい字にする', () => {
    expect(statTextHasNoObtainableNumber('読み込み中')).toBe(false);
    expect(isStatValuePlaceholderText('読み込み中')).toBe(true);
    expect(statTextHasNoObtainableNumber('計測中…')).toBe(false);
    expect(isStatValuePlaceholderText('計測中…')).toBe(true);
    expect(statTextHasNoObtainableNumber('2時間36分')).toBe(false);
    expect(isStatValuePlaceholderText('2時間36分')).toBe(true);
    expect(statTextHasNoObtainableNumber('約¥1,200')).toBe(false);
    expect(isStatValuePlaceholderText('約¥1,200')).toBe(true);
    expect(statTextHasNoObtainableNumber('–3')).toBe(false);
    expect(isStatValuePlaceholderText('–3')).toBe(true);
    expect(statTextHasNoObtainableNumber('１２３')).toBe(false);
    expect(isStatValuePlaceholderText('１２３')).toBe(true);
  });

  it('純粋な数値表記は、残して大きい字のままにする', () => {
    expect(statTextHasNoObtainableNumber('1,234')).toBe(false);
    expect(isStatValuePlaceholderText('1,234')).toBe(false);
    expect(statTextHasNoObtainableNumber('~250')).toBe(false);
    expect(isStatValuePlaceholderText('~250')).toBe(false);
    expect(statTextHasNoObtainableNumber('0')).toBe(false);
    expect(isStatValuePlaceholderText('0')).toBe(false);
  });
});
