import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { buildStatCardsMirrorSnapshot, buildStatCardsMirrorSignature, preferNewerStatCardsSnapshot } from './statCardsMirror.js';

/**
 * 数字カード鏡: popup の記録カード3枚+公式チップを最小データで保存し、signature で変化検知できることを固定。
 * 公式チップは内部 digest で確定格納(status は再計算しない)=似せて自作回避。会場には無関係。
 */

describe('buildStatCardsMirrorSnapshot', () => {
  it('記録/同接/来場のテキストと placeholder を保存する', () => {
    const snap = buildStatCardsMirrorSnapshot({
      liveId: 'lv1',
      recordsText: '1,234',
      recordsIsPlaceholder: false,
      recordsOfficialLine: '公式 1,200 件',
      recordsBreakdownLine: '内訳 …',
      recordsIngestLine: '最終取り込み 3秒前',
      concurrent: { estText: '~588', estIsPlaceholder: false, subText: '66人×13 + 滞留41%' },
      visitor: { text: '4,572', isPlaceholder: false },
      snapshotForOfficial: null
    }, { nowMs: 1000 });
    expect(snap.liveId).toBe('lv1');
    expect(snap.capturedAt).toBe(1000);
    expect(snap.recordsText).toBe('1,234');
    expect(snap.recordsIsPlaceholder).toBe(false);
    expect(snap.concurrent.estText).toBe('~588');
    expect(snap.concurrent.subText).toBe('66人×13 + 滞留41%');
    expect(snap.visitor.text).toBe('4,572');
    // snapshotForOfficial=null → digest は liveId 無しで null。
    expect(snap.official).toBeNull();
  });

  it('公式チップは内部 digest で確定格納する(snapshotForOfficial に liveId があれば official 生成)', () => {
    const snap = buildStatCardsMirrorSnapshot({
      liveId: 'lv2',
      recordsText: '10',
      concurrent: {}, visitor: {},
      snapshotForOfficial: {
        liveId: 'lv2',
        officialCommentCount: 9972,
        officialViewerCount: 4675,
        streamAgeMin: 274,
        officialAdPointsNdgr: 37100,
        officialGiftPointsNdgr: 1600
      }
    }, { nowMs: 1 });
    expect(snap.official).not.toBeNull();
    expect(snap.official.comments.text).toContain('9');
    expect(snap.official.adPts.isPlaceholder).toBe(false);
    expect(snap.platform).toBeUndefined();
  });

  it('ニコ生以外の視聴スナップショットは platform と platformFacts を写す', () => {
    const snap = buildStatCardsMirrorSnapshot({
      liveId: 'lv9',
      recordsText: '4',
      concurrent: { estText: '12', subText: '直接値' },
      visitor: { text: '—', isPlaceholder: true },
      snapshotForOfficial: {
        liveId: 'lv9',
        platform: 'kick',
        platformFacts: { viewers: 12, support: { ready: true, amounts: { KICKS: 3 } } },
        streamAgeMin: 5
      }
    }, { nowMs: 2 });
    expect(snap.platform).toBe('kick');
    expect(snap.platformFacts.viewers).toBe(12);
    expect(snap.platformFacts.support.amounts.KICKS).toBe(3);
  });

  it('壊れ入力でも例外を投げず既定値を返す', () => {
    const snap = buildStatCardsMirrorSnapshot({}, { nowMs: 0 });
    expect(snap.liveId).toBe('');
    expect(snap.recordsText).toBe('');
    expect(snap.concurrent.estText).toBe('');
    expect(snap.official).toBeNull();
  });
});

describe('buildStatCardsMirrorSignature', () => {
  it('同じ内容なら同じ signature・変われば変わる(変化時のみ paint 用)', () => {
    const base = {
      liveId: 'lv1', capturedAt: 100, recordsText: '10',
      concurrent: { estText: '~5' }, visitor: { text: '20' }, official: null
    };
    const a = buildStatCardsMirrorSignature(base);
    const b = buildStatCardsMirrorSignature({ ...base });
    expect(a).toBe(b);
    const c = buildStatCardsMirrorSignature({ ...base, recordsText: '11' });
    expect(c).not.toBe(a);
  });

  it('null は空 signature', () => {
    expect(buildStatCardsMirrorSignature(null)).toBe('');
  });
});

describe('preferNewerStatCardsSnapshot(あとから届いた古い来場者数では上書きしない)', () => {
  const newer = {
    capturedAt: 2000,
    liveId: 'lv888888888',
    visitor: { text: '9,821', isPlaceholder: false }
  };
  const older = {
    capturedAt: 1000,
    liveId: 'lv888888888',
    visitor: { text: '9,820', isPlaceholder: false }
  };

  it('同じ配信で、今出している方が新しければ古い到着では来場者数を戻さない', () => {
    const kept = preferNewerStatCardsSnapshot(newer, older, 'lv888888888');
    expect(kept).toBe(newer);
    expect(kept.visitor.text).toBe('9,821');
  });

  it('別の配信の数字カードでは、今の配信の数字を置き換えない', () => {
    const other = { ...older, liveId: 'lv777777777', visitor: { text: '1', isPlaceholder: false } };
    expect(preferNewerStatCardsSnapshot(newer, other, 'lv888888888')).toBe(newer);
  });

  it('会場が別の配信へ移ったら、前の配信の数字を持ち続けず、新しい配信の数字に替わる', () => {
    const next = { ...older, liveId: 'lv777777777' };
    expect(preferNewerStatCardsSnapshot(newer, next, 'lv777777777')).toBe(next);
  });

  it('今の数字が無ければ届いた方を使い、同じか新しい時刻なら届いた方を使う', () => {
    expect(preferNewerStatCardsSnapshot(null, older, 'lv888888888')).toBe(older);
    expect(preferNewerStatCardsSnapshot(older, newer, 'lv888888888')).toBe(newer);
    const sameTime = { ...older, capturedAt: 2000, visitor: { text: '9,821', isPlaceholder: false } };
    expect(preferNewerStatCardsSnapshot(newer, sameTime, 'lv888888888')).toBe(sameTime);
  });

  it('壊れた到着では今の数字を残す', () => {
    expect(preferNewerStatCardsSnapshot(newer, null, 'lv888888888')).toBe(newer);
    expect(preferNewerStatCardsSnapshot(null, null, 'lv888888888')).toBeNull();
  });

  it('会場は開いた時の読み込みと、届いた時の両方でこの正本を使う', () => {
    const src = readFileSync(new URL('../extension/venueBar.js', import.meta.url), 'utf8');
    expect(src).toContain('statCardsMirrorSnap = preferNewerStatCardsSnapshot(statCardsMirrorSnap, snap,');
    expect(src).toContain('statCardsMirrorSnap = preferNewerStatCardsSnapshot(statCardsMirrorSnap, statSnap,');
  });
});
