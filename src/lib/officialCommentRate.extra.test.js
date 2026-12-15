import { describe, it, expect } from 'vitest';
import {
  createCommentRateTrack,
  formatCommentRate,
  RATE_MIN_SPAN_MS,
  RATE_MAX_GAP_MS,
  RATE_STALE_MS,
} from './officialCommentRate.js';

describe('定数', () => {
  it('公開定数が仕様値と一致する', () => {
    expect(RATE_MIN_SPAN_MS).toBe(20_000);
    expect(RATE_MAX_GAP_MS).toBe(15 * 60_000);
    expect(RATE_MAX_GAP_MS).toBe(900_000);
    expect(RATE_STALE_MS).toBe(2 * 60_000);
    expect(RATE_STALE_MS).toBe(120_000);
  });
});

describe('createCommentRateTrack / push の採用可否（基本）', () => {
  it('最初の標本は採用され、増えた標本も採用される', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.push(110, 2000)).toBe(true);
    expect(t.push(120, 3000)).toBe(true);
  });

  it('件数 0 も有限値として採用される', () => {
    const t = createCommentRateTrack();
    expect(t.push(0, 1000)).toBe(true);
    expect(t.push(0, 2000)).toBe(false);
    expect(t.push(10, 21000)).toBe(true);
    // (10 - 0) / 20000 * 60000 = 30
    expect(t.ratePerMin(21000)).toBeCloseTo(30, 10);
  });

  it('負の件数も有限なら採用され、増加すれば速度が出る', () => {
    const t = createCommentRateTrack();
    expect(t.push(-10, 1000)).toBe(true);
    expect(t.push(-5, 21000)).toBe(true);
    // ( -5 - (-10) ) / 20000 * 60000 = 15
    expect(t.ratePerMin(21000)).toBeCloseTo(15, 10);
  });

  it('小数件数もそのまま採用される', () => {
    const t = createCommentRateTrack();
    expect(t.push(100.5, 1000)).toBe(true);
    expect(t.push(110.5, 21000)).toBe(true);
    expect(t.ratePerMin(21000)).toBeCloseTo(30, 10);
  });

  it('数値文字列は Number 変換で採用される', () => {
    const t = createCommentRateTrack();
    expect(t.push('100', 1000)).toBe(true);
    expect(t.push('110', '21000')).toBe(true);
    expect(t.ratePerMin(21000)).toBeCloseTo(30, 10);
    expect(t.push(' 120 ', 22000)).toBe(true);
  });

  it('真偽値は Number 変換される（true は 1）', () => {
    const t = createCommentRateTrack();
    expect(t.push(true, 1000)).toBe(true);
    expect(t.push(2, 21000)).toBe(true);
    expect(t.ratePerMin(21000)).toBeCloseTo(3, 10);
  });
});

describe('createCommentRateTrack / push の異常入力', () => {
  it('count が有限でないものは不採用で、標本も残らない', () => {
    const t = createCommentRateTrack();
    expect(t.push(NaN, 1000)).toBe(false);
    expect(t.push(Infinity, 1000)).toBe(false);
    expect(t.push(-Infinity, 1000)).toBe(false);
    expect(t.push(undefined, 1000)).toBe(false);
    expect(t.push('abc', 1000)).toBe(false);
    expect(t.push('テスト文字', 1000)).toBe(false);
    expect(t.push('📝', 1000)).toBe(false);
    expect(t.push('１００', 1000)).toBe(false);
    expect(t.push({}, 1000)).toBe(false);
    // 何も採用されていないので次が初回として扱われる
    expect(t.push(100, 1000)).toBe(true);
    expect(t.ratePerMin(1000)).toBeNull();
  });

  it('atMs が有限でない・0以下は不採用', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, NaN)).toBe(false);
    expect(t.push(100, Infinity)).toBe(false);
    expect(t.push(100, -Infinity)).toBe(false);
    expect(t.push(100, undefined)).toBe(false);
    expect(t.push(100, 'abc')).toBe(false);
    expect(t.push(100, '📝')).toBe(false);
    expect(t.push(100, '１０００')).toBe(false);
    expect(t.push(100, 0)).toBe(false);
    expect(t.push(100, -1)).toBe(false);
    expect(t.push(100, -1000)).toBe(false);
    expect(t.push(100, '')).toBe(false);
    expect(t.push(100, null)).toBe(false);
    expect(t.push(100, 1000)).toBe(true);
  });

  it('null / 空文字の count は Number 変換で 0 として採用される（現状仕様）', () => {
    const a = createCommentRateTrack();
    expect(a.push(null, 1000)).toBe(true);
    expect(a.push(10, 21000)).toBe(true);
    expect(a.ratePerMin(21000)).toBeCloseTo(30, 10);

    const b = createCommentRateTrack();
    expect(b.push('', 1000)).toBe(true);
    expect(b.push(10, 21000)).toBe(true);
    expect(b.ratePerMin(21000)).toBeCloseTo(30, 10);
  });

  it('巨大な有限値は採用される', () => {
    const t = createCommentRateTrack();
    expect(t.push(1e15, 1000)).toBe(true);
    expect(t.push(1e15 + 100, 21000)).toBe(true);
    expect(t.ratePerMin(21000)).toBeCloseTo(300, 6);

    const u = createCommentRateTrack();
    expect(u.push(Number.MAX_SAFE_INTEGER - 100, 1000)).toBe(true);
    expect(u.push(Number.MAX_SAFE_INTEGER, 21000)).toBe(true);
    expect(u.ratePerMin(21000)).toBeCloseTo(300, 6);
  });

  it('atMs が 1 でも採用され、0 との境界が効く', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 0)).toBe(false);
    expect(t.push(100, 1)).toBe(true);
  });
});

