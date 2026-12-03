// ytStreamStart.extra.test.js — relativeStreamStartedAtMs / startMsFromTimestampBlob の追加テスト。
// 実装は変更しない。期待値は src/lib/youtube/ytStreamStart.js の実装に基づいて決める。
// nowMs は固定値を使う: 2025-01-01T00:00:00.000Z（分単位に揃っている）。
import { describe, it, expect } from 'vitest';
import {
  relativeStreamStartedAtMs,
  startMsFromTimestampBlob,
} from './ytStreamStart.js';

const NOW = 1_735_689_600_000; // 2025-01-01T00:00:00.000Z

describe('relativeStreamStartedAtMs: 日本語の各単位', () => {
  it.each([
    ['sample-a', '1 分前にライブ配信開始', 1_735_689_540_000],
    ['sample-b', '2 分前にライブ配信開始', 1_735_689_480_000],
    ['sample-c', '1 時間前にライブ配信開始', 1_735_686_000_000],
    ['sample-d', '2 時間前にライブ配信開始', 1_735_682_400_000],
    ['sample-e', '1 日前にライブ配信開始', 1_735_603_200_000],
    ['sample-f', '5 日前にライブ配信開始', 1_735_257_600_000],
    ['sample-g', '1 週間前にライブ配信開始', 1_735_084_800_000],
    ['sample-h', '2 週間前にライブ配信開始', 1_734_480_000_000],
    ['sample-i', '1 か月前にライブ配信開始', 1_733_097_600_000],
    ['sample-j', '3 か月前にライブ配信開始', 1_727_913_600_000],
    ['sample-k', '1 ヶ月前にライブ配信開始', 1_733_097_600_000],
    ['sample-l', '2 ヶ月前にライブ配信開始', 1_730_505_600_000],
    ['sample-m', '1 年前にライブ配信開始', 1_704_153_600_000],
    ['sample-n', '2 年前にライブ配信開始', 1_672_617_600_000],
  ])('%s: %s', (_id, text, expected) => {
    expect(relativeStreamStartedAtMs(text, NOW)).toBe(expected);
  });

  it('数と単位の間の空白が無くても一致する', () => {
    expect(relativeStreamStartedAtMs('5日前にライブ配信開始', NOW)).toBe(1_735_257_600_000);
    // 12時間 = 12 * 3_600_000 = 43_200_000
    expect(relativeStreamStartedAtMs('12時間前にライブ配信開始', NOW)).toBe(NOW - 12 * 3_600_000);
  });

  it('0 は nowMs を分単位に切り捨てた値になる', () => {
    expect(relativeStreamStartedAtMs('0 分前にライブ配信開始', NOW)).toBe(NOW);
    expect(relativeStreamStartedAtMs('0 日前にライブ配信開始', NOW)).toBe(NOW);
  });
});

describe('relativeStreamStartedAtMs: 英語の各単位・単数形・複数形', () => {
  it.each([
    ['sample-a', 'Started streaming 1 minute ago', 1_735_689_540_000],
    ['sample-b', 'Started streaming 1 minutes ago', 1_735_689_540_000],
    ['sample-c', 'Started streaming 2 minutes ago', 1_735_689_480_000],
    ['sample-d', 'Started streaming 1 hour ago', 1_735_686_000_000],
    ['sample-e', 'Started streaming 3 hours ago', 1_735_678_800_000],
    ['sample-f', 'Started streaming 1 day ago', 1_735_603_200_000],
    ['sample-g', 'Started streaming 2 days ago', 1_735_516_800_000],
    ['sample-h', 'Started streaming 1 week ago', 1_735_084_800_000],
    ['sample-i', 'Started streaming 2 weeks ago', 1_734_480_000_000],
    ['sample-j', 'Started streaming 1 month ago', 1_733_097_600_000],
    ['sample-k', 'Started streaming 2 months ago', 1_730_505_600_000],
    ['sample-l', 'Started streaming 1 year ago', 1_704_153_600_000],
    ['sample-m', 'Started streaming 2 years ago', 1_672_617_600_000],
    ['sample-n', 'Started streaming 0 minutes ago', NOW],
  ])('%s: %s', (_id, text, expected) => {
    expect(relativeStreamStartedAtMs(text, NOW)).toBe(expected);
  });

  it('大文字小文字を区別しない', () => {
    expect(relativeStreamStartedAtMs('STARTED STREAMING 3 HOURS AGO', NOW)).toBe(1_735_678_800_000);
    expect(relativeStreamStartedAtMs('Started Streaming 3 Hours Ago', NOW)).toBe(1_735_678_800_000);
    expect(relativeStreamStartedAtMs('started streaming 3 hours ago', NOW)).toBe(1_735_678_800_000);
  });
});

