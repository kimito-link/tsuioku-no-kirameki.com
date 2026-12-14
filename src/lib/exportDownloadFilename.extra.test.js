import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  formatBroadcastDateYmdJst,
  sanitizeLiveIdForFilename,
  resolveBroadcastStartMs,
  buildHtmlReportDownloadFilename,
  buildMarketingReportDownloadFilename
} from './exportDownloadFilename.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('formatBroadcastDateYmdJst', () => {
  it('UTC の日中は JST でも同日になる', () => {
    expect(formatBroadcastDateYmdJst(Date.UTC(2026, 0, 1, 0, 0, 0, 0))).toBe('2026-01-01');
    expect(formatBroadcastDateYmdJst(Date.UTC(2026, 5, 2, 5, 30, 0, 0))).toBe('2026-06-02');
  });

  it('JST 日付境界: UTC 14:59:59.999 は当日、UTC 15:00:00.000 は翌日', () => {
    expect(formatBroadcastDateYmdJst(Date.UTC(2026, 5, 2, 14, 59, 59, 999))).toBe('2026-06-02');
    expect(formatBroadcastDateYmdJst(Date.UTC(2026, 5, 2, 15, 0, 0, 0))).toBe('2026-06-03');
  });

  it('JST 日付境界で年をまたぐ', () => {
    expect(formatBroadcastDateYmdJst(Date.UTC(2025, 11, 31, 14, 59, 59, 999))).toBe('2025-12-31');
    expect(formatBroadcastDateYmdJst(Date.UTC(2025, 11, 31, 15, 0, 0, 0))).toBe('2026-01-01');
  });

  it('うるう日をまたぐ', () => {
    expect(formatBroadcastDateYmdJst(Date.UTC(2024, 1, 29, 14, 59, 59, 999))).toBe('2024-02-29');
    expect(formatBroadcastDateYmdJst(Date.UTC(2024, 1, 29, 15, 0, 0, 0))).toBe('2024-03-01');
  });

  it('文字列の epoch ms も数値として扱う', () => {
    expect(formatBroadcastDateYmdJst(String(Date.UTC(2026, 5, 2, 15, 0, 0, 0)))).toBe('2026-06-03');
    expect(formatBroadcastDateYmdJst('1000')).toBe('1970-01-01');
  });

  it('1 は JST で 1970-01-01 になる', () => {
    expect(formatBroadcastDateYmdJst(1)).toBe('1970-01-01');
  });

  it('0・負数は unknown-date', () => {
    expect(formatBroadcastDateYmdJst(0)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(-1)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(-86400000)).toBe('unknown-date');
  });

  it('null / undefined / 空文字 / 空白は unknown-date', () => {
    expect(formatBroadcastDateYmdJst(null)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(undefined)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst('')).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst('   ')).toBe('unknown-date');
  });

  it('数値化できない値・NaN・Infinity は unknown-date', () => {
    expect(formatBroadcastDateYmdJst('abc')).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst('2026-06-02')).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(NaN)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(Infinity)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(-Infinity)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst({})).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst([])).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(true)).toBe('1970-01-01');
  });

  it('Date の有効範囲を超える巨大な値は unknown-date', () => {
    expect(formatBroadcastDateYmdJst(8640000000000001)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(Number.MAX_SAFE_INTEGER)).toBe('unknown-date');
    expect(formatBroadcastDateYmdJst(1e30)).toBe('unknown-date');
  });

  it('小数 ms は Date として扱われる', () => {
    expect(formatBroadcastDateYmdJst(Date.UTC(2026, 5, 2, 15, 0, 0, 0) + 0.9)).toBe('2026-06-03');
  });
});

