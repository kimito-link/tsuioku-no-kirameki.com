import { describe, expect, it } from 'vitest';
import { restoreLaneMirrorBuckets } from './laneMirror.js';
import {
  composeVenueLaneBuckets,
  decideVenueMirrorAdoption,
  isLaneMirrorUsableForVenue,
  shouldAdoptLaneMirrorForVenue,
  venueRowsFromLaneMirror,
  venueSeatIndexByUid
} from './venueLaneMirrorSupply.js';

const NOW = 1_700_000_000_000;

function makeSnap(over = {}) {
  return {
    liveId: 'lv350912687',
    capturedAt: NOW - 3000,
    link: [
      { displaySrc: 'https://x/10.jpg', title: 'てん', idLine: '10', nameLine: 'てん', userId: '10' },
      { displaySrc: 'https://x/20.jpg', title: 'にじゅう', idLine: '20', nameLine: 'にじゅう', userId: '20' }
    ],
    gift: [],
    ad: [{ displaySrc: 'https://x/ad.jpg', title: '珍味団', idLine: '#1', nameLine: '広告', userId: '' }],
    konta: [],
    tanu: [{ displaySrc: 'data:image/svg+xml;base64,xxx', title: '匿名', idLine: 'a:abc', nameLine: '匿名', userId: 'a:abc' }],
    pickedLength: 4,
    totalCandidates: 9,
    ...over
  };
}

describe('isLaneMirrorUsableForVenue', () => {
  it('同一配信+新鮮+非空なら usable', () => {
    expect(isLaneMirrorUsableForVenue(makeSnap(), 'lv350912687', NOW)).toEqual({ usable: true, reason: '' });
  });
  it('無し/別配信/stale/空を理由付きで弾く', () => {
    expect(isLaneMirrorUsableForVenue(null, 'lv1', NOW).reason).toBe('absent');
    expect(isLaneMirrorUsableForVenue(makeSnap(), 'lv999', NOW).reason).toBe('liveIdMismatch');
    expect(isLaneMirrorUsableForVenue(makeSnap({ capturedAt: NOW - 181_000 }), 'lv350912687', NOW).reason).toBe('stale');
    expect(
      isLaneMirrorUsableForVenue(makeSnap({ link: [], gift: [], ad: [], konta: [], tanu: [] }), 'lv350912687', NOW).reason
    ).toBe('empty');
  });
  it('liveId は大文字小文字を吸収する', () => {
    expect(isLaneMirrorUsableForVenue(makeSnap({ liveId: 'LV350912687' }), 'lv350912687', NOW).usable).toBe(true);
  });

  // venue-avatar-stale-mirror-DESIGN.md 根治2(二段窓)。SOFT帯は v0.1.1136 C2 のちらつき防止の
  // ために鏡を使い続け、HARD超だけ fallback へ降格させる。SOFT帯の挙動が変わっていないことを
  // 同時に固定する(C2の退化ガード)。
  describe('stale 二段窓(SOFT=3分 / HARD=15分)', () => {
    it('SOFT超〜HARD以内は stale のまま(C2: 鏡を使い続けてちらつきを防ぐ)', () => {
      for (const ageMs of [181_000, 300_000, 600_000, 899_000]) {
        expect(isLaneMirrorUsableForVenue(makeSnap({ capturedAt: NOW - ageMs }), 'lv350912687', NOW).reason).toBe(
          'stale'
        );
      }
    });

    it('HARD超は staleHard(popup実質不在=fallbackへ降格させる)', () => {
      for (const ageMs of [901_000, 3_600_000, 21_437_000]) {
        expect(isLaneMirrorUsableForVenue(makeSnap({ capturedAt: NOW - ageMs }), 'lv350912687', NOW).reason).toBe(
          'staleHard'
        );
      }
    });

    it('境界: HARD ちょうどは stale 側(降格は「超えたら」)', () => {
      expect(isLaneMirrorUsableForVenue(makeSnap({ capturedAt: NOW - 900_000 }), 'lv350912687', NOW).reason).toBe(
        'stale'
      );
    });

    it('capturedAt 刻印なしは staleHard(いつの鏡か不明=popup不在と同義)', () => {
      expect(isLaneMirrorUsableForVenue(makeSnap({ capturedAt: 0 }), 'lv350912687', NOW).reason).toBe('staleHard');
    });

    it('年齢は単調増加なので境界の往復は起きない(ヒステリシス不要の根拠)', () => {
      const capturedAt = NOW - 899_000;
      expect(isLaneMirrorUsableForVenue(makeSnap({ capturedAt }), 'lv350912687', NOW).reason).toBe('stale');
      // 同じ鏡のまま時間だけ進めると stale→staleHard の一方向にしか遷移しない
      expect(isLaneMirrorUsableForVenue(makeSnap({ capturedAt }), 'lv350912687', NOW + 2_000).reason).toBe('staleHard');
      expect(isLaneMirrorUsableForVenue(makeSnap({ capturedAt }), 'lv350912687', NOW + 60_000).reason).toBe('staleHard');
    });
  });
});