describe('relativeStreamStartedAtMs: 空白・改行・全角空白', () => {
  it.each([
    ['sample-a', '  5   日前にライブ配信開始  ', 1_735_257_600_000],
    ['sample-b', '\n5\n日前にライブ配信開始\n', 1_735_257_600_000],
    ['sample-c', '\t5\t日前にライブ配信開始\t', 1_735_257_600_000],
    ['sample-d', '5　日前にライブ配信開始', 1_735_257_600_000],
    ['sample-e', 'Started streaming\n3\thours ago', 1_735_678_800_000],
    ['sample-f', 'Started streaming   3   hours ago', 1_735_678_800_000],
    ['sample-g', 'Started streaming\r\n3 hours ago', 1_735_678_800_000],
  ])('%s: 余分な空白や改行があっても一致する', (_id, text, expected) => {
    expect(relativeStreamStartedAtMs(text, NOW)).toBe(expected);
  });

  it('単位と「前に」の間に空白があると一致しない', () => {
    expect(relativeStreamStartedAtMs('5 日 前にライブ配信開始', NOW)).toBeNull();
  });
});

describe('relativeStreamStartedAtMs: 分単位への切り捨て', () => {
  it('nowMs が分単位に揃っていなくても結果は分単位に切り捨てる', () => {
    expect(relativeStreamStartedAtMs('0 分前にライブ配信開始', NOW + 59_999)).toBe(NOW);
    expect(relativeStreamStartedAtMs('0 分前にライブ配信開始', NOW + 30_000)).toBe(NOW);
    expect(relativeStreamStartedAtMs('1 分前にライブ配信開始', NOW + 59_999)).toBe(NOW - 60_000);
    expect(relativeStreamStartedAtMs('Started streaming 3 hours ago', NOW + 30_000)).toBe(1_735_678_800_000);
  });
});

describe('relativeStreamStartedAtMs: 境界値', () => {
  it('n = 10000 は許容する', () => {
    expect(relativeStreamStartedAtMs('10000 分前にライブ配信開始', NOW)).toBe(1_735_089_600_000);
    expect(relativeStreamStartedAtMs('Started streaming 10000 minutes ago', NOW)).toBe(1_735_089_600_000);
  });

  it('n = 10001 は null を返す', () => {
    expect(relativeStreamStartedAtMs('10001 分前にライブ配信開始', NOW)).toBeNull();
    expect(relativeStreamStartedAtMs('Started streaming 10001 minutes ago', NOW)).toBeNull();
  });

  it('巨大な数値は null を返す', () => {
    expect(relativeStreamStartedAtMs('999999999999999999999 分前にライブ配信開始', NOW)).toBeNull();
    expect(relativeStreamStartedAtMs(`${'9'.repeat(400)} 分前にライブ配信開始`, NOW)).toBeNull();
    expect(relativeStreamStartedAtMs(`Started streaming ${'9'.repeat(400)} minutes ago`, NOW)).toBeNull();
  });

  it('前に付いたマイナス記号は正規表現に含まれず、数字部分だけで一致する', () => {
    expect(relativeStreamStartedAtMs('-5 日前にライブ配信開始', NOW)).toBe(1_735_257_600_000);
  });

  it('日本語の小数表記は小数点以下の数字部分だけで一致する', () => {
    // 正規表現は '5 時間前' にマッチする（'1' の後の '.' は \s* にマッチせず、'5' が \d+ にマッチ）
    expect(relativeStreamStartedAtMs('1.5 時間前にライブ配信開始', NOW)).toBe(NOW - 5 * 3_600_000);
  });

  it('英語の小数表記は一致しない', () => {
    expect(relativeStreamStartedAtMs('Started streaming 3.5 hours ago', NOW)).toBeNull();
  });
});

