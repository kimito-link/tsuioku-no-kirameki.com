import { describe, it, expect } from 'vitest';
import {
  parseYtChatClock,
  ytPostedAtFromClock,
  parseYtReplayOffsetSec,
  ytReplayPostedAt,
} from './ytPostedAt.js';

describe('parseYtChatClock', () => {
  it('24時間表記の基本形を読む', () => {
    expect(parseYtChatClock('0:25')).toEqual({ h: 0, m: 25 });
    expect(parseYtChatClock('0:00')).toEqual({ h: 0, m: 0 });
    expect(parseYtChatClock('00:00')).toEqual({ h: 0, m: 0 });
    expect(parseYtChatClock('7:05')).toEqual({ h: 7, m: 5 });
    expect(parseYtChatClock('07:05')).toEqual({ h: 7, m: 5 });
    expect(parseYtChatClock('9:59')).toEqual({ h: 9, m: 59 });
    expect(parseYtChatClock('12:00')).toEqual({ h: 12, m: 0 });
    expect(parseYtChatClock('13:05')).toEqual({ h: 13, m: 5 });
    expect(parseYtChatClock('23:59')).toEqual({ h: 23, m: 59 });
  });

  it('AM / 午前 は12を0にする', () => {
    expect(parseYtChatClock('12:25 AM')).toEqual({ h: 0, m: 25 });
    expect(parseYtChatClock('12:00 AM')).toEqual({ h: 0, m: 0 });
    expect(parseYtChatClock('12:30 am')).toEqual({ h: 0, m: 30 });
    expect(parseYtChatClock('午前12:30')).toEqual({ h: 0, m: 30 });
    expect(parseYtChatClock('午前0:25')).toEqual({ h: 0, m: 25 });
    expect(parseYtChatClock('1:05 AM')).toEqual({ h: 1, m: 5 });
    expect(parseYtChatClock('11:59 Am')).toEqual({ h: 11, m: 59 });
  });

  it('PM / 午後 は12を0にしてから+12する', () => {
    expect(parseYtChatClock('12:00 PM')).toEqual({ h: 12, m: 0 });
    expect(parseYtChatClock('12:30 pm')).toEqual({ h: 12, m: 30 });
    expect(parseYtChatClock('午後1:05')).toEqual({ h: 13, m: 5 });
    expect(parseYtChatClock('午後12:00')).toEqual({ h: 12, m: 0 });
    expect(parseYtChatClock('1:05 Pm')).toEqual({ h: 13, m: 5 });
    expect(parseYtChatClock('11:59 PM')).toEqual({ h: 23, m: 59 });
    // 0時台に PM が付くと 12時台になる（実装どおり）
    expect(parseYtChatClock('午後0:25')).toEqual({ h: 12, m: 25 });
    expect(parseYtChatClock('0:25 PM')).toEqual({ h: 12, m: 25 });
  });

  it('AMとPMの両方がある場合はPM扱いで+12する', () => {
    expect(parseYtChatClock('1:05 AM PM')).toEqual({ h: 13, m: 5 });
  });

  it('12時間表記で13以上はnull', () => {
    expect(parseYtChatClock('13:05 PM')).toBeNull();
    expect(parseYtChatClock('13:05 AM')).toBeNull();
    expect(parseYtChatClock('午後13:05')).toBeNull();
    expect(parseYtChatClock('23:59 PM')).toBeNull();
  });

  it('範囲外の時・分はnull', () => {
    expect(parseYtChatClock('24:00')).toBeNull();
    expect(parseYtChatClock('25:00')).toBeNull();
    expect(parseYtChatClock('99:00')).toBeNull();
    expect(parseYtChatClock('0:60')).toBeNull();
    expect(parseYtChatClock('23:60')).toBeNull();
    expect(parseYtChatClock('12:60 PM')).toBeNull();
    expect(parseYtChatClock('999:59')).toBeNull();
  });

  it('空・null・undefined・読めない文字列はnull', () => {
    expect(parseYtChatClock('')).toBeNull();
    expect(parseYtChatClock('   ')).toBeNull();
    expect(parseYtChatClock(null)).toBeNull();
    expect(parseYtChatClock(undefined)).toBeNull();
    expect(parseYtChatClock('abc')).toBeNull();
    expect(parseYtChatClock('時刻')).toBeNull();
    expect(parseYtChatClock(':05')).toBeNull();
    expect(parseYtChatClock('1:')).toBeNull();
    expect(parseYtChatClock('1:0')).toBeNull();
    expect(parseYtChatClock('1:5')).toBeNull();
    expect(parseYtChatClock('2 : 03')).toBeNull();
  });

  it('空白を詰めて前後の空白や文章中の時刻を読む', () => {
    expect(parseYtChatClock('  2:03  ')).toEqual({ h: 2, m: 3 });
    expect(parseYtChatClock('\t\n 2:03 \n')).toEqual({ h: 2, m: 3 });
    expect(parseYtChatClock('abc 1:02 xyz')).toEqual({ h: 1, m: 2 });
    expect(parseYtChatClock('synthetic 14:05 text')).toEqual({ h: 14, m: 5 });
    expect(parseYtChatClock('午後  1:05')).toEqual({ h: 13, m: 5 });
  });

  it('最初の一致だけを使う・末尾の余分な数字は分の一部までで切れる', () => {
    expect(parseYtChatClock('1:02 3:04')).toEqual({ h: 1, m: 2 });
    expect(parseYtChatClock('1:000')).toEqual({ h: 1, m: 0 });
    expect(parseYtChatClock('12:345')).toEqual({ h: 12, m: 34 });
    // 先頭の余分な桁をずらして 23:45 として一致する
    expect(parseYtChatClock('123:45')).toEqual({ h: 23, m: 45 });
    // マイナス記号は無視され 1:05 として一致する
    expect(parseYtChatClock('-1:05')).toEqual({ h: 1, m: 5 });
  });

  it('全角文字・絵文字を含む入力', () => {
    expect(parseYtChatClock('１２:３４')).toBeNull();
    expect(parseYtChatClock('１２：３４')).toBeNull();
    expect(parseYtChatClock('😀')).toBeNull();
    expect(parseYtChatClock('😀 9:05 😀')).toEqual({ h: 9, m: 5 });
    expect(parseYtChatClock('9:05🎉')).toEqual({ h: 9, m: 5 });
  });

  it('数値など文字列でない入力は読めなければnull', () => {
    expect(parseYtChatClock(0)).toBeNull();
    expect(parseYtChatClock(123)).toBeNull();
  });
});

