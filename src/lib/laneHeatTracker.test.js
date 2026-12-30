import { describe, expect, it } from 'vitest';
import { LANE_HEAT_WINDOW_MS, LANE_HEAT_FUTURE_SLACK_MS, countedThroughOfRows, laneHeatFromRows, resetLaneHeatMemoForTest } from './laneHeatTracker.js';
import { tierForCommentDelta } from './commentDeltaTier.js';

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

  it('フォロー・来場のお知らせやギフトだけの人には札を付けず、書いたコメントだけを数える(2026-12-28 TikTok のライブ)', () => {
    const m = laneHeatFromRows([
      { ...row('tt:1', 1_000), text: 'フォローしました', ytKind: 'follow' },
      { ...row('tt:2', 1_000), text: 'バラ ×3', ytKind: 'superchat' },
      { ...row('tt:3', 1_000), text: 'バラ', ytKind: 'text', ytGiftName: 'バラ', ytPlatform: 'tiktok' },
      { ...row('tt:4', 1_000), text: 'フォローしました', ytKind: 'follow' },
      { ...row('tt:4', 2_000), text: 'こんばんは', ytKind: 'text' },
      { ...row('5', 1_000), commentType: 'followNotice' },
    ], NOW);
    expect([...m].map(([uid, v]) => [uid, v.heat])).toEqual([['tt:4', 1]]);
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

  it('★番号はあるのに vpos だけ無い行は、番号が窓より前の行に挟まれていれば数えない(30分以上書いていない人に +6件)', () => {
    const rows = [
      { userId: 'a', commentNo: '10', vpos: 100_000, capturedAt: NOW },
      { userId: 'old', commentNo: '11', capturedAt: NOW },
      { userId: 'b', commentNo: '12', vpos: 120_000, capturedAt: NOW },
      { userId: 'c', commentNo: '90', vpos: 500_000, capturedAt: NOW },
      { userId: 'fresh', commentNo: '91', capturedAt: NOW }
    ];
    expect([...laneHeatFromRows(rows, NOW).keys()]).toEqual(['c', 'fresh']);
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

  it('★視聴ページから先に届いた行: 書いた時刻(vpos)で比べ、vpos が無ければ数えない(2026-12-23: 過去ログが「いま」になり約200人に札)', () => {
    const push = (/** @type {string} */ userId, /** @type {any} */ x = {}) => ({ userId, capturedAt: NOW, instantPush: true, ...x });
    const m = laneHeatFromRows([push('live', { vpos: 360_000 }), push('hoursAgo', { vpos: 1_000 }), push('unknown')], NOW);
    expect([...m.keys()]).toEqual(['live']);
  });

  it('★手元の一番新しい行が41分前でも、番組の基準が分かれば41分前の人に札を付けない', () => {
    const rows = [{ userId: 'old', vpos: 360_000, capturedAt: NOW }];
    const base = NOW - 3_600_000 - 41 * 60_000;
    expect(laneHeatFromRows(rows, NOW).size).toBe(1);
    expect(laneHeatFromRows(rows, NOW, { vposBaseMs: base }).size).toBe(0);
    // 基準が遅い方へずれていても、受け取った行の時計より前には戻さない
    expect(laneHeatFromRows([...rows, { userId: 'older', vpos: 300_000, capturedAt: NOW }], NOW, { vposBaseMs: NOW - 600_000 }).size).toBe(1);
  });

  it('不正な入力でも落ちない', () => {
    expect(laneHeatFromRows(null, NOW).size).toBe(0);
    expect(laneHeatFromRows(undefined, NaN).size).toBe(0);
  });

  describe('行ごとの時刻の控え(増えた分だけ読む)でも結果は毎回全部読むのと同じ', () => {
    /** 控えを持たない元の数え方 @param {any[]} list @param {number} now */
    const refHeat = (list, now) => {
      const vposOf = (/** @type {any} */ r) => { const v = r == null || r.vpos == null || r.vpos === '' ? NaN : Number(r.vpos); return Number.isFinite(v) ? v : -Infinity; };
      const postedAtOf = (/** @type {any} */ r, /** @type {number} */ at) => { const p = Number(r?.ytPostedAt); return p > 0 && (!(at > 0) || p < at) ? p : at; };
      let maxVpos = -Infinity; let maxVposAt = 0;
      for (const r of list) { const v = vposOf(r); if (v > maxVpos) { maxVpos = v; maxVposAt = Number(r?.capturedAt) || 0; } }
      const vposNowMs = maxVpos > -Infinity ? maxVpos * 10 + (maxVposAt > 0 ? Math.max(0, now - maxVposAt) : 0) : 0;
      /** @type {Map<string, any>} */ const acc = new Map();
      for (const r of list) {
        const v = vposOf(r); const at = Number(r?.capturedAt);
        const recent = v > -Infinity ? v * 10 >= vposNowMs - LANE_HEAT_WINDOW_MS : (() => { const p = postedAtOf(r, at); return p >= now - LANE_HEAT_WINDOW_MS && p <= now + LANE_HEAT_FUTURE_SLACK_MS; })();
        if (!recent) continue;
        const uid = r && r.userId != null ? String(r.userId).trim() : '';
        if (!uid) continue;
        const seenAt = at > 0 ? at : 0; const cur = acc.get(uid);
        if (cur) { cur.heat += 1; if (seenAt > cur.lastAt) cur.lastAt = seenAt; } else acc.set(uid, { heat: 1, lastAt: seenAt });
      }
      const out = new Map();
      for (const [uid, v] of acc) out.set(uid, { heat: v.heat, tier: tierForCommentDelta(v.heat), lastAt: v.lastAt });
      return out;
    };
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const randRow = (/** @type {number} */ t) => {
      const kind = rnd();
      if (kind < 0.03) return null;
      const r = /** @type {any} */ ({ userId: rnd() < 0.05 ? '' : `u${Math.floor(rnd() * 12)}`, capturedAt: rnd() < 0.05 ? undefined : t });
      if (kind < 0.55) r.vpos = rnd() < 0.1 ? (rnd() < 0.5 ? '' : null) : Math.floor(rnd() * 70_000);
      else if (kind < 0.75) r.ytPostedAt = t - Math.floor(rnd() * 120_000);
      return r;
    };

    it('行が増えていく・別の並びと交互に来る・同じ配列の中身が入れ替わる、どれでも同じ', () => {
      resetLaneHeatMemoForTest();
      for (let trial = 0; trial < 40; trial += 1) {
        /** @type {any[]} */ const big = [];
        /** @type {any[]} */ const small = [];
        let now = NOW;
        for (let step = 0; step < 12; step += 1) {
          now += Math.floor(rnd() * 20_000);
          const add = 1 + Math.floor(rnd() * 30);
          for (let a = 0; a < add; a += 1) big.push(randRow(now - Math.floor(rnd() * 90_000)));
          small.push(randRow(now));
          // 増えた配列は別の配列(コピー)で来ることも、同じ配列が伸びて来ることもある
          const view = rnd() < 0.5 ? big : big.slice();
          if (rnd() < 0.2 && view.length > 3) view[Math.floor(rnd() * view.length)] = randRow(now);
          expect(laneHeatFromRows(view, now)).toEqual(refHeat(view, now));
          expect(laneHeatFromRows(small, now)).toEqual(refHeat(small, now));
        }
      }
    });

    it('前回より短い配列・先頭の行が違う配列も読み直して正しく数える', () => {
      resetLaneHeatMemoForTest();
      const a = [{ userId: 'a', vpos: 100, capturedAt: NOW }, { userId: 'b', vpos: 6_000, capturedAt: NOW }];
      expect(laneHeatFromRows(a, NOW)).toEqual(refHeat(a, NOW));
      const shorter = a.slice(0, 1);
      expect(laneHeatFromRows(shorter, NOW)).toEqual(refHeat(shorter, NOW));
      const other = [{ userId: 'c', vpos: 6_000, capturedAt: NOW }, a[1]];
      expect(laneHeatFromRows(other, NOW)).toEqual(refHeat(other, NOW));
    });
  });
});

describe('countedThroughOfRows(どこまで数えたか)', () => {
  it('並びが前後しても一番新しい番号と時刻を返し、行が増えたら進む', () => {
    const rows = [{ ...row('a', 3000), commentNo: '12' }, { ...row('b', 1000), commentNo: '11' }, row('c', 2000)];
    expect(countedThroughOfRows(rows)).toEqual({ no: 12, at: NOW - 1000, vposBaseMs: 0 });
    expect(countedThroughOfRows([...rows, { ...row('d', 0), commentNo: '13' }])).toEqual({ no: 13, at: NOW, vposBaseMs: 0 });
    expect(countedThroughOfRows([row('c', 2000)])).toEqual({ no: 0, at: NOW - 2000, vposBaseMs: 0 });
    expect(countedThroughOfRows(null)).toEqual({ no: 0, at: 0, vposBaseMs: 0 });
    expect(countedThroughOfRows([{ ...row('a', 5000), vpos: 100 }]).vposBaseMs).toBe(NOW - 6000);
  });
});