describe('relativeStreamStartedAtMs: 一致しない・異常な入力', () => {
  it.each([
    ['sample-a', null],
    ['sample-b', undefined],
    ['sample-c', ''],
    ['sample-d', '   '],
    ['sample-e', '\n\t'],
    ['sample-f', 'ライブ配信開始'],
    ['sample-g', '5 日前'],
    ['sample-h', '5 日前に配信開始'],
    ['sample-i', '日前にライブ配信開始'],
    ['sample-j', 'Started streaming ago'],
    ['sample-k', 'Started streaming hours ago'],
    ['sample-l', 'Streaming 3 hours ago'],
    ['sample-m', 'Started streaming 3 hours'],
    ['sample-n', 'Started streaming 3 seconds ago'],
    ['sample-o', '5 秒前にライブ配信開始'],
    ['sample-p', '1 ケ月前にライブ配信開始'],
    ['sample-q', 'あと 5 日でライブ配信開始'],
  ])('%s: %s は null を返す', (_id, text) => {
    expect(relativeStreamStartedAtMs(text, NOW)).toBeNull();
  });

  it.each([
    ['sample-a', 0],
    ['sample-b', 12345],
    ['sample-c', true],
    ['sample-d', {}],
    ['sample-e', []],
  ])('%s: 文字列でない入力は null を返す', (_id, text) => {
    expect(relativeStreamStartedAtMs(text, NOW)).toBeNull();
  });

  it.each([
    ['sample-a', 0],
    ['sample-b', -1],
    ['sample-c', Number.NaN],
    ['sample-d', undefined],
    ['sample-e', null],
  ])('%s: nowMs が正でない場合は null を返す', (_id, nowMs) => {
    expect(relativeStreamStartedAtMs('5 日前にライブ配信開始', nowMs)).toBeNull();
    expect(relativeStreamStartedAtMs('Started streaming 3 hours ago', nowMs)).toBeNull();
  });
});

describe('relativeStreamStartedAtMs: 全角文字・絵文字', () => {
  it.each([
    ['sample-a', '５ 日前にライブ配信開始'],
    ['sample-b', '５日前にライブ配信開始'],
    ['sample-c', 'Started streaming ３ hours ago'],
    ['sample-d', 'Ｓtarted streaming 3 hours ago'],
  ])('%s: 全角数字・全角文字は一致しない', (_id, text) => {
    expect(relativeStreamStartedAtMs(text, NOW)).toBeNull();
  });

  it('前後に絵文字があっても一致する（正規表現は固定されていない）', () => {
    expect(relativeStreamStartedAtMs('🎉 5 日前にライブ配信開始 🎉', NOW)).toBe(1_735_257_600_000);
    expect(relativeStreamStartedAtMs('🎉 Started streaming 3 hours ago 🎉', NOW)).toBe(1_735_678_800_000);
  });

  it.each([
    ['sample-a', '🎉🎉🎉'],
    ['sample-b', '5🎉日前にライブ配信開始'],
    ['sample-c', 'Started streaming 3 🎉 hours ago'],
  ])('%s: 絵文字だけ、または数字と単位の間の絵文字は null を返す', (_id, text) => {
    expect(relativeStreamStartedAtMs(text, NOW)).toBeNull();
  });
});