describe('ytPostedAtFromClock', () => {
  const recAt = (day, h, m, s = 0) =>
    new Date(2026, 0, day, h, m, s).getTime();

  it('表示時刻が少し前ならその分（秒0）を返す', () => {
    const rec = recAt(2, 0, 30, 0);
    // 5分前
    expect(ytPostedAtFromClock('12:25 AM', rec)).toBe(recAt(2, 0, 25, 0));
    expect(ytPostedAtFromClock('0:28', rec)).toBe(recAt(2, 0, 28, 0));
    expect(ytPostedAtFromClock('0:00', rec)).toBe(recAt(2, 0, 0, 0));
  });

  it('差が90秒以内ならrecordedAtをそのまま返す', () => {
    const rec = recAt(2, 0, 30, 0);
    expect(ytPostedAtFromClock('0:29', rec)).toBe(rec);
    expect(ytPostedAtFromClock('0:30', rec)).toBe(rec);
    // ちょうど90秒
    const rec90 = recAt(2, 0, 31, 30);
    expect(ytPostedAtFromClock('0:30', rec90)).toBe(rec90);
    // 91秒なら表示時刻を返す
    const rec91 = recAt(2, 0, 31, 31);
    expect(ytPostedAtFromClock('0:30', rec91)).toBe(recAt(2, 0, 30, 0));
  });

  it('表示時刻が受け取りより1分より後なら前の日とみなす', () => {
    const rec = recAt(2, 0, 30, 0);
    // 前の日 23:50 = 40分前
    expect(ytPostedAtFromClock('23:50', rec)).toBe(recAt(1, 23, 50, 0));
    expect(ytPostedAtFromClock('23:59', rec)).toBe(recAt(1, 23, 59, 0));
  });

  it('表示時刻が受け取りより最大で1分後までなら当日のまま扱いrecordedAtを返す', () => {
    const rec = recAt(2, 0, 30, 0);
    expect(ytPostedAtFromClock('0:31', rec)).toBe(rec);
    // 2分後は前の日に倒れるが12時間より前になるので使わない
    expect(ytPostedAtFromClock('0:32', rec)).toBe(rec);
  });

  it('12時間より前になる表示は使わずrecordedAtを返す', () => {
    const rec = recAt(2, 0, 30, 0);
    // 前の日の11:00は13時間半前
    expect(ytPostedAtFromClock('11:00 AM', rec)).toBe(rec);
    expect(ytPostedAtFromClock('11:00', rec)).toBe(rec);
    // 前の日の 12:29 は12時間1分前
    expect(ytPostedAtFromClock('12:29 PM', rec)).toBe(rec);
  });

  it('ちょうど12時間前は表示時刻を返す', () => {
    const rec = recAt(2, 0, 30, 0);
    // 前の日の 12:30 はちょうど12時間前
    expect(ytPostedAtFromClock('12:30 PM', rec)).toBe(recAt(1, 12, 30, 0));
    const noon = recAt(2, 12, 0, 0);
    expect(ytPostedAtFromClock('0:00', noon)).toBe(recAt(2, 0, 0, 0));
    // 12時間+1秒前は使わない
    const noonPlus = recAt(2, 12, 0, 1);
    expect(ytPostedAtFromClock('0:00', noonPlus)).toBe(noonPlus);
  });

  it('読めない表示ならrecordedAtを返す', () => {
    const rec = recAt(2, 0, 30, 0);
    expect(ytPostedAtFromClock('', rec)).toBe(rec);
    expect(ytPostedAtFromClock(null, rec)).toBe(rec);
    expect(ytPostedAtFromClock(undefined, rec)).toBe(rec);
    expect(ytPostedAtFromClock('abc', rec)).toBe(rec);
    expect(ytPostedAtFromClock('24:00', rec)).toBe(rec);
    expect(ytPostedAtFromClock('13:05 PM', rec)).toBe(rec);
    expect(ytPostedAtFromClock('😀', rec)).toBe(rec);
    expect(ytPostedAtFromClock('１２:３４', rec)).toBe(rec);
  });

  it('recordedAtが有限で正でなければそのまま（Number化して）返す', () => {
    expect(ytPostedAtFromClock('0:25', -1)).toBe(-1);
    expect(ytPostedAtFromClock('0:25', -1000)).toBe(-1000);
    expect(ytPostedAtFromClock('0:25', 0)).toBe(0);
    expect(ytPostedAtFromClock('0:25', Infinity)).toBe(Infinity);
    expect(ytPostedAtFromClock('0:25', -Infinity)).toBe(-Infinity);
    expect(Number.isNaN(ytPostedAtFromClock('0:25', NaN))).toBe(true);
    expect(Number.isNaN(ytPostedAtFromClock('0:25', undefined))).toBe(true);
    expect(ytPostedAtFromClock('0:25', null)).toBe(0);
  });

  it('recordedAtが文字列の数値でもNumber化して計算する', () => {
    const rec = recAt(2, 0, 30, 0);
    expect(ytPostedAtFromClock('0:25', String(rec))).toBe(recAt(2, 0, 25, 0));
    expect(ytPostedAtFromClock('0:29', String(rec))).toBe(rec);
  });

  it('日付をまたぐ・月末でもローカル時刻で計算する', () => {
    const rec = new Date(2026, 11, 31, 23, 59, 0).getTime();
    // 90秒以内の分表示は受け取り時刻をそのまま使う。月末のローカル計算はそれより前の分で見る。
    expect(ytPostedAtFromClock('23:50', rec)).toBe(
      new Date(2026, 11, 31, 23, 50, 0).getTime(),
    );
    const jan1 = new Date(2026, 0, 1, 0, 10, 0).getTime();
    expect(ytPostedAtFromClock('23:55', jan1)).toBe(
      new Date(2025, 11, 31, 23, 55, 0).getTime(),
    );
  });

  it('絵文字や文章に混ざった表示でも読める', () => {
    const rec = recAt(2, 15, 10, 0);
    expect(ytPostedAtFromClock('😀 15:05', rec)).toBe(recAt(2, 15, 5, 0));
  });
});

