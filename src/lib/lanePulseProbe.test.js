import { describe, expect, it } from 'vitest';
import {
  LANE_PULSE_STALE_SLACK_MS, countStalePulses, createLanePulseProbe, recordLanePulseObserve, snapshotLanePulseProbe
} from './lanePulseProbe.js';
import { buildLaneDetailCells } from './laneDetailCells.js';

const WINDOW = 60_000;
const NOW = 1_800_000_000_000;

describe('countStalePulses', () => {
  it('直近に発言した人の札は数えない', () => {
    const heat = new Map([['a', { heat: 3 }]]);
    const r = countStalePulses(heat, new Map([['a', NOW - 10_000]]), NOW, WINDOW);
    expect(r).toEqual({ badged: 1, stale: 0, maxDelta: 0, oldestSec: 0 });
  });

  it('最新の発言が窓より古い人に札が付いていたら数える(過去のコメントの読み足し)', () => {
    const heat = new Map([['a', { heat: 5 }], ['b', { heat: 121 }], ['c', { heat: 2 }]]);
    const last = new Map([['a', NOW - 3_600_000], ['b', NOW - 600_000], ['c', NOW - 1_000]]);
    const r = countStalePulses(heat, last, NOW, WINDOW);
    expect(r).toEqual({ badged: 3, stale: 2, maxDelta: 121, oldestSec: 3600 });
  });

  it('窓の端(窓+余裕の内側)は数えない・時刻が無い人は検査しない', () => {
    const heat = new Map([['edge', { heat: 1 }], ['unknown', { heat: 1 }], ['zero', { heat: 0 }]]);
    const last = new Map([['edge', NOW - WINDOW - LANE_PULSE_STALE_SLACK_MS + 1], ['unknown', 0]]);
    const r = countStalePulses(heat, last, NOW, WINDOW);
    expect(r.badged).toBe(2);
    expect(r.stale).toBe(0);
  });

  it('札が無ければ全部0', () => {
    expect(countStalePulses(null, new Map(), NOW, WINDOW)).toEqual({ badged: 0, stale: 0, maxDelta: 0, oldestSec: 0 });
  });
});

describe('lanePulseProbe の控えと状態ページのカード', () => {
  const cellOf = (probe, now) => buildLaneDetailCells({
    livesData: [{ recording: true }],
    laneDiag: { liveId: 'lv1', pulse: probe ? snapshotLanePulseProbe(probe, now) : null }
  }).find((c) => c.id === 'lane-pulse-stale');

  it('laneDiag に無ければ popup 固有診断の控えを読む', () => {
    const probe = createLanePulseProbe();
    recordLanePulseObserve(probe, { badged: 3, stale: 3, maxDelta: 9, oldestSec: 600 }, { nowMs: NOW, people: 9, provisional: false });
    const c = buildLaneDetailCells({
      livesData: [{ recording: true }],
      popupDiag: { popup: { lanePulseProbe: snapshotLanePulseProbe(probe, NOW) } }
    }).find((x) => x.id === 'lane-pulse-stale');
    expect(c?.level).toBe('bad');
  });

  it('観測が無ければ未測定(緑にしない)', () => {
    expect(cellOf(null, NOW)?.level).toBe('na');
    expect(cellOf(createLanePulseProbe(), NOW)?.level).toBe('na');
  });

  it('付け間違いが0なら緑', () => {
    const probe = createLanePulseProbe();
    recordLanePulseObserve(probe, { badged: 2, stale: 0, maxDelta: 0, oldestSec: 0 }, { nowMs: NOW, people: 50, provisional: false });
    const c = cellOf(probe, NOW);
    expect(c?.level).toBe('ok');
    expect(c?.text).toContain('0人');
  });

  it('いま付け間違いがあれば赤で、正本のファイルと供給を出す', () => {
    const probe = createLanePulseProbe();
    recordLanePulseObserve(probe, { badged: 40, stale: 40, maxDelta: 5, oldestSec: 3600 }, { nowMs: NOW, people: 52, provisional: false });
    const c = cellOf(probe, NOW + 2_000);
    expect(c?.level).toBe('bad');
    expect(c?.text).toContain('40人');
    expect(c?.text).toContain('laneHeatTracker');
    expect(c?.text).toContain('確定');
  });

  it('過去に起きて今は0なら注意(最大の回を残す)', () => {
    const probe = createLanePulseProbe();
    recordLanePulseObserve(probe, { badged: 40, stale: 40, maxDelta: 5, oldestSec: 3600 }, { nowMs: NOW, people: 52, provisional: true });
    recordLanePulseObserve(probe, { badged: 0, stale: 0, maxDelta: 0, oldestSec: 0 }, { nowMs: NOW + 70_000, people: 52, provisional: false });
    const snap = snapshotLanePulseProbe(probe, NOW + 70_000);
    expect(snap.staleNow).toBe(0);
    expect(snap.staleMax).toBe(40);
    expect(snap.staleObserves).toBe(1);
    expect(snap.worst?.provisional).toBe(true);
    expect(cellOf(probe, NOW + 70_000)?.level).toBe('warn');
  });
});
