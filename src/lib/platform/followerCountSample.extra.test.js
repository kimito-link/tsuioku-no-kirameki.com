// followerCountSample.extra.test.js
// isMisparsedExactCount / followerSamplesWithinBroadcast / usableFollowerSamples /
// followerCountForDisplay / followerKpiLabels の追加テスト（合成データのみ）。
// 実行: npx vitest run src/lib/platform/followerCountSample.extra.test.js
import { describe, it, expect } from 'vitest';
import {
  followerCountForDisplay,
  followerKpiLabels,
  followerSamplesWithinBroadcast,
  isMisparsedExactCount,
  usableFollowerSamples,
} from './followerCountSample.js';

const T0 = Date.parse('2026-03-01T03:00:00.000Z');
const MIN = 60 * 1000;

/** usableFollowerSamples が返す正規化済みの1行。 */
const row = (at, count, rounded = false, raw = '', noun = '', source = '') => ({
  at,
  count,
  rounded,
  noun,
  raw,
  source,
});

describe('isMisparsedExactCount（桁を落とした整数か）', () => {
  it('「139K」「13.9万」を 139 と読み違えた整数を見分ける', () => {
    expect(isMisparsedExactCount([{ count: 139000, rounded: true, raw: '139K' }], 139, false)).toBe(true);
    expect(isMisparsedExactCount([{ count: 139000, rounded: true, raw: '13.9万' }], 139, false)).toBe(true);
    expect(isMisparsedExactCount([{ count: 12000, rounded: true, raw: '1.2万' }], 12, false)).toBe(true);
  });

  it('raw が無くても、概数の 1/50 未満の整数は桁落ちとみなす', () => {
    expect(isMisparsedExactCount([{ count: 139000, rounded: true }], 139, false)).toBe(true);
    expect(isMisparsedExactCount([{ count: 10000, rounded: true, raw: '1万' }], 199, false)).toBe(true);
    // ちょうど 1/50 は桁落ちではない
    expect(isMisparsedExactCount([{ count: 10000, rounded: true, raw: '1万' }], 200, false)).toBe(false);
    expect(isMisparsedExactCount([{ count: 1000, rounded: true }], 19, false)).toBe(true);
    expect(isMisparsedExactCount([{ count: 1000, rounded: true }], 20, false)).toBe(false);
  });

  it('概数が 1000 未満なら割合では比べないが、raw の数字だけの整数は見分ける', () => {
    expect(isMisparsedExactCount([{ count: 999, rounded: true }], 1, false)).toBe(false);
    expect(isMisparsedExactCount([{ count: 900, rounded: true, raw: '0.9千' }], 9, false)).toBe(true);
  });

  it('正確な標本どうしは比べない', () => {
    // 相手が正確な標本なら、raw があっても比べない
    expect(isMisparsedExactCount([{ count: 139000, rounded: false, raw: '139K' }], 139, false)).toBe(false);
    // 概数と同じ人数の正確な標本は桁落ちではない
    expect(isMisparsedExactCount([{ count: 139000, rounded: true, raw: '139K' }], 139000, false)).toBe(false);
    // raw の数字と一致しても、概数の人数そのものなら桁落ちではない
    expect(isMisparsedExactCount([{ count: 139, rounded: true, raw: '139' }], 139, false)).toBe(false);
    expect(isMisparsedExactCount([], 139, false)).toBe(false);
  });

  it('候補が概数・整数でない・0以下なら桁落ちではない', () => {
    const samples = [{ count: 139000, rounded: true, raw: '139K' }];
    expect(isMisparsedExactCount(samples, 139, true)).toBe(false);
    expect(isMisparsedExactCount(samples, 139.5, false)).toBe(false);
    expect(isMisparsedExactCount(samples, Number.NaN, false)).toBe(false);
    expect(isMisparsedExactCount(samples, 0, false)).toBe(false);
    expect(isMisparsedExactCount(samples, -139, false)).toBe(false);
  });

  it('壊れた標本や rounded が true でない標本は比べる相手にしない', () => {
    const samples = [
      null,
      undefined,
      {},
      { count: 139000, rounded: 1, raw: '139K' },
      { count: 139000, rounded: 'true', raw: '139K' },
      { rounded: true },
    ];
    expect(isMisparsedExactCount(samples, 139, false)).toBe(false);
  });
});