describe('sanitizeLiveIdForFilename', () => {
  it('通常の lv 形式はそのまま返す', () => {
    expect(sanitizeLiveIdForFilename('lv123')).toBe('lv123');
    expect(sanitizeLiveIdForFilename('lv1')).toBe('lv1');
    expect(sanitizeLiveIdForFilename('lv123456789012345')).toBe('lv123456789012345');
  });

  it('チャンネル放送(ch…)もそのまま返す', () => {
    expect(sanitizeLiveIdForFilename('ch2646436')).toBe('ch2646436');
  });

  it('大文字は小文字化し、前後の空白を取り除く', () => {
    expect(sanitizeLiveIdForFilename('  LV123  ')).toBe('lv123');
    expect(sanitizeLiveIdForFilename('\tLv999\n')).toBe('lv999');
    expect(sanitizeLiveIdForFilename('ABC-DEF_123')).toBe('abc-def_123');
  });

  it('lv 形式でなくても安全な文字列はそのまま返す', () => {
    expect(sanitizeLiveIdForFilename('test-live_001')).toBe('test-live_001');
    expect(sanitizeLiveIdForFilename('lv123abc')).toBe('lv123abc');
    expect(sanitizeLiveIdForFilename('lv1234567890123456')).toBe('lv1234567890123456');
    expect(sanitizeLiveIdForFilename('lv')).toBe('lv');
  });

  it('空・null・undefined・falsy は unknown', () => {
    expect(sanitizeLiveIdForFilename('')).toBe('unknown');
    expect(sanitizeLiveIdForFilename('   ')).toBe('unknown');
    expect(sanitizeLiveIdForFilename(null)).toBe('unknown');
    expect(sanitizeLiveIdForFilename(undefined)).toBe('unknown');
    expect(sanitizeLiveIdForFilename(0)).toBe('unknown');
    expect(sanitizeLiveIdForFilename(false)).toBe('unknown');
  });

  it('数値は文字列化する', () => {
    expect(sanitizeLiveIdForFilename(12345)).toBe('12345');
  });

  it('ファイル名に使えない文字は置換せず除去する', () => {
    expect(sanitizeLiveIdForFilename('lv/1\\2:3*4?5"6<7>8|9')).toBe('lv123456789');
    expect(sanitizeLiveIdForFilename('/\\:*?"<>|')).toBe('unknown');
    expect(sanitizeLiveIdForFilename('a/b\\c:d')).toBe('abcd');
  });

  it('.. は除去する（非重複のグローバル置換）', () => {
    expect(sanitizeLiveIdForFilename('lv..123')).toBe('lv123');
    expect(sanitizeLiveIdForFilename('..lv123..')).toBe('lv123');
    expect(sanitizeLiveIdForFilename('..')).toBe('unknown');
    expect(sanitizeLiveIdForFilename('....')).toBe('unknown');
    expect(sanitizeLiveIdForFilename('a....b')).toBe('ab');
    expect(sanitizeLiveIdForFilename('a...b')).toBe('a.b');
    expect(sanitizeLiveIdForFilename('a.b.c')).toBe('a.b.c');
    expect(sanitizeLiveIdForFilename('../lv123')).toBe('lv123');
  });

  it('除去後に空になるものは unknown', () => {
    expect(sanitizeLiveIdForFilename('///')).toBe('unknown');
    expect(sanitizeLiveIdForFilename(':::')).toBe('unknown');
    expect(sanitizeLiveIdForFilename('..//..')).toBe('unknown');
  });

  it('32 文字に切り詰める', () => {
    expect(sanitizeLiveIdForFilename('a'.repeat(32))).toBe('a'.repeat(32));
    expect(sanitizeLiveIdForFilename('a'.repeat(33))).toBe('a'.repeat(32));
    expect(sanitizeLiveIdForFilename('a'.repeat(100))).toBe('a'.repeat(32));
    expect(sanitizeLiveIdForFilename('lv' + '1'.repeat(40))).toBe('lv' + '1'.repeat(30));
  });

  it('切り詰めは禁止文字の除去後に行う', () => {
    expect(sanitizeLiveIdForFilename('ab/' + 'c'.repeat(40))).toBe('ab' + 'c'.repeat(30));
    expect(sanitizeLiveIdForFilename('..' + 'd'.repeat(40))).toBe('d'.repeat(32));
  });

  it('全角文字は保持し、全角英大文字は小文字化する', () => {
    expect(sanitizeLiveIdForFilename('テスト123')).toBe('テスト123');
    expect(sanitizeLiveIdForFilename('ＡＢＣ１２３')).toBe('ａｂｃ１２３');
    expect(sanitizeLiveIdForFilename('ｌｖ１２３')).toBe('ｌｖ１２３');
  });

  it('絵文字は保持する', () => {
    expect(sanitizeLiveIdForFilename('test😀id')).toBe('test😀id');
    expect(sanitizeLiveIdForFilename('😀😀')).toBe('😀😀');
  });

  it('制御文字やドット単体などは仕様どおり保持する', () => {
    expect(sanitizeLiveIdForFilename('.')).toBe('.');
    expect(sanitizeLiveIdForFilename('-')).toBe('-');
    expect(sanitizeLiveIdForFilename('a b')).toBe('a b');
  });
});