describe('createCommentRateTrack / 時刻・同値', () => {
  it('同時刻・時刻逆行は不採用', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.push(110, 1000)).toBe(false);
    expect(t.push(120, 999)).toBe(false);
    expect(t.push(120, 1)).toBe(false);
    expect(t.push(120, 2000)).toBe(true);
  });

  it('同値は不採用', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.push(100, 2000)).toBe(false);
    expect(t.push(100, 21000)).toBe(false);
    expect(t.ratePerMin(21000)).toBeNull();
  });

  it('仕様例: 同値のあと同時刻で増えた標本は採用される', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.push(100, 2000)).toBe(false);
    expect(t.push(110, 2000)).toBe(true);
    expect(t.push(130, 21000)).toBe(true);
    // 直前 110@2000 は span 19000 で不足、一番古い 100@1000 と比較
    expect(t.ratePerMin(21000)).toBeCloseTo(90, 10);
  });

  it('時刻逆行は逆行 streak に数えない', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    // 同時刻の逆行は時刻チェックで弾かれ streak に入らない
    expect(t.push(90, 1000)).toBe(false);
    expect(t.push(80, 500)).toBe(false);
    // ここからが逆行 1, 2, 3 回目
    expect(t.push(90, 2000)).toBe(false);
    expect(t.push(80, 3000)).toBe(false);
    expect(t.push(70, 4000)).toBe(true);
    expect(t.ratePerMin(4000)).toBeNull();
  });
});

describe('createCommentRateTrack / 逆行と基準取り直し', () => {
  it('仕様例: 逆行 1・2 回は不採用、3 回連続で標本を作り直して true', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.push(90, 2000)).toBe(false);
    expect(t.push(80, 3000)).toBe(false);
    expect(t.push(70, 4000)).toBe(true);
    // 標本が 1 件だけになるので速度は出ない
    expect(t.ratePerMin(4000)).toBeNull();
  });

  it('取り直し後は新しい基準から 20 秒以上で速度が出る', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(90, 2000);
    t.push(80, 3000);
    expect(t.push(70, 4000)).toBe(true);
    expect(t.push(80, 5000)).toBe(true);
    expect(t.ratePerMin(5000)).toBeNull();
    expect(t.push(100, 24000)).toBe(true);
    // 70@4000 と比較: (100-70)/20000*60000 = 90
    expect(t.ratePerMin(24000)).toBeCloseTo(90, 10);
  });

  it('同値が逆行 streak を 0 に戻す', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.push(90, 2000)).toBe(false);
    expect(t.push(80, 3000)).toBe(false);
    expect(t.push(100, 4000)).toBe(false);
    expect(t.push(90, 5000)).toBe(false);
    expect(t.push(80, 6000)).toBe(false);
    expect(t.push(70, 7000)).toBe(true);
  });

  it('増加が逆行 streak を 0 に戻す', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.push(90, 2000)).toBe(false);
    expect(t.push(80, 3000)).toBe(false);
    expect(t.push(110, 4000)).toBe(true);
    expect(t.push(100, 5000)).toBe(false);
    expect(t.push(90, 6000)).toBe(false);
    expect(t.push(80, 7000)).toBe(true);
    expect(t.ratePerMin(7000)).toBeNull();
  });

  it('取り直し後に再び逆行が 3 回続くと再度取り直す', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(90, 2000);
    t.push(80, 3000);
    expect(t.push(70, 4000)).toBe(true);
    expect(t.push(60, 5000)).toBe(false);
    expect(t.push(50, 6000)).toBe(false);
    expect(t.push(40, 7000)).toBe(true);
    expect(t.ratePerMin(7000)).toBeNull();
    expect(t.push(70, 27000)).toBe(true);
    expect(t.ratePerMin(27000)).toBeCloseTo(90, 10);
  });

  it('異常入力は逆行 streak に影響しない', () => {
    const t = createCommentRateTrack();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.push(90, 2000)).toBe(false);
    expect(t.push(NaN, 3000)).toBe(false);
    expect(t.push(80, NaN)).toBe(false);
    expect(t.push(80, 3000)).toBe(false);
    expect(t.push(70, 4000)).toBe(true);
  });
});