describe('usableFollowerSamples（使える標本だけを時刻順に）', () => {
  it('桁を落とした整数を外し、概数そのものは残す', () => {
    expect(
      usableFollowerSamples([
        { at: T0, count: 139, rounded: false },
        { at: T0 + MIN, count: 139000, rounded: true, raw: '139K' },
      ]),
    ).toEqual([row(T0 + MIN, 139000, true, '139K')]);
    expect(
      usableFollowerSamples([
        { at: T0, count: 139, rounded: false },
        { at: T0 + MIN, count: 139000, rounded: true, raw: '13.9万' },
      ]),
    ).toEqual([row(T0 + MIN, 139000, true, '13.9万')]);
    expect(
      usableFollowerSamples([
        { at: T0, count: 12, rounded: false },
        { at: T0 + MIN, count: 12000, rounded: true, raw: '1.2万' },
      ]),
    ).toEqual([row(T0 + MIN, 12000, true, '1.2万')]);
  });

  it('正確な標本どうしは比べないので、小さい正確な人数も残る', () => {
    expect(
      usableFollowerSamples([
        { at: T0, count: 139, rounded: false },
        { at: T0 + MIN, count: 139000, rounded: false },
      ]),
    ).toEqual([row(T0, 139), row(T0 + MIN, 139000)]);
  });

  it('概数の 1/50 ちょうどの正確な人数は残り、それ未満は外れる', () => {
    expect(
      usableFollowerSamples([
        { at: T0, count: 199, rounded: false },
        { at: T0 + MIN, count: 200, rounded: false },
        { at: T0 + 2 * MIN, count: 10000, rounded: true, raw: '1万' },
      ]),
    ).toEqual([row(T0 + MIN, 200), row(T0 + 2 * MIN, 10000, true, '1万')]);
  });

  it('時刻順に並べ、文字列の at / count や余分な欄を正規化する', () => {
    expect(
      usableFollowerSamples([
        { at: T0 + 2 * MIN, count: '300', rounded: 1, noun: 42, raw: null, source: {}, extra: 'x' },
        { at: String(T0 + MIN), count: 200, rounded: true, raw: '200', noun: 'ファン', source: 'rounded' },
        { at: T0 + 999.9, count: 100, rounded: false, noun: 'フォロワー', source: 'page-count' },
      ]),
    ).toEqual([
      row(T0 + 999, 100, false, '', 'フォロワー', 'page-count'),
      row(T0 + MIN, 200, true, '200', 'ファン', 'rounded'),
      row(T0 + 2 * MIN, 300),
    ]);
  });

  it('同じ時刻の標本は入力の順序を保つ', () => {
    const list = usableFollowerSamples([
      { at: T0, count: 10, rounded: false },
      { at: T0, count: 20, rounded: false },
    ]);
    expect(list.map((s) => s.count)).toEqual([10, 20]);
  });

  it('at が 0 以下・count が負・上限超え・読めない標本を落とす', () => {
    const list = usableFollowerSamples([
      { at: T0, count: 10, rounded: false },
      { at: 0, count: 11, rounded: false },
      { at: -T0, count: 12, rounded: false },
      { at: 'abc', count: 13, rounded: false },
      { count: 14, rounded: false },
      { at: T0 + MIN, count: -1, rounded: false },
      { at: T0 + 2 * MIN, count: 2000000001, rounded: false },
      { at: T0 + 3 * MIN, count: Number.NaN, rounded: false },
      { at: T0 + 4 * MIN, count: Number.POSITIVE_INFINITY, rounded: false },
      { at: T0 + 5 * MIN, rounded: false },
      { at: T0 + 6 * MIN, count: '12,345', rounded: false },
      null,
      42,
      'not-json',
      [],
      {},
    ]);
    expect(list).toEqual([row(T0, 10)]);
  });

  it('count が 0 と上限ちょうどの標本は残る', () => {
    expect(
      usableFollowerSamples([
        { at: T0, count: 0, rounded: false },
        { at: T0 + MIN, count: 2000000000, rounded: false },
      ]),
    ).toEqual([row(T0, 0), row(T0 + MIN, 2000000000)]);
  });

  // BUG: count が整数でない標本（123.9）を落とさず、切り捨てて 123 として残す
  it.fails('整数でない count の標本は落とす', () => {
    expect(usableFollowerSamples([{ at: T0, count: 123.9, rounded: false }])).toEqual([]);
    expect(usableFollowerSamples([{ at: T0, count: 2000000000.9, rounded: false }])).toEqual([]);
  });

  // BUG: count が null・空文字・false の壊れた標本を 0 人として残す（無い数を作る）
  it.fails('count が無い壊れた標本から 0 人を作らない', () => {
    expect(
      usableFollowerSamples([
        { at: T0, count: null, rounded: false },
        { at: T0 + MIN, count: '', rounded: false },
        { at: T0 + 2 * MIN, count: false, rounded: false },
      ]),
    ).toEqual([]);
  });

  it('JSON 文字列の標本も読む。壊れた JSON や長すぎる文字列は落とす', () => {
    const padded = `${' '.repeat(4001)}${JSON.stringify({ at: T0 + MIN, count: 456, rounded: false })}`;
    const list = usableFollowerSamples([
      JSON.stringify({ at: T0, count: 123, rounded: false, noun: 'ファン', source: 'page-count' }),
      '{broken',
      '123',
      '"text"',
      'null',
      '[1,2]',
      padded,
    ]);
    expect(list).toEqual([row(T0, 123, false, '', 'ファン', 'page-count')]);
  });

  it('配列でなければ空配列を返し、数は作らない', () => {
    for (const input of [null, undefined, {}, '[]', 42, true]) {
      expect(usableFollowerSamples(input)).toEqual([]);
    }
    expect(usableFollowerSamples([])).toEqual([]);
  });

  it('入力の配列と標本を変えない', () => {
    const input = [
      { at: T0 + MIN, count: 200, rounded: false },
      { at: T0, count: 100, rounded: false },
    ];
    const snapshot = JSON.stringify(input);
    const list = usableFollowerSamples(input);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(list.map((s) => s.count)).toEqual([100, 200]);
    expect(list[0]).not.toBe(input[1]);
  });
});