describe('resolveBroadcastStartMs', () => {
  const t1 = Date.UTC(2026, 5, 2, 1, 0, 0, 0);
  const t2 = Date.UTC(2026, 5, 2, 2, 0, 0, 0);
  const t3 = Date.UTC(2026, 5, 2, 3, 0, 0, 0);

  it('コメントの最古 capturedAt を返す（順序に依存しない）', () => {
    expect(
      resolveBroadcastStartMs({
        comments: [{ capturedAt: t3 }, { capturedAt: t1 }, { capturedAt: t2 }],
        nowMs: t3
      })
    ).toBe(t1);
  });

  it('コメントが 1 件だけならその値を返す', () => {
    expect(resolveBroadcastStartMs({ comments: [{ capturedAt: t2 }] })).toBe(t2);
  });

  it('文字列の capturedAt も数値として扱う', () => {
    expect(
      resolveBroadcastStartMs({ comments: [{ capturedAt: String(t2) }, { capturedAt: t3 }] })
    ).toBe(t2);
  });

  it('無効な capturedAt は無視する', () => {
    expect(
      resolveBroadcastStartMs({
        comments: [
          null,
          undefined,
          {},
          { capturedAt: 0 },
          { capturedAt: -1 },
          { capturedAt: NaN },
          { capturedAt: Infinity },
          { capturedAt: 'abc' },
          { capturedAt: null },
          { capturedAt: t2 }
        ],
        nowMs: t3
      })
    ).toBe(t2);
  });

  it('コメントが snapshot より優先される（snapshot が古くても）', () => {
    expect(
      resolveBroadcastStartMs({
        comments: [{ capturedAt: t2 }],
        snapshot: { startAtMs: t1, programStartAtMs: t1 },
        nowMs: t1
      })
    ).toBe(t2);
  });

  it('有効なコメントが無ければ snapshot.startAtMs を使う', () => {
    expect(
      resolveBroadcastStartMs({
        comments: [{ capturedAt: 0 }, { capturedAt: 'x' }],
        snapshot: { startAtMs: t1, programStartAtMs: t2 },
        nowMs: t3
      })
    ).toBe(t1);
  });

  it('startAtMs が無効なら programStartAtMs を使う', () => {
    expect(
      resolveBroadcastStartMs({
        comments: [],
        snapshot: { startAtMs: 0, programStartAtMs: t2 },
        nowMs: t3
      })
    ).toBe(t2);
    expect(
      resolveBroadcastStartMs({
        comments: null,
        snapshot: { startAtMs: 'abc', programStartAtMs: String(t1) },
        nowMs: t3
      })
    ).toBe(t1);
    expect(
      resolveBroadcastStartMs({
        snapshot: { programStartAtMs: t2 },
        nowMs: t3
      })
    ).toBe(t2);
  });

  it('comments が配列でない場合は空として扱う', () => {
    expect(resolveBroadcastStartMs({ comments: 'not-array', snapshot: { startAtMs: t1 } })).toBe(t1);
    expect(resolveBroadcastStartMs({ comments: 123, nowMs: t2 })).toBe(t2);
    expect(resolveBroadcastStartMs({ comments: {}, nowMs: t2 })).toBe(t2);
  });

  it('snapshot が無い・オブジェクトでない場合は nowMs を使う', () => {
    expect(resolveBroadcastStartMs({ comments: [], snapshot: null, nowMs: t2 })).toBe(t2);
    expect(resolveBroadcastStartMs({ comments: [], snapshot: 'x', nowMs: t2 })).toBe(t2);
    expect(resolveBroadcastStartMs({ comments: [], snapshot: 42, nowMs: t2 })).toBe(t2);
    expect(
      resolveBroadcastStartMs({
        comments: [],
        snapshot: { startAtMs: -1, programStartAtMs: NaN },
        nowMs: t3
      })
    ).toBe(t3);
  });

  it('nowMs が文字列でも数値として扱う', () => {
    expect(resolveBroadcastStartMs({ nowMs: String(t1) })).toBe(t1);
  });

  it('nowMs が無効なら Date.now() にフォールバックする', () => {
    for (const bad of [undefined, 0, -1, NaN, Infinity, 'abc', null]) {
      const before = Date.now();
      const got = resolveBroadcastStartMs({ comments: [], snapshot: null, nowMs: bad });
      const after = Date.now();
      expect(got).toBeGreaterThanOrEqual(before);
      expect(got).toBeLessThanOrEqual(after);
    }
  });

  it('引数省略・空オブジェクトでも Date.now() にフォールバックする', () => {
    const before = Date.now();
    const a = resolveBroadcastStartMs();
    const b = resolveBroadcastStartMs({});
    const c = resolveBroadcastStartMs(undefined);
    const after = Date.now();
    for (const got of [a, b, c]) {
      expect(got).toBeGreaterThanOrEqual(before);
      expect(got).toBeLessThanOrEqual(after);
    }
  });

  it('null を渡すと TypeError になる', () => {
    expect(() => resolveBroadcastStartMs(null)).toThrow(TypeError);
  });
});

