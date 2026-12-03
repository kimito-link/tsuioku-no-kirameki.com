import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CARD_FRESHNESS_STALE_MS,
  formatAgoLabel,
  formatCardFreshnessNote,
} from './cardFreshnessNote.js';

const BASE_NOW = 1_700_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * DAY_MS;

describe('CARD_FRESHNESS_STALE_MS', () => {
  it('90秒である', () => {
    expect(CARD_FRESHNESS_STALE_MS).toBe(90 * 1000);
    expect(CARD_FRESHNESS_STALE_MS).toBe(90000);
  });
});

describe('formatAgoLabel', () => {
  describe('境界値: たった今 / 秒', () => {
    it('0 は たった今', () => {
      expect(formatAgoLabel(0)).toBe('たった今');
    });
    it('1 は たった今', () => {
      expect(formatAgoLabel(1)).toBe('たった今');
    });
    it('999 は たった今', () => {
      expect(formatAgoLabel(999)).toBe('たった今');
    });
    it('4999 は たった今（5秒未満）', () => {
      expect(formatAgoLabel(4999)).toBe('たった今');
    });
    it('5000 は 5秒前（切り替わり）', () => {
      expect(formatAgoLabel(5000)).toBe('5秒前');
    });
    it('5001 は 5秒前', () => {
      expect(formatAgoLabel(5001)).toBe('5秒前');
    });
    it('5999 は 5秒前（切り捨て）', () => {
      expect(formatAgoLabel(5999)).toBe('5秒前');
    });
    it('59999 は 59秒前', () => {
      expect(formatAgoLabel(59999)).toBe('59秒前');
    });
  });

  describe('境界値: 分 / 時間 / 日', () => {
    it('60000 は 1分前（切り替わり）', () => {
      expect(formatAgoLabel(60000)).toBe('1分前');
    });
    it('60001 は 1分前', () => {
      expect(formatAgoLabel(60001)).toBe('1分前');
    });
    it('119999 は 1分前', () => {
      expect(formatAgoLabel(119999)).toBe('1分前');
    });
    it('120000 は 2分前', () => {
      expect(formatAgoLabel(120000)).toBe('2分前');
    });
    it('3599999 は 59分前', () => {
      expect(formatAgoLabel(3599999)).toBe('59分前');
    });
    it('3600000 は 1時間前（切り替わり）', () => {
      expect(formatAgoLabel(3600000)).toBe('1時間前');
    });
    it('3600001 は 1時間前', () => {
      expect(formatAgoLabel(3600001)).toBe('1時間前');
    });
    it('86399999 は 23時間前', () => {
      expect(formatAgoLabel(86399999)).toBe('23時間前');
    });
    it('86400000 は 1日前（切り替わり）', () => {
      expect(formatAgoLabel(86400000)).toBe('1日前');
    });
    it('86400001 は 1日前', () => {
      expect(formatAgoLabel(86400001)).toBe('1日前');
    });
    it('172800000 は 2日前', () => {
      expect(formatAgoLabel(172800000)).toBe('2日前');
    });
    it('7日ちょうどは 7日前', () => {
      expect(formatAgoLabel(SEVEN_DAYS_MS)).toBe('7日前');
    });
    it('7日+1ms も 7日前（この関数単体では上限なし）', () => {
      expect(formatAgoLabel(SEVEN_DAYS_MS + 1)).toBe('7日前');
    });
    it('365日は 365日前', () => {
      expect(formatAgoLabel(DAY_MS * 365)).toBe('365日前');
    });
    it('巨大な値は日数に換算される', () => {
      expect(formatAgoLabel(1_000_000_000_000)).toBe('11574日前');
    });
    it('Number.MAX_SAFE_INTEGER でも日数になる', () => {
      expect(formatAgoLabel(Number.MAX_SAFE_INTEGER)).toBe('104249991日前');
    });
  });

  describe('異常な入力', () => {
    it('負数は空文字', () => {
      expect(formatAgoLabel(-1)).toBe('');
      expect(formatAgoLabel(-5000)).toBe('');
      expect(formatAgoLabel(-0.1)).toBe('');
    });
    it('-0 は負数扱いではなく たった今', () => {
      expect(formatAgoLabel(-0)).toBe('たった今');
    });
    it('NaN は空文字', () => {
      expect(formatAgoLabel(NaN)).toBe('');
    });
    it('Infinity / -Infinity は空文字', () => {
      expect(formatAgoLabel(Infinity)).toBe('');
      expect(formatAgoLabel(-Infinity)).toBe('');
    });
    it('undefined は空文字', () => {
      expect(formatAgoLabel(undefined)).toBe('');
    });
    it('null は Number(null)===0 のため たった今', () => {
      expect(formatAgoLabel(null)).toBe('たった今');
    });
    it('空文字は Number("")===0 のため たった今', () => {
      expect(formatAgoLabel('')).toBe('たった今');
    });
    it('空白文字は Number が 0 のため たった今', () => {
      expect(formatAgoLabel('   ')).toBe('たった今');
      expect(formatAgoLabel('　')).toBe('たった今');
    });
    it('文字列数値は数値として扱われる', () => {
      expect(formatAgoLabel('0')).toBe('たった今');
      expect(formatAgoLabel('4999')).toBe('たった今');
      expect(formatAgoLabel('5000')).toBe('5秒前');
      expect(formatAgoLabel('60000')).toBe('1分前');
      expect(formatAgoLabel('3600000')).toBe('1時間前');
      expect(formatAgoLabel('86400000')).toBe('1日前');
      expect(formatAgoLabel(' 5000 ')).toBe('5秒前');
    });
    it('文字列の負数 / 非数値は空文字', () => {
      expect(formatAgoLabel('-1')).toBe('');
      expect(formatAgoLabel('abc')).toBe('');
      expect(formatAgoLabel('5秒')).toBe('');
      expect(formatAgoLabel('Infinity')).toBe('');
    });
    it('全角数字は Number で NaN になるため空文字', () => {
      expect(formatAgoLabel('５０００')).toBe('');
      expect(formatAgoLabel('６００００')).toBe('');
    });
    it('絵文字・全角文字は空文字', () => {
      expect(formatAgoLabel('🎉')).toBe('');
      expect(formatAgoLabel('あ')).toBe('');
      expect(formatAgoLabel('たった今')).toBe('');
    });
    it('boolean は Number 変換される', () => {
      expect(formatAgoLabel(true)).toBe('たった今');
      expect(formatAgoLabel(false)).toBe('たった今');
    });
    it('小数ミリ秒は切り捨てられる', () => {
      expect(formatAgoLabel(4999.9)).toBe('たった今');
      expect(formatAgoLabel(5000.9)).toBe('5秒前');
      expect(formatAgoLabel(59999.9)).toBe('59秒前');
    });
    it('空配列は 0 、空オブジェクトは NaN', () => {
      expect(formatAgoLabel([])).toBe('たった今');
      expect(formatAgoLabel({})).toBe('');
    });
  });
});