describe('followerCountForDisplay（欄に出す人数）', () => {
  it('正確な標本があれば、あとに概数があっても最後の正確な標本を出す', () => {
    expect(
      followerCountForDisplay([
        { at: T0 + 3 * MIN, count: 139000, rounded: true, raw: '139K' },
        { at: T0 + 2 * MIN, count: 12345, rounded: false },
        { at: T0 + MIN, count: 12000, rounded: false },
      ]),
    ).toEqual({ count: 12345, at: T0 + 2 * MIN, rounded: false });
  });

  it('概数しかなければ最後の概数を出す', () => {
    expect(
      followerCountForDisplay([
        { at: T0 + MIN, count: 139000, rounded: true, raw: '139K' },
        { at: T0, count: 12000, rounded: true, raw: '1.2万' },
      ]),
    ).toEqual({ count: 139000, at: T0 + MIN, rounded: true });
  });

  it('桁を落とした整数しか正確な標本が無ければ、概数を出す', () => {
    expect(
      followerCountForDisplay([
        { at: T0, count: 139, rounded: false },
        { at: T0 + MIN, count: 139000, rounded: true, raw: '139K' },
      ]),
    ).toEqual({ count: 139000, at: T0 + MIN, rounded: true });
  });

  it('比べる概数が無ければ小さい正確な人数をそのまま出す。0 人の標本も出す', () => {
    expect(followerCountForDisplay([{ at: T0, count: 139, rounded: false }])).toEqual({
      count: 139,
      at: T0,
      rounded: false,
    });
    expect(followerCountForDisplay([{ at: T0, count: 0, rounded: false }])).toEqual({
      count: 0,
      at: T0,
      rounded: false,
    });
  });

  it('標本が無い・壊れているときは null で、0 を作らない', () => {
    for (const input of [null, undefined, {}, 'text', 42, []]) {
      expect(followerCountForDisplay(input)).toBeNull();
    }
    expect(
      followerCountForDisplay([
        { at: 0, count: 100, rounded: false },
        { at: T0, count: -1, rounded: false },
        { at: T0, count: 2000000001, rounded: false },
        'not-json',
        null,
      ]),
    ).toBeNull();
  });

  // BUG: count が null の標本しか無いときに null でなく 0 人を返す
  it.fails('count が無い壊れた標本しか無ければ null を返す', () => {
    expect(followerCountForDisplay([{ at: T0, count: null, rounded: false }])).toBeNull();
  });
});