describe('createCommentRateTrack / ratePerMin', () => {
  it('標本 0 件・1 件では null', () => {
    const t = createCommentRateTrack();
    expect(t.ratePerMin(1000)).toBeNull();
    expect(t.ratePerMin(0)).toBeNull();
    t.push(100, 1000);
    expect(t.ratePerMin(1000)).toBeNull();
    expect(t.ratePerMin(999999)).toBeNull();
  });

  it('間隔が RATE_MIN_SPAN_MS 未満では null、ちょうど 20000 で出る', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(110, 20999);
    expect(t.ratePerMin(20999)).toBeNull();

    const u = createCommentRateTrack();
    u.push(100, 1000);
    u.push(110, 21000);
    expect(u.ratePerMin(21000)).toBeCloseTo(30, 10);
  });

  it('直前が近すぎる場合は 20 秒以上離れた一番新しい標本と比較する', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(110, 2000);
    t.push(130, 21000);
    expect(t.ratePerMin(21000)).toBeCloseTo(90, 10);
    t.push(160, 31000);
    // 130@21000 は span 10000 で不足、110@2000 と比較
    expect(t.ratePerMin(31000)).toBeCloseTo((50 / 29000) * 60000, 10);
    expect(t.ratePerMin(31000)).toBeCloseTo(103.44827586206897, 8);
  });

  it('now は速度計算には使われず、古さ判定だけに使われる', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(130, 21000);
    expect(t.ratePerMin(21000)).toBeCloseTo(90, 10);
    expect(t.ratePerMin(50000)).toBeCloseTo(90, 10);
    expect(t.ratePerMin(1000)).toBeCloseTo(90, 10);
  });

  it('最新標本から RATE_STALE_MS 以上経つと null（境界含む）', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(110, 2000);
    t.push(130, 21000);
    t.push(160, 31000);
    expect(t.ratePerMin(150999)).toBeCloseTo((50 / 29000) * 60000, 10);
    expect(t.ratePerMin(151000)).toBeNull();
    expect(t.ratePerMin(151001)).toBeNull();
    expect(t.ratePerMin(1000000)).toBeNull();
  });

  it('標本間が RATE_MAX_GAP_MS を超えると null、ちょうど上限は出る', () => {
    const t = createCommentRateTrack();
    t.push(0, 1000);
    t.push(300, 901000);
    // span 900000 は上限以下
    expect(t.ratePerMin(901000)).toBeCloseTo(20, 10);

    const u = createCommentRateTrack();
    u.push(0, 1000);
    u.push(10, 5000);
    u.push(20, 902000);
    // 最新から 2 番目は span 897000 ではなく… 順に見て
    // 10@5000 との span は 897000 で 20000 以上なので本来出るケースを避け、
    // 近い標本しかない構成で上限超えを確認する
    const v = createCommentRateTrack();
    v.push(0, 1000);
    v.push(100, 900000);
    v.push(110, 902000);
    // 100@900000 とは span 2000 で不足、0@1000 とは span 901000 で上限超え
    expect(v.ratePerMin(902000)).toBeNull();
    expect(u.ratePerMin(902000)).not.toBeNull();
  });

  it('now が文字列でも Number 変換される。NaN の now は古さ判定を通過する（現状仕様）', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(130, 21000);
    expect(t.ratePerMin('21000')).toBeCloseTo(90, 10);
    expect(t.ratePerMin('140999')).toBeCloseTo(90, 10);
    expect(t.ratePerMin('141000')).toBeNull();
    expect(t.ratePerMin(undefined)).toBeCloseTo(90, 10);
    expect(t.ratePerMin(NaN)).toBeCloseTo(90, 10);
    expect(t.ratePerMin('')).toBeCloseTo(90, 10);
    expect(t.ratePerMin(null)).toBeCloseTo(90, 10);
  });

  it('複数トラックは互いに独立している', () => {
    const a = createCommentRateTrack();
    const b = createCommentRateTrack();
    a.push(100, 1000);
    a.push(130, 21000);
    expect(a.ratePerMin(21000)).toBeCloseTo(90, 10);
    expect(b.ratePerMin(21000)).toBeNull();
    b.push(0, 1000);
    b.push(10, 21000);
    expect(b.ratePerMin(21000)).toBeCloseTo(30, 10);
    expect(a.ratePerMin(21000)).toBeCloseTo(90, 10);
  });
});