describe('venueRowsFromLaneMirror', () => {
  it('uid のあるセルを行にし、preCount 系を候補から join する(L7=VIP光らせの契約)', () => {
    const byUid = new Map([
      ['10', { commentCount: 7, giftCount: 2, _laneSortAt: NOW - 60_000 }],
      ['20', { commentCount: 1, giftCount: 0, _laneSortAt: NOW - 30_000 }]
    ]);
    const rows = venueRowsFromLaneMirror(makeSnap(), byUid);
    const r10 = rows.find((r) => r.userId === '10');
    expect(r10).toMatchObject({ preCount: 7, preHasGift: true, preGiftCount: 2, name: 'てん' });
    expect(r10.capturedAt).toBe(NOW - 60_000);
    // uid 無しの広告セルは行にならない(席に座らない=lane 直描画)。
    expect(rows.some((r) => r.name === '珍味団')).toBe(false);
    // 匿名(a:)セルも uid があるので行になる。
    expect(rows.some((r) => r.userId === 'a:abc')).toBe(true);
  });

  it('候補に居ない人は preCount=1 既定・capturedAt は鏡の刻印へフォールバック', () => {
    const rows = venueRowsFromLaneMirror(makeSnap(), new Map());
    const r20 = rows.find((r) => r.userId === '20');
    expect(r20).toMatchObject({ preCount: 1, preHasGift: false, preGiftCount: 0 });
    expect(r20.capturedAt).toBe(NOW - 3000);
  });

  it('data URL の displaySrc は avatar に引き継がない(会場側のゆっくり顔/identicon 生成に任せる)', () => {
    const rows = venueRowsFromLaneMirror(makeSnap(), new Map());
    expect(rows.find((r) => r.userId === 'a:abc').avatar).toBe('');
    expect(rows.find((r) => r.userId === '10').avatar).toBe('https://x/10.jpg');
  });

  it('同一 uid の重複(複数段在籍)は先勝ちで1行に畳む', () => {
    const snap = makeSnap({
      gift: [{ displaySrc: 'https://x/10.jpg', title: 'てん', idLine: '10', nameLine: 'てん', userId: '10' }]
    });
    const rows = venueRowsFromLaneMirror(snap, new Map());
    expect(rows.filter((r) => r.userId === '10')).toHaveLength(1);
  });
});