describe('followerSamplesWithinBroadcast（配信のあとの標本を混ぜない）', () => {
  const END = T0 + 60 * MIN;
  const LIMIT = END + 10 * MIN;
  const during = { at: END, count: 100, rounded: false };
  const atLimit = { at: LIMIT, count: 110, rounded: false };
  const after = { at: LIMIT + 1, count: 120, rounded: false };
  const nextDay = { at: LIMIT + 24 * 60 * MIN, count: 130, rounded: false };

  it('配信中の標本があるとき、終わって 10 分を過ぎた標本だけ外す。ちょうど 10 分は残る', () => {
    const list = followerSamplesWithinBroadcast([during, atLimit, after, nextDay], END);
    expect(list).toEqual([during, atLimit]);
    expect(list[0]).toBe(during);
    expect(list[1]).toBe(atLimit);
  });

  it('終わって 10 分ちょうどの標本も、配信中の標本として数える', () => {
    expect(followerSamplesWithinBroadcast([atLimit, after], END)).toEqual([atLimit]);
  });

  it('配信中（終わって 10 分まで）の標本が無ければ、過ぎた標本も全部残る', () => {
    expect(followerSamplesWithinBroadcast([after, nextDay], END)).toEqual([after, nextDay]);
  });

  it('終わりの時刻が無い・読めないときは全部残る', () => {
    const samples = [during, after, nextDay];
    for (const endedAtMs of [undefined, null, 0, -1, Number.NaN, '', 'abc']) {
      const list = followerSamplesWithinBroadcast(samples, endedAtMs);
      expect(list).toEqual(samples);
      expect(list).not.toBe(samples);
    }
  });

  it('終わりの時刻が数字の文字列でも判定する', () => {
    expect(followerSamplesWithinBroadcast([during, after], String(END))).toEqual([during]);
  });

  it('JSON 文字列の標本も時刻で判定する', () => {
    const afterJson = JSON.stringify({ at: LIMIT + 1, count: 120, rounded: false });
    expect(followerSamplesWithinBroadcast([during, afterJson], END)).toEqual([during]);
    // 配信中の標本が無ければ JSON 文字列の標本も残る
    expect(followerSamplesWithinBroadcast([afterJson], END)).toEqual([afterJson]);
  });

  // BUG: JSON 文字列の配信中標本は「配信中の標本がある」判定に入らず、過ぎた標本が外れない
  it.fails('JSON 文字列の配信中標本があるときも過ぎた標本を外す', () => {
    const duringJson = JSON.stringify({ at: END, count: 100, rounded: false });
    const afterJson = JSON.stringify({ at: LIMIT + 1, count: 120, rounded: false });
    expect(followerSamplesWithinBroadcast([duringJson, afterJson, after], END)).toEqual([duringJson]);
  });

  it('配列でなければ空配列を返す', () => {
    for (const input of [null, undefined, {}, '[]', 42]) {
      expect(followerSamplesWithinBroadcast(input, END)).toEqual([]);
    }
  });

  it('保存した配列を変えず、入力の順序のまま返す', () => {
    const input = [after, during, atLimit];
    const snapshot = JSON.stringify(input);
    const list = followerSamplesWithinBroadcast(input, END);
    expect(list).toEqual([during, atLimit]);
    expect(list).not.toBe(input);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(input).toEqual([after, during, atLimit]);
  });
});

describe('followerKpiLabels（サービスごとの呼び方）', () => {
  it('チャンネル登録者・ファン・サポーターの見出しを作る', () => {
    expect(followerKpiLabels('チャンネル登録者')).toEqual({
      countLabel: 'チャンネル登録者数',
      gainLabel: '登録者の増加',
    });
    expect(followerKpiLabels('ファン')).toEqual({ countLabel: 'ファン数', gainLabel: 'ファンの増加' });
    expect(followerKpiLabels('サポーター')).toEqual({
      countLabel: 'サポーター数',
      gainLabel: 'サポーターの増加',
    });
  });

  it('フォロワーと、それ以外の呼び方は「獲得〜数」になる', () => {
    expect(followerKpiLabels('フォロワー')).toEqual({
      countLabel: 'フォロワー数',
      gainLabel: '獲得フォロワー数',
    });
    expect(followerKpiLabels('テスト会員')).toEqual({
      countLabel: 'テスト会員数',
      gainLabel: '獲得テスト会員数',
    });
  });

  it('空のときは「フォロワー」として扱う', () => {
    for (const noun of ['', '   ', null, undefined, 0]) {
      expect(followerKpiLabels(noun)).toEqual({ countLabel: 'フォロワー数', gainLabel: '獲得フォロワー数' });
    }
  });

  it('前後の空白は取り除く', () => {
    expect(followerKpiLabels(' ファン ')).toEqual({ countLabel: 'ファン数', gainLabel: 'ファンの増加' });
  });
});
