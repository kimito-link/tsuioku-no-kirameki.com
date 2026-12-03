import { describe, it, expect } from 'vitest';
import { shouldRetryRankingAcquisitionOnVisible } from './rankingVisibleRetryDecision.js';

const base = () => ({
  laneEnabled: true,
  recording: true,
  hasLiveId: true,
  locationAllowed: true,
  visible: true,
  haveRanking: false,
  nowMs: 100000,
  lastRetryAtMs: 0,
  minIntervalMs: 10000,
  lastAutoOpenStatus: '',
});

describe('shouldRetryRankingAcquisitionOnVisible', () => {
  describe('基準ケース（全条件を満たす）', () => {
    it('全条件を満たすとき true', () => {
      expect(shouldRetryRankingAcquisitionOnVisible(base())).toBe(true);
    });

    it('lastAutoOpenStatus 未指定でも true', () => {
      const s = base();
      delete s.lastAutoOpenStatus;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(true);
    });

    it('nowMs / lastRetryAtMs / minIntervalMs 未指定でも true（冷却を見ない）', () => {
      const s = base();
      delete s.nowMs;
      delete s.lastRetryAtMs;
      delete s.minIntervalMs;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(true);
    });

    it('余分なプロパティがあっても true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          extra: 'テスト用ダミー 🎉',
          another: 12345,
        }),
      ).toBe(true);
    });
  });

  describe('必須条件を1つずつ外すと false', () => {
    it('laneEnabled が false のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), laneEnabled: false })).toBe(false);
    });

    it('laneEnabled が未指定のとき false', () => {
      const s = base();
      delete s.laneEnabled;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(false);
    });

    it('recording が false のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), recording: false })).toBe(false);
    });

    it('recording が未指定のとき false', () => {
      const s = base();
      delete s.recording;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(false);
    });

    it('hasLiveId が false のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), hasLiveId: false })).toBe(false);
    });

    it('hasLiveId が未指定のとき false', () => {
      const s = base();
      delete s.hasLiveId;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(false);
    });

    it('locationAllowed が false のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), locationAllowed: false })).toBe(false);
    });

    it('locationAllowed が未指定のとき false', () => {
      const s = base();
      delete s.locationAllowed;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(false);
    });

    it('visible が false のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), visible: false })).toBe(false);
    });

    it('visible が未指定のとき false', () => {
      const s = base();
      delete s.visible;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(false);
    });

    it('haveRanking が true のとき false（既に取得済み）', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), haveRanking: true })).toBe(false);
    });

    it('haveRanking が truthy な文字列のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), haveRanking: 'あり' })).toBe(false);
    });

    it('必須条件が falsy な値（0 / 空文字 / null）のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), laneEnabled: 0 })).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), recording: '' })).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), hasLiveId: null })).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), locationAllowed: 0 })).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), visible: '' })).toBe(false);
    });

    it('haveRanking が falsy な値（false / 0 / 空文字 / null / undefined）のとき true', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), haveRanking: false })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), haveRanking: 0 })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), haveRanking: '' })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), haveRanking: null })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), haveRanking: undefined })).toBe(true);
    });
  });

  describe('s 自体が異常な入力のとき false', () => {
    it('s が null のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible(null)).toBe(false);
    });

    it('s が undefined のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible(undefined)).toBe(false);
    });

    it('s が引数なしのとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible()).toBe(false);
    });

    it('s が数値のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible(0)).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible(1)).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible(123456789)).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible(Number.MAX_SAFE_INTEGER)).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible(NaN)).toBe(false);
    });

    it('s が文字列のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible('')).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible('true')).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible('テスト文字列')).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible('全角テスト１２３')).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible('🎉🔥✨')).toBe(false);
    });

    it('s が boolean のとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible(true)).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible(false)).toBe(false);
    });

    it('s が空オブジェクトのとき false', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({})).toBe(false);
    });

    it('s が配列のとき false（必須プロパティがない）', () => {
      expect(shouldRetryRankingAcquisitionOnVisible([])).toBe(false);
      expect(shouldRetryRankingAcquisitionOnVisible(['dummy'])).toBe(false);
    });
  });

  describe('冷却（minIntervalMs）', () => {
    it('nowMs - lastRetryAtMs が minIntervalMs ちょうどのとき true（冷却を満たす）', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 20000,
          lastRetryAtMs: 10000,
          minIntervalMs: 10000,
        }),
      ).toBe(true);
    });

    it('nowMs - lastRetryAtMs が minIntervalMs より1少ないとき false', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 19999,
          lastRetryAtMs: 10000,
          minIntervalMs: 10000,
        }),
      ).toBe(false);
    });

    it('nowMs - lastRetryAtMs が minIntervalMs より1多いとき true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 20001,
          lastRetryAtMs: 10000,
          minIntervalMs: 10000,
        }),
      ).toBe(true);
    });

    it('差分が 0 のとき（minIntervalMs > 0）false', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10000,
          lastRetryAtMs: 10000,
          minIntervalMs: 10000,
        }),
      ).toBe(false);
    });

    it('minIntervalMs が 0 のとき差分 0 でも true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10000,
          lastRetryAtMs: 10000,
          minIntervalMs: 0,
        }),
      ).toBe(true);
    });

    it('nowMs が lastRetryAtMs より小さいとき（差分が負）false', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 5000,
          lastRetryAtMs: 10000,
          minIntervalMs: 10000,
        }),
      ).toBe(false);
    });

    it('nowMs が NaN のとき冷却を見ず true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: NaN,
          lastRetryAtMs: 100000,
          minIntervalMs: 10000,
        }),
      ).toBe(true);
    });

    it('nowMs が未指定のとき冷却を見ず true', () => {
      const s = { ...base(), lastRetryAtMs: 100000, minIntervalMs: 10000 };
      delete s.nowMs;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(true);
    });

    it('nowMs が数値化できない文字列のとき冷却を見ず true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 'abc',
          lastRetryAtMs: 100000,
          minIntervalMs: 10000,
        }),
      ).toBe(true);
    });

    it('minIntervalMs が NaN のとき冷却を見ず true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10001,
          lastRetryAtMs: 10000,
          minIntervalMs: NaN,
        }),
      ).toBe(true);
    });

    it('minIntervalMs が未指定のとき冷却を見ず true', () => {
      const s = { ...base(), nowMs: 10001, lastRetryAtMs: 10000 };
      delete s.minIntervalMs;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(true);
    });

    it('minIntervalMs が数値化できない文字列のとき冷却を見ず true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10001,
          lastRetryAtMs: 10000,
          minIntervalMs: 'abc',
        }),
      ).toBe(true);
    });

    it('nowMs と minIntervalMs の両方が NaN のとき true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: NaN,
          lastRetryAtMs: 10000,
          minIntervalMs: NaN,
        }),
      ).toBe(true);
    });

    it('nowMs が Infinity のとき冷却を見ず true（有限でない）', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: Infinity,
          lastRetryAtMs: 10000,
          minIntervalMs: 10000,
        }),
      ).toBe(true);
    });

    it('minIntervalMs が Infinity のとき冷却を見ず true（有限でない）', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10001,
          lastRetryAtMs: 10000,
          minIntervalMs: Infinity,
        }),
      ).toBe(true);
    });

    it('数値文字列の nowMs / minIntervalMs は数値として扱われる', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: '20000',
          lastRetryAtMs: 10000,
          minIntervalMs: '10000',
        }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: '19999',
          lastRetryAtMs: 10000,
          minIntervalMs: '10000',
        }),
      ).toBe(false);
    });

    it('巨大な値でも冷却判定が効く', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: Number.MAX_SAFE_INTEGER,
          lastRetryAtMs: 0,
          minIntervalMs: 10000,
        }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: Number.MAX_SAFE_INTEGER,
          lastRetryAtMs: Number.MAX_SAFE_INTEGER - 1,
          minIntervalMs: Number.MAX_SAFE_INTEGER,
        }),
      ).toBe(false);
    });
  });

  describe('lastRetryAtMs の扱い', () => {
    it('lastRetryAtMs が未指定のとき 0 扱いで判定される', () => {
      const s = { ...base(), nowMs: 10000, minIntervalMs: 10000 };
      delete s.lastRetryAtMs;
      // 差分は 10000 - 0 = 10000 でちょうど満たす
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(true);
    });

    it('lastRetryAtMs が未指定で差分が足りないとき false', () => {
      const s = { ...base(), nowMs: 9999, minIntervalMs: 10000 };
      delete s.lastRetryAtMs;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(false);
    });

    it('lastRetryAtMs が NaN のとき 0 扱いで判定される', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10000,
          lastRetryAtMs: NaN,
          minIntervalMs: 10000,
        }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 9999,
          lastRetryAtMs: NaN,
          minIntervalMs: 10000,
        }),
      ).toBe(false);
    });

    it('lastRetryAtMs が null のとき 0 扱いで判定される', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10000,
          lastRetryAtMs: null,
          minIntervalMs: 10000,
        }),
      ).toBe(true);
    });

    it('lastRetryAtMs が空文字のとき 0 扱いで判定される', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10000,
          lastRetryAtMs: '',
          minIntervalMs: 10000,
        }),
      ).toBe(true);
    });
  });

  describe('lastAutoOpenStatus（rescue-link 状態は再試行しない）', () => {
    it("'opened-but-no-banner' のとき false", () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'opened-but-no-banner' }),
      ).toBe(false);
    });

    it("'opened-no-banner-no-ranking' のとき false", () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-ranking',
        }),
      ).toBe(false);
    });

    it("'opened-no-banner-no-ranking' で始まる別の文字列のとき false", () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-ranking:extra',
        }),
      ).toBe(false);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-rankingXYZ',
        }),
      ).toBe(false);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-ranking ',
        }),
      ).toBe(false);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-ranking🎉',
        }),
      ).toBe(false);
    });

    it('似ているが違う文字列のとき true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'opened-but-no-bannerX' }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'opened-but-no-banne' }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-rankin',
        }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-rankings',
        }),
      ).toBe(false);
      expect(
        shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'opened-but-no-banners' }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: ' opened-but-no-banner',
        }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-but-no-banner ',
        }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'OPENED-BUT-NO-BANNER',
        }),
      ).toBe(true);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'xopened-but-no-banner',
        }),
      ).toBe(true);
    });

    it('未指定 / 空文字 / null のとき true', () => {
      const s = base();
      delete s.lastAutoOpenStatus;
      expect(shouldRetryRankingAcquisitionOnVisible(s)).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: '' })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: null })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: undefined })).toBe(true);
    });

    it('通常のステータス文字列のとき true', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'opened' })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'idle' })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'failed' })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'テスト用ステータス' })).toBe(true);
    });

    it('全角文字・絵文字だけのステータスのとき true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 'ｏｐｅｎｅｄ－ｂｕｔ－ｎｏ－ｂａｎｎｅｒ' }),
      ).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: '🎉🔥✨' })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: '　' })).toBe(true);
    });

    it('数値ステータスは文字列化されても一致せず true', () => {
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 0 })).toBe(true);
      expect(shouldRetryRankingAcquisitionOnVisible({ ...base(), lastAutoOpenStatus: 12345 })).toBe(true);
    });

    it('巨大な長さのステータス文字列でも prefix 一致すれば false、しなければ true', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-ranking' + 'x'.repeat(10000),
        }),
      ).toBe(false);
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'a'.repeat(10000),
        }),
      ).toBe(true);
    });
  });

  describe('条件の優先（複合ケース）', () => {
    it('冷却中かつ rescue-link 状態のとき false', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          nowMs: 10001,
          lastRetryAtMs: 10000,
          minIntervalMs: 10000,
          lastAutoOpenStatus: 'opened-but-no-banner',
        }),
      ).toBe(false);
    });

    it('冷却を満たしても rescue-link 状態なら false', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          lastAutoOpenStatus: 'opened-no-banner-no-ranking',
        }),
      ).toBe(false);
    });

    it('必須条件が欠けていれば rescue-link でなくても false', () => {
      expect(
        shouldRetryRankingAcquisitionOnVisible({
          ...base(),
          visible: false,
          lastAutoOpenStatus: 'opened',
        }),
      ).toBe(false);
    });
  });
});