describe('composeVenueLaneBuckets', () => {
  const mirrorBuckets = restoreLaneMirrorBuckets(makeSnap());
  const seatIndexByUid = new Map([
    ['10', 0],
    ['20', 3],
    ['a:abc', 5],
    ['999', 7]
  ]);

  it('P層=鏡の順序そのまま・席indexを引き当て・uid無しセルは _venueSeatIndex=-1(素通し)', () => {
    const out = composeVenueLaneBuckets({ mirrorBuckets, seatIndexByUid });
    expect(out.buckets.link.map((i) => i.entry.userId)).toEqual(['10', '20']);
    expect(out.buckets.link[0]._venueSeatIndex).toBe(0);
    expect(out.buckets.link[1]._venueSeatIndex).toBe(3);
    expect(out.buckets.ad).toHaveLength(1);
    expect(out.buckets.ad[0]._venueSeatIndex).toBe(-1);
    expect(out.buckets.ad[0].title).toBe('珍味団');
    // paintStoryUserLaneDomFilled が読む形(displaySrc/title/meta/entry)を保つ。
    expect(out.buckets.link[0]).toMatchObject({ displaySrc: 'https://x/10.jpg', meta: { idLine: '10' } });
  });

  it('2026-07-14(会場独自受け皿の撤去): buckets は5段のみを返す(独自受け皿フィールドは存在しない)', () => {
    const out = composeVenueLaneBuckets({ mirrorBuckets, seatIndexByUid });
    expect(Object.keys(out)).toEqual(['buckets']);
  });

  it('stats を落とさない(個別列挙の穴の回帰ガード・v0.1.1562)', () => {
    const stats = { commentCount: 4, giftPt: 300, adPt: null };
    const mb = {
      link: [{ displaySrc: 'https://x/10.jpg', title: 't', meta: { idLine: '10', nameLine: 'n' }, entry: { userId: '10' }, stats }],
      gift: [], ad: [], konta: [], tanu: []
    };
    const out = composeVenueLaneBuckets({ mirrorBuckets: mb, seatIndexByUid });
    expect(out.buckets.link[0].stats).toEqual(stats);
  });

  it('他サービスの本人IDを席の entry に残す', () => {
    const mb = {
      link: [{
        displaySrc: 'https://x/yt.jpg', title: 'ゆ',
        meta: { idLine: 'yt', nameLine: 'ゆ' },
        entry: { userId: '8345678901', ytChannelId: 'tw:58355428' }
      }],
      gift: [], ad: [], konta: [], tanu: []
    };
    const out = composeVenueLaneBuckets({
      mirrorBuckets: mb,
      seatIndexByUid: new Map([['8345678901', 0]])
    });
    expect(out.buckets.link[0].entry).toEqual({ userId: '8345678901', ytChannelId: 'tw:58355428' });
    expect(out.buckets.link[0].entry.userId).toBe('8345678901');
  });

  it('stats の無いセルには stats キーが生えない(今日と同じ形)', () => {
    const out = composeVenueLaneBuckets({ mirrorBuckets, seatIndexByUid });
    expect(out.buckets.link[0].stats).toBeUndefined();
  });

  it('pulse を落とさない(個別列挙の穴の回帰ガード・v0.1.1565)', () => {
    const pulse = { giftDelta: 500, giftTier: 'large' };
    const mb = {
      link: [{ displaySrc: 'https://x/10.jpg', title: 't', meta: { idLine: '10', nameLine: 'n' }, entry: { userId: '10' }, pulse }],
      gift: [], ad: [], konta: [], tanu: []
    };
    const out = composeVenueLaneBuckets({ mirrorBuckets: mb, seatIndexByUid });
    expect(out.buckets.link[0].pulse).toEqual(pulse);
  });

  it('段は鏡の中身をそのまま反映する(①がtanuに匿名を持てば会場のtanuにも同じ人が出る=完全一致)', () => {
    const out = composeVenueLaneBuckets({ mirrorBuckets, seatIndexByUid });
    expect(out.buckets.link.map((i) => i.entry.userId)).toEqual(['10', '20']);
    expect(out.buckets.tanu.map((i) => i.entry.userId)).toEqual(['a:abc']);
  });
});