describe('createCommentRateTrack / 最大 120 件の保持', () => {
  it('120 件ちょうどでは一番古い標本が残り速度計算に使われる', () => {
    const t = createCommentRateTrack();
    expect(t.push(0, 1000)).toBe(true);
    for (let i = 1; i <= 119; i += 1) {
      expect(t.push(i, 50000 + (i - 1) * 10)).toBe(true);
    }
    // 標本は 120 件。近い標本は全て span < 20000、一番古い 0@1000 のみ候補
    const lastAt = 50000 + 118 * 10;
    expect(t.ratePerMin(lastAt)).toBeCloseTo((119 / (lastAt - 1000)) * 60000, 8);
  });

  it('121 件目で一番古い標本が捨てられ、候補が無くなれば null になる', () => {
    const t = createCommentRateTrack();
    expect(t.push(0, 1000)).toBe(true);
    for (let i = 1; i <= 120; i += 1) {
      expect(t.push(i, 50000 + (i - 1) * 10)).toBe(true);
    }
    const lastAt = 50000 + 119 * 10;
    // 0@1000 が捨てられ、残りは全て last から 20000 未満
    expect(t.ratePerMin(lastAt)).toBeNull();
  });

  it('大量に push してもエラーにならず増分は採用され続ける', () => {
    const t = createCommentRateTrack();
    for (let i = 0; i < 500; i += 1) {
      expect(t.push(i * 10, 1000 + i * 1000)).toBe(true);
    }
    expect(t.ratePerMin(1000 + 499 * 1000)).toBeCloseTo(600, 8);
  });
});

describe('createCommentRateTrack / reset', () => {
  it('reset で標本と逆行 streak が消える', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(130, 21000);
    expect(t.ratePerMin(21000)).toBeCloseTo(90, 10);
    t.reset();
    expect(t.ratePerMin(21000)).toBeNull();
    expect(t.push(100, 1000)).toBe(true);
    expect(t.ratePerMin(21000)).toBeNull();
    expect(t.push(130, 21000)).toBe(true);
    expect(t.ratePerMin(21000)).toBeCloseTo(90, 10);
  });

  it('reset は逆行 streak も戻すので取り直しまで改めて 3 回必要', () => {
    const t = createCommentRateTrack();
    t.push(100, 1000);
    t.push(90, 2000);
    t.push(80, 3000);
    t.reset();
    t.push(100, 1000);
    expect(t.push(90, 2000)).toBe(false);
    expect(t.push(80, 3000)).toBe(false);
    expect(t.push(70, 4000)).toBe(true);
  });

  it('空の状態や連続 reset でもエラーにならない', () => {
    const t = createCommentRateTrack();
    expect(() => t.reset()).not.toThrow();
    expect(() => t.reset()).not.toThrow();
    expect(t.ratePerMin(1000)).toBeNull();
    expect(t.push(1, 1000)).toBe(true);
  });
});