describe('parseYtReplayOffsetSec', () => {
  it('分:秒 と 時:分:秒 を秒にする', () => {
    expect(parseYtReplayOffsetSec('0:00')).toBe(0);
    expect(parseYtReplayOffsetSec('0:05')).toBe(5);
    expect(parseYtReplayOffsetSec('0:59')).toBe(59);
    expect(parseYtReplayOffsetSec('1:29')).toBe(89);
    expect(parseYtReplayOffsetSec('01:02')).toBe(62);
    expect(parseYtReplayOffsetSec('10:00')).toBe(600);
    expect(parseYtReplayOffsetSec('1:02:03')).toBe(3723);
    expect(parseYtReplayOffsetSec('0:00:00')).toBe(0);
    expect(parseYtReplayOffsetSec('10:00:00')).toBe(36000);
    expect(parseYtReplayOffsetSec('100:00:00')).toBe(360000);
  });

  it('マイナスは負の秒にする', () => {
    expect(parseYtReplayOffsetSec('-0:05')).toBe(-5);
    expect(parseYtReplayOffsetSec('-1:29')).toBe(-89);
    expect(parseYtReplayOffsetSec('-1:02:03')).toBe(-3723);
    expect(parseYtReplayOffsetSec('-0:00')).toBe(-0);
  });

  it('分・秒の範囲チェックはなく桁あふれもそのまま計算する', () => {
    expect(parseYtReplayOffsetSec('99:59')).toBe(5999);
    expect(parseYtReplayOffsetSec('1:60')).toBe(120);
    expect(parseYtReplayOffsetSec('1:02:60')).toBe(3780);
    expect(parseYtReplayOffsetSec('23:59:60')).toBe(86400);
    expect(parseYtReplayOffsetSec('9999:59:59')).toBe(35999999);
  });

  it('前後の空白は許すが中の空白や余分な記号はnull', () => {
    expect(parseYtReplayOffsetSec('  1:29  ')).toBe(89);
    expect(parseYtReplayOffsetSec('\t-1:29\n')).toBe(-89);
    expect(parseYtReplayOffsetSec('1 :29')).toBeNull();
    expect(parseYtReplayOffsetSec('1: 29')).toBeNull();
    expect(parseYtReplayOffsetSec('+1:29')).toBeNull();
    expect(parseYtReplayOffsetSec('--0:05')).toBeNull();
    expect(parseYtReplayOffsetSec('- 0:05')).toBeNull();
    expect(parseYtReplayOffsetSec('1:29:30:40')).toBeNull();
  });

  it('形式が合わない入力はnull', () => {
    expect(parseYtReplayOffsetSec('')).toBeNull();
    expect(parseYtReplayOffsetSec('   ')).toBeNull();
    expect(parseYtReplayOffsetSec(null)).toBeNull();
    expect(parseYtReplayOffsetSec(undefined)).toBeNull();
    expect(parseYtReplayOffsetSec('abc')).toBeNull();
    expect(parseYtReplayOffsetSec('1:5')).toBeNull();
    expect(parseYtReplayOffsetSec('1:029')).toBeNull();
    expect(parseYtReplayOffsetSec(':05')).toBeNull();
    expect(parseYtReplayOffsetSec('1:')).toBeNull();
    expect(parseYtReplayOffsetSec('89')).toBeNull();
    expect(parseYtReplayOffsetSec(89)).toBeNull();
    expect(parseYtReplayOffsetSec(0)).toBeNull();
  });

  it('全角文字・絵文字を含む入力はnull', () => {
    expect(parseYtReplayOffsetSec('１:２９')).toBeNull();
    expect(parseYtReplayOffsetSec('１：２９')).toBeNull();
    expect(parseYtReplayOffsetSec('😀')).toBeNull();
    expect(parseYtReplayOffsetSec('😀1:29')).toBeNull();
    expect(parseYtReplayOffsetSec('1:29😀')).toBeNull();
  });
});

