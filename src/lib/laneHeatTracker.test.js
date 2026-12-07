import { describe, expect, it } from 'vitest';
import { LANE_HEAT_WINDOW_MS, LANE_HEAT_FUTURE_SLACK_MS, laneHeatFromRows } from './laneHeatTracker.js';

const NOW = 1_800_000_000_000;
/** @param {string} userId @param {number} agoMs */
const row = (userId, agoMs) => ({ userId, capturedAt: NOW - agoMs, text: 'x' });

describe('laneHeatFromRows(熱い人 = 行の時刻が直近60秒の行を人ごとに数える)', () => {
  it('直近60秒の行だけを人ごとに数える', () => {
    const m = laneHeatFromRows([row('a', 1_000), row('a', 30_000), row('b', 59_000), row('c', 61_000)], NOW);
    expect(m.get('a')).toMatchObject({ heat: 2, tier: 'medium' });
    expect(m.get('b')).toMatchObject({ heat: 1, tier: 'small' });
    expect(m.has('c')).toBe(false);
  });

  it('★過去ログの読み足し(古い時刻の行がまとめて届く)では誰も光らない(2026-12-07: 全員に +53件)', () => {
    const rows = [];
    for (let u = 0; u < 120; u += 1) for (let k = 0; k < 50; k += 1) rows.push(row(`a:anon${u}`, 10 * 60_000 + k * 1_000));
    rows.push(row('a:anon7', 2_000));
    const m = laneHeatFromRows(rows, NOW);
    expect(m.size).toBe(1);
    expect(m.get('a:anon7').heat).toBe(1);
  });

  it('★部分的な記録(直近だけ)でも全部の記録でも、札の数は同じ(+121件(全123件)を出さない)', () => {
    const full = [];
    for (let k = 0; k < 121; k += 1) full.push(row('a:x', 5 * 60_000 + k * 100));
    full.push(row('a:x', 3_000), row('a:x', 1_000));
    const recentOnly = full.slice(-2);
    expect(laneHeatFromRows(full, NOW).get('a:x').heat).toBe(2);
    expect(laneHeatFromRows(recentOnly, NOW).get('a:x').heat).toBe(2);
  });

  it('時計のずれの分だけ先の時刻も入れ、それより先・時刻の無い行・userId の無い行は数えない', () => {
    const m = laneHeatFromRows([
      { userId: 'a', capturedAt: NOW + LANE_HEAT_FUTURE_SLACK_MS },
      { userId: 'b', capturedAt: NOW + LANE_HEAT_FUTURE_SLACK_MS + 1 },
      { userId: 'c' },
      { userId: '', capturedAt: NOW },
      null
    ], NOW);
    expect([...m.keys()]).toEqual(['a']);
  });

  it('窓の端: ちょうど60秒前は入り、それより前は入らない', () => {
    expect(laneHeatFromRows([row('a', LANE_HEAT_WINDOW_MS)], NOW).has('a')).toBe(true);
    expect(laneHeatFromRows([row('a', LANE_HEAT_WINDOW_MS + 1)], NOW).has('a')).toBe(false);
  });

  it('段階は件数で決まる(commentDeltaTier と同じ)', () => {
    const rows = Array.from({ length: 10 }, (_, k) => row('a', k * 1_000));
    expect(laneHeatFromRows(rows, NOW).get('a')).toMatchObject({ heat: 10, tier: 'mega', lastAt: NOW });
  });

  it('★ニコ生の行は vpos で比べる: 過去ログを「いま」受け取っても、配信の中で古い位置なら光らない', () => {
    // いまの位置 = 一番新しい vpos(600秒) + 受け取ってからの経過(2秒)
    const rows = [
      { userId: 'old', vpos: 30_000, capturedAt: NOW }, // 300秒の位置・いま読み足した
      { userId: 'old', vpos: 30_100, capturedAt: NOW },
      { userId: 'new', vpos: 59_500, capturedAt: NOW - 3_000 },
      { userId: 'new', vpos: 60_000, capturedAt: NOW - 2_000 }
    ];
    const m = laneHeatFromRows(rows, NOW);
    expect(m.has('old')).toBe(false);
    expect(m.get('new').heat).toBe(2);
    // 61秒より前の位置(いまの位置 602秒 - 60秒 = 542秒より前)は入らない
    expect(laneHeatFromRows([...rows, { userId: 'edge', vpos: 54_100, capturedAt: NOW }], NOW).has('edge')).toBe(false);
    expect(laneHeatFromRows([...rows, { userId: 'edge', vpos: 54_300, capturedAt: NOW }], NOW).has('edge')).toBe(true);
  });

  it('★他サービスの行は書いた時刻(ytPostedAt)で比べる: 開いたときに残っていた分は受け取った時刻がいまでも光らない', () => {
    const m = laneHeatFromRows([
      { userId: 'kept', capturedAt: NOW, ytPostedAt: NOW - 10 * 60_000 },
      { userId: 'live', capturedAt: NOW - 1_000, ytPostedAt: NOW - 1_000 },
      { userId: 'nopost', capturedAt: NOW - 2_000 }
    ], NOW);
    expect([...m.keys()].sort()).toEqual(['live', 'nopost']);
  });

  // ── 2026-12-07: わざと壊す試験(変異)で生き残った時刻の判定を、具体的な値で固定する ──
  it('時計のずれの許容は5秒: 3秒先の行は入り、6秒先の行は入らない', () => {
    const m = laneHeatFromRows([{ userId: 'near', capturedAt: NOW + 3_000 }, { userId: 'far', capturedAt: NOW + 6_000 }], NOW);
    expect([...m.keys()]).toEqual(['near']);
  });

  it('vpos の窓の端: ちょうど60秒前の位置は入り、その1つ前は入らない', () => {
    // いまの位置 = 一番新しい vpos(600秒)+ 受け取ってからの経過(0秒)
    const head = { userId: 'head', vpos: 60_000, capturedAt: NOW };
    expect(laneHeatFromRows([head, { userId: 'edge', vpos: 54_000, capturedAt: NOW }], NOW).has('edge')).toBe(true);
    expect(laneHeatFromRows([head, { userId: 'edge', vpos: 53_999, capturedAt: NOW }], NOW).has('edge')).toBe(false);
  });

  it('書いた時刻(ytPostedAt)が受け取った時刻より後なら、受け取った時刻を使う(先の時刻で古い行を光らせない)', () => {
    const m = laneHeatFromRows([{ userId: 'old', capturedAt: NOW - 10 * 60_000, ytPostedAt: NOW - 1_000 }], NOW);
    expect(m.size).toBe(0);
  });

  it('書いた時刻が直近なら、受け取った時刻がいまでも無くても入る', () => {
    const m = laneHeatFromRows([
      { userId: 'both', capturedAt: NOW, ytPostedAt: NOW - 10_000 },
      { userId: 'postedOnly', ytPostedAt: NOW - 10_000 }
    ], NOW);
    expect([...m.keys()].sort()).toEqual(['both', 'postedOnly']);
  });

  it('vpos の無い行・空文字の行を「位置0」とみなさない(古い行が vpos の時計に乗って光らない)', () => {
    const m = laneHeatFromRows([
      { userId: 'now', capturedAt: NOW - 1_000 },
      { userId: 'old', capturedAt: NOW - 10 * 60_000 },
      { userId: 'oldEmpty', vpos: '', capturedAt: NOW - 10 * 60_000 },
      { userId: 'oldNull', vpos: null, capturedAt: NOW - 10 * 60_000 }
    ], NOW);
    expect([...m.keys()]).toEqual(['now']);
    // 受け取ったのはいまでも書いたのは10分前の行(他サービスの残り分)。vpos が null・空文字でも書いた時刻で比べる
    const kept = laneHeatFromRows([
      { userId: 'keptNull', vpos: null, capturedAt: NOW, ytPostedAt: NOW - 10 * 60_000 },
      { userId: 'keptEmpty', vpos: '', capturedAt: NOW, ytPostedAt: NOW - 10 * 60_000 }
    ], NOW);
    expect(kept.size).toBe(0);
  });

  it('不正な入力でも落ちない', () => {
    expect(laneHeatFromRows(null, NOW).size).toBe(0);
    expect(laneHeatFromRows(undefined, NaN).size).toBe(0);
  });
});