describe('venueSeatIndexByUid', () => {
  it('visibleSeats から uid→seatIndex を作る(uid無し席/重複uidは先勝ち)', () => {
    const map = venueSeatIndexByUid([
      { seatIndex: 2, participant: { userId: '10' } },
      { seatIndex: 4, participant: { userId: '10' } },
      { seatIndex: 6, participant: { key: 'n:名前だけ' } },
      { seatIndex: 8, participant: { userId: 'a:abc' } }
    ]);
    expect(map.get('10')).toBe(2);
    expect(map.get('a:abc')).toBe(8);
    expect(map.size).toBe(2);
  });
});

describe('shouldAdoptLaneMirrorForVenue(他配信の鏡で良い鏡を上書きしない)', () => {
  it('同じ配信の鏡は採用する(大文字小文字・空白は無視)', () => {
    expect(shouldAdoptLaneMirrorForVenue(makeSnap(), 'lv350912687')).toBe(true);
    expect(shouldAdoptLaneMirrorForVenue(makeSnap({ liveId: 'LV350912687 ' }), 'lv350912687')).toBe(true);
  });
  it('★別配信の鏡は採用しない(旧グローバルキーは他配信の①も書く=2配信同時記録で出たり消えたりの真因)', () => {
    expect(shouldAdoptLaneMirrorForVenue(makeSnap({ liveId: 'lv999' }), 'lv350912687')).toBe(false);
  });
  it('liveId の無い鏡・空/不正な入力は採用しない', () => {
    expect(shouldAdoptLaneMirrorForVenue(makeSnap({ liveId: '' }), 'lv350912687')).toBe(false);
    expect(shouldAdoptLaneMirrorForVenue(null, 'lv350912687')).toBe(false);
  });
  it('現配信が未確定なら採用しない(判定できない鏡で上書きしない)', () => {
    expect(shouldAdoptLaneMirrorForVenue(makeSnap(), '')).toBe(false);
  });
});

describe('decideVenueMirrorAdoption(縮小ガード・減らさない)', () => {
  const small = () => makeSnap({ link: [makeSnap().link[0]], ad: [], tanu: [] });
  it('★同一配信で小さい鏡は採らない(直近の良い鏡を保持)', () => {
    const d = decideVenueMirrorAdoption(makeSnap(), small(), 'lv350912687', NOW);
    expect(d).toMatchObject({ adopt: false, shrunk: true, from: 4, to: 1 });
  });
  it('★link 以外の段(ギフト/広告/匿名)だけが縮んでも採らない(全段を数える)', () => {
    const noTanu = makeSnap({ tanu: [], ad: [] });
    expect(decideVenueMirrorAdoption(makeSnap(), noTanu, 'lv350912687', NOW)).toMatchObject({ adopt: false, shrunk: true, from: 4, to: 2 });
  });
  it('同数・増える鏡は採る', () => {
    expect(decideVenueMirrorAdoption(small(), makeSnap(), 'lv350912687', NOW).adopt).toBe(true);
    expect(decideVenueMirrorAdoption(makeSnap(), makeSnap(), 'lv350912687', NOW).adopt).toBe(true);
  });
  it('保持中の鏡が15分超に古ければ縮小でも採る(古い大きい鏡を居座らせない)', () => {
    const old = makeSnap({ capturedAt: NOW - 901_000 });
    expect(decideVenueMirrorAdoption(old, small(), 'lv350912687', NOW)).toMatchObject({ adopt: true, shrunk: true });
  });
  it('最初の鏡(保持なし)は採る/別配信の鏡は縮小判定の前に弾く', () => {
    expect(decideVenueMirrorAdoption(null, small(), 'lv350912687', NOW).adopt).toBe(true);
    expect(decideVenueMirrorAdoption(makeSnap(), makeSnap({ liveId: 'lv999' }), 'lv350912687', NOW)).toMatchObject({ adopt: false, shrunk: false });
  });
  it('配信が替わった(保持は別配信)なら小さくても採る', () => {
    const prev = makeSnap({ liveId: 'lv111' });
    expect(decideVenueMirrorAdoption(prev, small(), 'lv350912687', NOW)).toMatchObject({ adopt: true, shrunk: false });
  });
});
