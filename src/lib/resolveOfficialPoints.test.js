import { describe, it, expect } from 'vitest';
import { resolveOfficialPoints } from './resolveOfficialPoints.js';

describe('resolveOfficialPoints', () => {
  it('DOM 値(watch ページ programStats)を最優先する', () => {
    expect(
      resolveOfficialPoints({ domValue: 12000, ndgrValue: 9800 })
    ).toBe(12000);
  });

  it('DOM 値が無ければ NDGR 値にフォールバックする', () => {
    expect(
      resolveOfficialPoints({ domValue: null, ndgrValue: 9800 })
    ).toBe(9800);
  });

  it('DOM 値が 0 は「まだ入っていない」扱いで NDGR に落ちる(本家は本当の 0 を数字で出さず「-」)', () => {
    expect(resolveOfficialPoints({ domValue: 0, ndgrValue: 9800 })).toBe(9800);
    expect(resolveOfficialPoints({ domValue: 0, ndgrValue: 0 })).toBe(0);
    // NDGR も無ければ 0 と言わず未取得
    expect(resolveOfficialPoints({ domValue: 0, ndgrValue: null })).toBeNull();
  });

  it('status-entry の旧実装(NDGR 先頭 fallback)とは逆=DOM を先に見る(逆転の根治)', () => {
    // 旧 status-entry: numOrNull(snap.officialAdPointsNdgr) ?? numOrNull(s.adPoints)
    //   → NDGR(9800) が先に採られていた。新実装は DOM(12000) を採る=popup と一致。
    expect(
      resolveOfficialPoints({ domValue: 12000, ndgrValue: 9800 })
    ).toBe(12000);
  });

  it('DOM が非数値(undefined / NaN / 文字列)なら NDGR に落ちる', () => {
    expect(resolveOfficialPoints({ domValue: undefined, ndgrValue: 50 })).toBe(50);
    expect(resolveOfficialPoints({ domValue: NaN, ndgrValue: 50 })).toBe(50);
    // @ts-expect-error 文字列を渡しても数値として採らない
    expect(resolveOfficialPoints({ domValue: '12000', ndgrValue: 50 })).toBe(50);
  });

  it('負値(破損データ)は捨てて次の候補へ落ちる', () => {
    expect(resolveOfficialPoints({ domValue: -1, ndgrValue: 50 })).toBe(50);
    expect(resolveOfficialPoints({ domValue: -1, ndgrValue: -5 })).toBeNull();
  });

  it('どちらも無ければ null(未取得)', () => {
    expect(resolveOfficialPoints({})).toBeNull();
    expect(resolveOfficialPoints({ domValue: null, ndgrValue: null })).toBeNull();
  });

  it('Infinity は有限でないので採らない', () => {
    expect(resolveOfficialPoints({ domValue: Infinity, ndgrValue: 50 })).toBe(50);
  });
});

describe('resolveSnapshotOfficialPoints / watchProgramPointsSnapshotFields', () => {
  it('watch の値は programStats を先に、無ければ視聴スナップショットに相乗りした値を見る', async () => {
    const { resolveSnapshotOfficialPoints, watchProgramPointsSnapshotFields } = await import('./resolveOfficialPoints.js');
    const snap = { officialAdPointsNdgr: 1150, officialGiftPointsNdgr: 7300, ...watchProgramPointsSnapshotFields({ adPoints: 1200, giftPoints: 7400 }) };
    expect(snap).toMatchObject({ officialAdPointsWatch: 1200, officialGiftPointsWatch: 7400 });
    expect(resolveSnapshotOfficialPoints(snap)).toEqual({ adPoints: 1200, giftPoints: 7400 });
    expect(resolveSnapshotOfficialPoints(snap, { adPoints: 1300, giftPoints: 0 })).toEqual({ adPoints: 1300, giftPoints: 7400 });
    expect(resolveSnapshotOfficialPoints({ officialAdPointsNdgr: 5 })).toEqual({ adPoints: 5, giftPoints: null });
    expect(resolveSnapshotOfficialPoints(null)).toEqual({ adPoints: null, giftPoints: null });
    // 古いスナップショットの名前(officialAdPoints)も NDGR 側の控えとして読む(帯の digest と同じ)
    expect(resolveSnapshotOfficialPoints({ officialAdPoints: 40 }).adPoints).toBe(40);
    expect(watchProgramPointsSnapshotFields(null)).toEqual({});
    expect(watchProgramPointsSnapshotFields({ adPoints: null, giftPoints: -1 })).toEqual({});
  });
});