describe('formatCommentRate', () => {
  it('null / undefined / 非数 / 0 以下は空文字', () => {
    expect(formatCommentRate(null)).toBe('');
    expect(formatCommentRate(undefined)).toBe('');
    expect(formatCommentRate(NaN)).toBe('');
    expect(formatCommentRate(Infinity)).toBe('');
    expect(formatCommentRate(-Infinity)).toBe('');
    expect(formatCommentRate(0)).toBe('');
    expect(formatCommentRate(-0)).toBe('');
    expect(formatCommentRate(-1)).toBe('');
    expect(formatCommentRate(-100)).toBe('');
    expect(formatCommentRate('')).toBe('');
    expect(formatCommentRate('abc')).toBe('');
    expect(formatCommentRate('テスト')).toBe('');
    expect(formatCommentRate('📝')).toBe('');
    expect(formatCommentRate('５')).toBe('');
    expect(formatCommentRate({})).toBe('');
    expect(formatCommentRate([])).toBe('');
  });

  it('1 未満は小数 1 桁（現状の丸めを含む）', () => {
    expect(formatCommentRate(0.66)).toBe('+0.7/分');
    expect(formatCommentRate(0.04)).toBe('+0.0/分');
    expect(formatCommentRate(0.05)).toBe('+0.1/分');
    expect(formatCommentRate(0.1)).toBe('+0.1/分');
    expect(formatCommentRate(0.5)).toBe('+0.5/分');
    expect(formatCommentRate(0.94)).toBe('+0.9/分');
    expect(formatCommentRate(0.95)).toBe('+1.0/分');
    expect(formatCommentRate(0.99)).toBe('+1.0/分');
    expect(formatCommentRate(0.0001)).toBe('+0.0/分');
  });

  it('1 以上は四捨五入して整数表示', () => {
    expect(formatCommentRate(1)).toBe('+1/分');
    expect(formatCommentRate(1.4)).toBe('+1/分');
    expect(formatCommentRate(1.5)).toBe('+2/分');
    expect(formatCommentRate(2.5)).toBe('+3/分');
    expect(formatCommentRate(66)).toBe('+66/分');
    expect(formatCommentRate(99.5)).toBe('+100/分');
    expect(formatCommentRate(999.4)).toBe('+999/分');
    expect(formatCommentRate(999.5)).toBe('+1,000/分');
  });

  it('ja-JP の千区切りが付く', () => {
    expect(formatCommentRate(1234.5)).toBe('+1,235/分');
    expect(formatCommentRate(1234.4)).toBe('+1,234/分');
    expect(formatCommentRate(10000)).toBe('+10,000/分');
    expect(formatCommentRate(1000000)).toBe('+1,000,000/分');
    expect(formatCommentRate(12345678)).toBe('+12,345,678/分');
  });

  it('数値文字列は Number 変換される', () => {
    expect(formatCommentRate('5')).toBe('+5/分');
    expect(formatCommentRate('0.66')).toBe('+0.7/分');
    expect(formatCommentRate('1234.5')).toBe('+1,235/分');
    expect(formatCommentRate(' 5 ')).toBe('+5/分');
    expect(formatCommentRate('0')).toBe('');
    expect(formatCommentRate('-5')).toBe('');
  });

  it('巨大な有限値は千区切り付きで表示され、Infinity は空文字', () => {
    expect(formatCommentRate(1e9)).toBe('+1,000,000,000/分');
    expect(formatCommentRate(Number.MAX_SAFE_INTEGER)).toBe(
      `+${Math.round(Number.MAX_SAFE_INTEGER).toLocaleString('ja-JP')}/分`,
    );
    expect(formatCommentRate(Infinity)).toBe('');
  });

  it('ratePerMin の戻り値と組み合わせて表示できる', () => {
    const t = createCommentRateTrack();
    expect(formatCommentRate(t.ratePerMin(1000))).toBe('');
    t.push(100, 1000);
    t.push(130, 21000);
    expect(formatCommentRate(t.ratePerMin(21000))).toBe('+90/分');
    t.push(160, 31000);
    // 直前 130@21000 は 10 秒しか離れていないので、100@1000 と比べる。(160-100)/30000*60000 = 120
    expect(formatCommentRate(t.ratePerMin(31000))).toBe('+120/分');
    expect(formatCommentRate(t.ratePerMin(151000))).toBe('');
  });
});