describe('startMsFromTimestampBlob: 正常系', () => {
  it.each([
    ['sample-a', '"startTimestamp":"2024-12-31T00:00:00.000Z"', 1_735_603_200_000],
    ['sample-b', '"startTimestamp":"2024-12-31"', 1_735_603_200_000],
    ['sample-c', '"startTimestamp":"2024-12-31T09:00:00.000+09:00"', 1_735_603_200_000],
    ['sample-d', '"startTimestamp":"1970-01-01T00:00:01.000Z"', 1_000],
  ])('%s: %s', (_id, raw, expected) => {
    expect(startMsFromTimestampBlob(raw, NOW)).toBe(expected);
  });

  it('埋め込まれた JSON 断片からも取り出せる', () => {
    const raw = '{"sample":true,"startTimestamp":"2024-06-01T12:34:56.000Z","other":123}';
    expect(startMsFromTimestampBlob(raw, NOW)).toBe(1_717_245_296_000);
  });

  it('前後に絵文字やテキストがあっても取り出せる', () => {
    expect(startMsFromTimestampBlob('🎉 "startTimestamp":"2024-12-31T00:00:00.000Z" 🎉', NOW)).toBe(1_735_603_200_000);
  });

  it('ミリ秒は切り捨てずそのまま返す', () => {
    expect(startMsFromTimestampBlob('"startTimestamp":"2024-12-31T23:59:59.999Z"', NOW)).toBe(1_735_689_599_999);
  });

  it('nowMs と同じ時刻は未来ではないので返す', () => {
    expect(startMsFromTimestampBlob('"startTimestamp":"2025-01-01T00:00:00.000Z"', NOW)).toBe(NOW);
  });

  it('複数ある場合は最初の一致だけを使う', () => {
    const raw = '"startTimestamp":"2024-12-31T00:00:00.000Z" "startTimestamp":"2024-06-01T12:34:56.000Z"';
    expect(startMsFromTimestampBlob(raw, NOW)).toBe(1_735_603_200_000);
  });
});

describe('startMsFromTimestampBlob: 未来・壊れた値', () => {
  it.each([
    ['sample-a', '"startTimestamp":"2025-01-01T00:00:00.001Z"'],
    ['sample-b', '"startTimestamp":"2025-01-02T00:00:00.000Z"'],
    ['sample-c', '"startTimestamp":"2999-01-01T00:00:00.000Z"'],
    ['sample-d', '"startTimestamp":"1970-01-01T00:00:00.000Z"'],
    ['sample-e', '"startTimestamp":"1969-12-31T23:59:59.000Z"'],
    ['sample-f', '"startTimestamp":"not-a-date"'],
    ['sample-g', '"startTimestamp":"2024-13-40T99:99:99.000Z"'],
    ['sample-h', '"startTimestamp":""'],
    ['sample-i', '"startTimestamp":" "'],
  ])('%s: %s は null を返す', (_id, raw) => {
    expect(startMsFromTimestampBlob(raw, NOW)).toBeNull();
  });

  it('最初の一致が未来なら、後ろに正常な値があっても null を返す', () => {
    const raw = '"startTimestamp":"2025-06-01T00:00:00.000Z" "startTimestamp":"2024-12-31T00:00:00.000Z"';
    expect(startMsFromTimestampBlob(raw, NOW)).toBeNull();
  });
});

describe('startMsFromTimestampBlob: 形式が違う・異常な入力', () => {
  it.each([
    ['sample-a', null],
    ['sample-b', undefined],
    ['sample-c', ''],
    ['sample-d', '   '],
    ['sample-e', '{}'],
    ['sample-f', '"otherTimestamp":"2024-12-31T00:00:00.000Z"'],
    ['sample-g', "'startTimestamp':'2024-12-31T00:00:00.000Z'"],
    ['sample-h', '"startTimestamp": "2024-12-31T00:00:00.000Z"'],
    ['sample-i', '"startTimestamp" : "2024-12-31T00:00:00.000Z"'],
    ['sample-j', '"startTimestamp":"2024-12-31T00:00:00.000Z'],
    ['sample-k', '“startTimestamp”:“2024-12-31T00:00:00.000Z”'],
  ])('%s: %s は null を返す', (_id, raw) => {
    expect(startMsFromTimestampBlob(raw, NOW)).toBeNull();
  });

  it.each([
    ['sample-a', 0],
    ['sample-b', 12345],
    ['sample-c', true],
    ['sample-d', {}],
    ['sample-e', []],
  ])('%s: 文字列でない入力は null を返す', (_id, raw) => {
    expect(startMsFromTimestampBlob(raw, NOW)).toBeNull();
  });

  it.each([
    ['sample-a', 0],
    ['sample-b', -1],
    ['sample-c', Number.NaN],
    ['sample-d', undefined],
    ['sample-e', null],
  ])('%s: nowMs が正でない場合は正常な値でも null を返す', (_id, nowMs) => {
    expect(startMsFromTimestampBlob('"startTimestamp":"2024-12-31T00:00:00.000Z"', nowMs)).toBeNull();
  });
});