describe('ytReplayPostedAt', () => {
  it('開始時刻 + 経過秒×1000 を返す', () => {
    expect(ytReplayPostedAt('0:00', 1000, 9999)).toBe(1000);
    expect(ytReplayPostedAt('0:05', 1000, 9999)).toBe(6000);
    expect(ytReplayPostedAt('1:29', 1000, 9999)).toBe(90000);
    expect(ytReplayPostedAt('1:02:03', 1000, 9999)).toBe(3724000);
    expect(ytReplayPostedAt('100:00:00', 1000, 9999)).toBe(360001000);
    expect(ytReplayPostedAt('1:29', 1700000000000, 9999)).toBe(1700000089000);
    // Infinity は正なので「開始時刻が正でなければ」の枝には入らず、経過を足して Infinity になる。
    expect(ytReplayPostedAt('1:29', Infinity, 5555)).toBe(Infinity);
  });

  it('負の経過は0に丸める', () => {
    expect(ytReplayPostedAt('-0:05', 1000, 9999)).toBe(1000);
    expect(ytReplayPostedAt('-1:02:03', 1000, 9999)).toBe(1000);
    expect(ytReplayPostedAt('-0:00', 1000, 9999)).toBe(1000);
  });

  it('開始時刻が正でなければrecordedAtを返す', () => {
    expect(ytReplayPostedAt('1:29', 0, 5555)).toBe(5555);
    expect(ytReplayPostedAt('1:29', -1000, 5555)).toBe(5555);
    expect(ytReplayPostedAt('1:29', NaN, 5555)).toBe(5555);
    expect(ytReplayPostedAt('1:29', null, 5555)).toBe(5555);
    expect(ytReplayPostedAt('1:29', undefined, 5555)).toBe(5555);
    expect(ytReplayPostedAt('1:29', 'abc', 5555)).toBe(5555);
  });

  it('経過が読めなければrecordedAtを返す', () => {
    expect(ytReplayPostedAt('', 1000, 5555)).toBe(5555);
    expect(ytReplayPostedAt(null, 1000, 5555)).toBe(5555);
    expect(ytReplayPostedAt(undefined, 1000, 5555)).toBe(5555);
    expect(ytReplayPostedAt('abc', 1000, 5555)).toBe(5555);
    expect(ytReplayPostedAt('1:5', 1000, 5555)).toBe(5555);
    expect(ytReplayPostedAt('😀', 1000, 5555)).toBe(5555);
    expect(ytReplayPostedAt('１:２９', 1000, 5555)).toBe(5555);
  });

  it('開始時刻・recordedAtはNumber化される', () => {
    expect(ytReplayPostedAt('1:29', '1000', 9999)).toBe(90000);
    expect(ytReplayPostedAt('', 1000, '5555')).toBe(5555);
    expect(ytReplayPostedAt('1:29', 0, '5555')).toBe(5555);
    expect(Number.isNaN(ytReplayPostedAt('', 1000, undefined))).toBe(true);
    expect(ytReplayPostedAt('', 1000, null)).toBe(0);
  });
});