describe('formatCardFreshnessNote', () => {
  describe('基本形と autoRefreshing', () => {
    it('経過0は たった今', () => {
      expect(formatCardFreshnessNote(BASE_NOW, { nowMs: BASE_NOW })).toBe('最終更新: たった今');
    });
    it('12秒前', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: BASE_NOW })).toBe('最終更新: 12秒前');
    });
    it('autoRefreshing:true は自動更新中を添える', () => {
      expect(
        formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: BASE_NOW, autoRefreshing: true }),
      ).toBe('最終更新: 12秒前・自動更新中');
    });
    it('autoRefreshing:false は添えない', () => {
      expect(
        formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: BASE_NOW, autoRefreshing: false }),
      ).toBe('最終更新: 12秒前');
    });
    it('autoRefreshing 未指定は添えない', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: BASE_NOW })).toBe('最終更新: 12秒前');
    });
    it("autoRefreshing:'true'（文字列）は true ではないので添えない", () => {
      expect(
        formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: BASE_NOW, autoRefreshing: 'true' }),
      ).toBe('最終更新: 12秒前');
    });
    it('autoRefreshing:1 / null / {} は添えない', () => {
      expect(
        formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: BASE_NOW, autoRefreshing: 1 }),
      ).toBe('最終更新: 12秒前');
      expect(
        formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: BASE_NOW, autoRefreshing: null }),
      ).toBe('最終更新: 12秒前');
      expect(
        formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: BASE_NOW, autoRefreshing: {} }),
      ).toBe('最終更新: 12秒前');
    });
    it('分・時間・日もそのまま入る（stale 側）', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 180000, { nowMs: BASE_NOW })).toBe(
        '最終更新: 3分前（少し前の値）',
      );
      expect(formatCardFreshnessNote(BASE_NOW - 3600000, { nowMs: BASE_NOW })).toBe(
        '最終更新: 1時間前（少し前の値）',
      );
      expect(formatCardFreshnessNote(BASE_NOW - DAY_MS, { nowMs: BASE_NOW })).toBe(
        '最終更新: 1日前（少し前の値）',
      );
    });
  });

  describe('境界値: ageMs の切り替わり', () => {
    it('age 4999 は たった今、5000 は 5秒前', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 4999, { nowMs: BASE_NOW })).toBe('最終更新: たった今');
      expect(formatCardFreshnessNote(BASE_NOW - 5000, { nowMs: BASE_NOW })).toBe('最終更新: 5秒前');
    });
    it('age 59999 は 59秒前、60000 は 1分前', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 59999, { nowMs: BASE_NOW })).toBe('最終更新: 59秒前');
      expect(formatCardFreshnessNote(BASE_NOW - 60000, { nowMs: BASE_NOW })).toBe('最終更新: 1分前');
    });
    it('age 3599999 は 59分前（少し前の値）、3600000 は 1時間前（少し前の値）', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 3599999, { nowMs: BASE_NOW })).toBe(
        '最終更新: 59分前（少し前の値）',
      );
      expect(formatCardFreshnessNote(BASE_NOW - 3600000, { nowMs: BASE_NOW })).toBe(
        '最終更新: 1時間前（少し前の値）',
      );
    });
    it('age 86399999 は 23時間前、86400000 は 1日前（いずれも少し前の値）', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 86399999, { nowMs: BASE_NOW })).toBe(
        '最終更新: 23時間前（少し前の値）',
      );
      expect(formatCardFreshnessNote(BASE_NOW - 86400000, { nowMs: BASE_NOW })).toBe(
        '最終更新: 1日前（少し前の値）',
      );
    });
  });

  describe('境界値: CARD_FRESHNESS_STALE_MS（90秒）', () => {
    it('ちょうど90秒は stale ではない', () => {
      expect(formatCardFreshnessNote(BASE_NOW - CARD_FRESHNESS_STALE_MS, { nowMs: BASE_NOW })).toBe(
        '最終更新: 1分前',
      );
      expect(
        formatCardFreshnessNote(BASE_NOW - CARD_FRESHNESS_STALE_MS, {
          nowMs: BASE_NOW,
          autoRefreshing: true,
        }),
      ).toBe('最終更新: 1分前・自動更新中');
    });
    it('90秒-1ms は stale ではない', () => {
      expect(
        formatCardFreshnessNote(BASE_NOW - (CARD_FRESHNESS_STALE_MS - 1), {
          nowMs: BASE_NOW,
          autoRefreshing: true,
        }),
      ).toBe('最終更新: 1分前・自動更新中');
    });
    it('90秒+1ms は stale で、自動更新中より優先される', () => {
      expect(formatCardFreshnessNote(BASE_NOW - (CARD_FRESHNESS_STALE_MS + 1), { nowMs: BASE_NOW })).toBe(
        '最終更新: 1分前（少し前の値）',
      );
      expect(
        formatCardFreshnessNote(BASE_NOW - (CARD_FRESHNESS_STALE_MS + 1), {
          nowMs: BASE_NOW,
          autoRefreshing: true,
        }),
      ).toBe('最終更新: 1分前（少し前の値）');
    });
  });

  describe('境界値: 未来時刻（時計ずれ）', () => {
    it('未来 1ms / 59999ms は age 0 として たった今', () => {
      expect(formatCardFreshnessNote(BASE_NOW + 1, { nowMs: BASE_NOW })).toBe('最終更新: たった今');
      expect(formatCardFreshnessNote(BASE_NOW + 59999, { nowMs: BASE_NOW })).toBe('最終更新: たった今');
    });
    it('未来ちょうど -60000（60秒先）は出る', () => {
      expect(formatCardFreshnessNote(BASE_NOW + 60000, { nowMs: BASE_NOW })).toBe('最終更新: たった今');
      expect(
        formatCardFreshnessNote(BASE_NOW + 60000, { nowMs: BASE_NOW, autoRefreshing: true }),
      ).toBe('最終更新: たった今・自動更新中');
    });
    it('未来 60001ms を超えると空文字', () => {
      expect(formatCardFreshnessNote(BASE_NOW + 60001, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(BASE_NOW + 3600000, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(BASE_NOW + SEVEN_DAYS_MS, { nowMs: BASE_NOW })).toBe('');
    });
  });

  describe('境界値: 7日', () => {
    it('7日ちょうどは出る', () => {
      expect(formatCardFreshnessNote(BASE_NOW - SEVEN_DAYS_MS, { nowMs: BASE_NOW })).toBe(
        '最終更新: 7日前（少し前の値）',
      );
    });
    it('7日-1ms は出る', () => {
      expect(formatCardFreshnessNote(BASE_NOW - (SEVEN_DAYS_MS - 1), { nowMs: BASE_NOW })).toBe(
        '最終更新: 6日前（少し前の値）',
      );
    });
    it('7日+1ms は空文字', () => {
      expect(formatCardFreshnessNote(BASE_NOW - (SEVEN_DAYS_MS + 1), { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(BASE_NOW - SEVEN_DAYS_MS * 10, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(1, { nowMs: BASE_NOW })).toBe('');
    });
  });

  describe('capturedAtMs の異常な入力', () => {
    it('0 / 負数は空文字', () => {
      expect(formatCardFreshnessNote(0, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(-1, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(-BASE_NOW, { nowMs: BASE_NOW })).toBe('');
    });
    it('null は Number(null)===0 のため空文字', () => {
      expect(formatCardFreshnessNote(null, { nowMs: BASE_NOW })).toBe('');
    });
    it('undefined / NaN は空文字', () => {
      expect(formatCardFreshnessNote(undefined, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(NaN, { nowMs: BASE_NOW })).toBe('');
    });
    it('空文字 / 空白は 0 のため空文字', () => {
      expect(formatCardFreshnessNote('', { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote('   ', { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote('　', { nowMs: BASE_NOW })).toBe('');
    });
    it('Infinity / -Infinity は空文字', () => {
      expect(formatCardFreshnessNote(Infinity, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(-Infinity, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote('Infinity', { nowMs: BASE_NOW })).toBe('');
    });
    it('文字列数値の時刻は数値として扱われる', () => {
      expect(formatCardFreshnessNote(String(BASE_NOW - 12000), { nowMs: BASE_NOW })).toBe(
        '最終更新: 12秒前',
      );
      expect(formatCardFreshnessNote(` ${BASE_NOW - 5000} `, { nowMs: BASE_NOW })).toBe('最終更新: 5秒前');
      expect(formatCardFreshnessNote('0', { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote('-1', { nowMs: BASE_NOW })).toBe('');
    });
    it('非数値文字列・全角数字・絵文字は空文字', () => {
      expect(formatCardFreshnessNote('abc', { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote('１７００００００００００', { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote('🎉', { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote('テスト用ＩＤ１２３', { nowMs: BASE_NOW })).toBe('');
    });
    it('boolean true は 1ms として扱われ古すぎるため空文字、false は 0 のため空文字', () => {
      expect(formatCardFreshnessNote(true, { nowMs: BASE_NOW })).toBe('');
      expect(formatCardFreshnessNote(false, { nowMs: BASE_NOW })).toBe('');
    });
    it('巨大な未来時刻は空文字、巨大な nowMs との差が小さければ出る', () => {
      expect(formatCardFreshnessNote(Number.MAX_SAFE_INTEGER, { nowMs: BASE_NOW })).toBe('');
      expect(
        formatCardFreshnessNote(Number.MAX_SAFE_INTEGER - 5000, { nowMs: Number.MAX_SAFE_INTEGER }),
      ).toBe('最終更新: 5秒前');
    });
  });

  describe('opts / nowMs の扱い', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(BASE_NOW);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('opts 省略時は Date.now() を使う', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 12000)).toBe('最終更新: 12秒前');
      expect(formatCardFreshnessNote(BASE_NOW - 4999)).toBe('最終更新: たった今');
      expect(formatCardFreshnessNote(BASE_NOW)).toBe('最終更新: たった今');
    });
    it('opts が空オブジェクトでも Date.now() を使う', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 60000, {})).toBe('最終更新: 1分前');
    });
    it('nowMs が数値でない場合は Date.now() にフォールバックする', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: String(BASE_NOW) })).toBe(
        '最終更新: 12秒前',
      );
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: NaN })).toBe('最終更新: 12秒前');
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: Infinity })).toBe('最終更新: 12秒前');
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: -Infinity })).toBe('最終更新: 12秒前');
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: null })).toBe('最終更新: 12秒前');
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: undefined })).toBe('最終更新: 12秒前');
    });
    it('nowMs:0 は有限数値なので使われ、captured が未来扱いで空文字になる', () => {
      vi.setSystemTime(BASE_NOW);
      expect(formatCardFreshnessNote(BASE_NOW - 12000, { nowMs: 0 })).toBe('');
    });
    it('setSystemTime を進めると経過も進む', () => {
      expect(formatCardFreshnessNote(BASE_NOW - 12000)).toBe('最終更新: 12秒前');
      vi.setSystemTime(BASE_NOW + 48000);
      expect(formatCardFreshnessNote(BASE_NOW - 12000)).toBe('最終更新: 1分前');
    });
  });
});