describe('buildHtmlReportDownloadFilename / buildMarketingReportDownloadFilename', () => {
  const start = Date.UTC(2026, 5, 2, 15, 0, 0, 0); // JST 2026-06-03 00:00

  it('HTML 版は `${date}_${lv}.html`', () => {
    expect(buildHtmlReportDownloadFilename('lv123', { nowMs: start })).toBe('2026-06-03_lv123.html');
  });

  it('マーケ版は `${date}_${lv}_marketing.html`', () => {
    expect(buildMarketingReportDownloadFilename('lv123', { nowMs: start })).toBe(
      '2026-06-03_lv123_marketing.html'
    );
  });

  it('JST 境界の直前は前日の日付になる', () => {
    const justBefore = Date.UTC(2026, 5, 2, 14, 59, 59, 999);
    expect(buildHtmlReportDownloadFilename('lv123', { nowMs: justBefore })).toBe('2026-06-02_lv123.html');
    expect(buildMarketingReportDownloadFilename('lv123', { nowMs: justBefore })).toBe(
      '2026-06-02_lv123_marketing.html'
    );
  });

  it('liveId はサニタイズされる（大文字・空白・禁止文字・..）', () => {
    expect(buildHtmlReportDownloadFilename('  LV/1:2..3  ', { nowMs: start })).toBe('2026-06-03_lv123.html');
    expect(buildMarketingReportDownloadFilename('../LV999', { nowMs: start })).toBe(
      '2026-06-03_lv999_marketing.html'
    );
  });

  it('liveId が空・null・undefined なら unknown になる', () => {
    expect(buildHtmlReportDownloadFilename('', { nowMs: start })).toBe('2026-06-03_unknown.html');
    expect(buildHtmlReportDownloadFilename(null, { nowMs: start })).toBe('2026-06-03_unknown.html');
    expect(buildHtmlReportDownloadFilename(undefined, { nowMs: start })).toBe('2026-06-03_unknown.html');
    expect(buildMarketingReportDownloadFilename('///', { nowMs: start })).toBe(
      '2026-06-03_unknown_marketing.html'
    );
  });

  it('長い liveId は 32 文字に切り詰められる', () => {
    expect(buildHtmlReportDownloadFilename('a'.repeat(50), { nowMs: start })).toBe(
      `2026-06-03_${'a'.repeat(32)}.html`
    );
  });

  it('全角・絵文字の liveId は保持される', () => {
    expect(buildHtmlReportDownloadFilename('テスト😀01', { nowMs: start })).toBe('2026-06-03_テスト😀01.html');
  });

  it('日付は comments の最古 capturedAt から決まる', () => {
    const opts = {
      comments: [
        { capturedAt: Date.UTC(2026, 5, 3, 0, 0, 0, 0) },
        { capturedAt: Date.UTC(2026, 5, 2, 15, 0, 0, 0) }
      ],
      snapshot: { startAtMs: Date.UTC(2020, 0, 1, 0, 0, 0, 0) },
      nowMs: Date.UTC(2020, 0, 1, 0, 0, 0, 0)
    };
    expect(buildHtmlReportDownloadFilename('lv777', opts)).toBe('2026-06-03_lv777.html');
    expect(buildMarketingReportDownloadFilename('lv777', opts)).toBe('2026-06-03_lv777_marketing.html');
  });

  it('日付は snapshot からも決まる', () => {
    expect(
      buildHtmlReportDownloadFilename('lv777', {
        comments: [],
        snapshot: { programStartAtMs: Date.UTC(2026, 5, 2, 14, 59, 59, 999) }
      })
    ).toBe('2026-06-02_lv777.html');
  });

  it('opts 省略時は Date.now() の日付を使う', () => {
    vi.spyOn(Date, 'now').mockReturnValue(start);
    expect(buildHtmlReportDownloadFilename('lv123')).toBe('2026-06-03_lv123.html');
    expect(buildMarketingReportDownloadFilename('lv123')).toBe('2026-06-03_lv123_marketing.html');
    expect(buildHtmlReportDownloadFilename('lv123', {})).toBe('2026-06-03_lv123.html');
  });

  it('Date.now() が 0 を返す異常時は unknown-date になる', () => {
    vi.spyOn(Date, 'now').mockReturnValue(0);
    expect(buildHtmlReportDownloadFilename('lv123', {})).toBe('unknown-date_lv123.html');
    expect(buildMarketingReportDownloadFilename('lv123', {})).toBe('unknown-date_lv123_marketing.html');
  });
});