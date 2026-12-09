import { describe, it, expect } from 'vitest';
import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';
import { countRecentCommentsByUser } from './recentCommentsByUser.js';
import { buildOwnPostedUserIdSet, countSelfPostedRows } from './ownPostedUserIdSet.js';
import { buildCommentTimelineMirrorSnapshot, TIMELINE_MIRROR_CAP } from './commentTimelineMirror.js';
import { enrichUserLaneAggregatesWithProfileAndDisplay } from './userLaneCandidatesFromStorage.js';

// 2026-12-06 遅い PC(横の欄の残り): 描き直しのたびに4万行を数え直していた所を「うしろに足された行だけ」にした。
//   どの道でも、毎回全部数えたときと同じ答えになることを固定する。

/** 決まった種から作る乱数(試験を毎回同じにする) */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeRow(i, r, opts = {}) {
  return {
    id: `c${i}`,
    capturedAt: opts.unsorted ? 1_000_000 + Math.floor(r() * 1_000_000) : 1_000_000 + i * 50,
    userId: r() < 0.05 ? '' : `u${Math.floor(r() * 300)}`,
    nickname: r() < 0.3 ? '' : `n${Math.floor(r() * 50)}`,
    text: r() < 0.1 ? '' : `t${i}`,
    ...(r() < 0.02 ? { selfPosted: true } : {})
  };
}

/** 足す・同じ・途中を作り直す・別の配列、を混ぜた呼び出しの列 */
function* scenario(seed, base = 5200) {
  const r = rng(seed);
  let rows = Array.from({ length: base }, (_, i) => makeRow(i, r));
  const other = Array.from({ length: base + 100 }, (_, i) => makeRow(i + 50_000, r));
  for (let step = 0; step < 40; step += 1) {
    const p = r();
    if (p < 0.5) {
      const add = 1 + Math.floor(r() * 30);
      const start = rows.length;
      rows = rows.concat(Array.from({ length: add }, (_, k) => makeRow(start + k, r)));
    } else if (p < 0.58) {
      rows = rows.slice();
    } else if (p < 0.65) {
      rows = rows.map((e) => ({ ...e }));
    } else if (p < 0.8) {
      const k = Math.floor(r() * rows.length);
      rows = rows.slice();
      rows[k] = { ...rows[k], selfPosted: true, nickname: 'patched' };
    } else if (p < 0.9) {
      rows = rows.slice(0, rows.length - 5);
    } else {
      yield other;
      continue;
    }
    yield rows;
  }
}

describe('createAppendOnlyRowsFold', () => {
  it('足す・同じ・作り直し・縮む・別の配列のどれでも、毎回全部畳んだのと同じ', () => {
    const step = (st, row) => {
      st.n += 1;
      if (row.selfPosted) st.self.push(row.id);
    };
    const f = createAppendOnlyRowsFold({ init: () => ({ n: 0, self: [] }), step, minRows: 100, slots: 2 });
    for (let seed = 1; seed <= 20; seed += 1) {
      for (const list of scenario(seed)) {
        const ref = { n: 0, self: [] };
        for (const row of list) step(ref, row);
        expect(f.fold(list)).toEqual(ref);
      }
    }
    expect(f.diag.appends).toBeGreaterThan(0);
    expect(f.diag.hits).toBeGreaterThan(0);
    expect(f.diag.rebuilds).toBeGreaterThan(0);
  });

  it('sameRow: 行の物が作り直されても、読む欄が同じなら控えを使い、欄が違えば畳み直す', () => {
    const step = (st, row) => { if (row.selfPosted) st.n += 1; };
    const f = createAppendOnlyRowsFold({ init: () => ({ n: 0 }), step, sameRow: (a, b) => Boolean(a.selfPosted) === Boolean(b.selfPosted), minRows: 2 });
    const rows = Array.from({ length: 50 }, (_, i) => ({ id: i, selfPosted: i % 7 === 0 }));
    expect(f.fold(rows).n).toBe(8);
    const copies = rows.map((r) => ({ ...r }));
    copies.push({ id: 99, selfPosted: true });
    expect(f.fold(copies).n).toBe(9);
    expect(f.diag.appends).toBe(1);
    const changed = copies.map((r) => ({ ...r }));
    changed[3] = { ...changed[3], selfPosted: true };
    expect(f.fold(changed).n).toBe(10);
    expect(f.diag.rebuilds).toBe(2);
  });

  it('小さい配列は控えを使わない', () => {
    const f = createAppendOnlyRowsFold({ init: () => ({ n: 0 }), step: (s) => { s.n += 1; }, minRows: 10 });
    expect(f.fold([1, 2, 3]).n).toBe(3);
    expect(f.diag.bypassed).toBe(1);
  });
});

describe('selfPosted の数と人(ownPostedUserIdSet)', () => {
  it('毎回全部数えたのと同じ・返す集合は呼ぶ側が足しても控えが変わらない', () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      for (const list of scenario(seed)) {
        const refN = list.filter((e) => e?.selfPosted).length;
        const refSet = new Set(list.filter((e) => e?.selfPosted).map((e) => String(e.userId ?? '').trim()).filter(Boolean));
        expect(countSelfPostedRows(list)).toBe(refN);
        const got = buildOwnPostedUserIdSet(list, new Set(), (e) => e.id);
        expect([...got]).toEqual([...refSet]);
        got.add('viewer-added');
        expect(buildOwnPostedUserIdSet(list, null, null).has('viewer-added')).toBe(false);
      }
    }
  });
});

describe('countRecentCommentsByUser', () => {
  const ref = (list, windowMs, unk) => {
    const latestAt = list.reduce((max, e) => {
      const at = Number(e?.capturedAt || 0);
      return at > max ? at : max;
    }, 0);
    const th = latestAt > 0 ? latestAt - windowMs : Infinity;
    const m = new Map();
    for (const e of list) {
      const at = Number(e?.capturedAt || 0);
      if (at <= 0 || at < th) continue;
      const uid = e?.userId ? String(e.userId).trim() : '';
      const k = uid || unk;
      m.set(k, (m.get(k) || 0) + 1);
    }
    return { latestAt, recentMap: m };
  };
  it('並んでいる記録・並んでいない記録・時刻なし・NaN 混じりで、全部数えたのと同じ(人の並びも)', () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      for (const list of scenario(seed)) {
        const got = countRecentCommentsByUser(list, 60_000, '__u__');
        const want = ref(list, 60_000, '__u__');
        expect(got.latestAt).toBe(want.latestAt);
        expect([...got.recentMap]).toEqual([...want.recentMap]);
      }
    }
    const r = rng(7);
    const unsorted = Array.from({ length: 5500 }, (_, i) => makeRow(i, r, { unsorted: true }));
    unsorted[10] = { ...unsorted[10], capturedAt: 'x' };
    unsorted[20] = { ...unsorted[20], capturedAt: 0 };
    const g = countRecentCommentsByUser(unsorted, 300_000, '__u__');
    const w = ref(unsorted, 300_000, '__u__');
    expect([...g.recentMap]).toEqual([...w.recentMap]);
    const sortedWithZeros = [{ capturedAt: 0, userId: 'z' }, ...Array.from({ length: 5500 }, (_, i) => ({ capturedAt: 10 + i, userId: `u${i % 9}` }))];
    expect([...countRecentCommentsByUser(sortedWithZeros, 100_000, '__u__').recentMap]).toEqual([...ref(sortedWithZeros, 100_000, '__u__').recentMap]);
  });
});

describe('buildCommentTimelineMirrorSnapshot(並んでいるときは控えを作らない)', () => {
  const one = (it, gift, resolveName, resolveAvatar) => {
    const snap = buildCommentTimelineMirrorSnapshot({ liveId: 'lv1', comments: gift ? [] : [it], giftEvents: gift ? [it] : [], capturedAt: 5, resolveName, resolveAvatar });
    return snap ? snap.rows[0] : null;
  };
  const check = (comments, gifts, cap) => {
    const resolveName = (c) => String(c.nickname || '');
    const resolveAvatar = () => '';
    const got = buildCommentTimelineMirrorSnapshot({ liveId: 'lv1', comments, giftEvents: gifts, capturedAt: 5, resolveName, resolveAvatar, cap });
    const all = [...comments.map((c) => one(c, false, resolveName, resolveAvatar)), ...gifts.map((g) => one(g, true, resolveName, resolveAvatar))].filter(Boolean);
    all.sort((x, y) => (x.at || 0) - (y.at || 0));
    expect(got?.totalSeen).toBe(all.length);
    expect(got?.rows).toEqual(all.slice(-(cap || TIMELINE_MIRROR_CAP)));
  };
  it('時刻順のコメント+あとのギフト / 前のギフト(並んでいない) / 本文の無い行 / cap が行より多い', () => {
    const r = rng(3);
    const comments = Array.from({ length: 4000 }, (_, i) => makeRow(i, r));
    check(comments, [{ capturedAt: 9_000_000, userId: 'g', nickname: 'gg', itemName: 'star', point: 10 }], undefined);
    check(comments, [{ capturedAt: 5, userId: 'g', nickname: 'gg', itemName: 'star', point: 10 }], undefined);
    check(comments.slice(0, 30), [], 100);
    check(comments, [{ capturedAt: 9_000_000, text: '', nickname: '' }, null], 7);
  });
});

describe('enrichUserLaneAggregatesWithProfileAndDisplay(束の控え)', () => {
  it('足した記録・作り直した記録で、控えなし(小さい配列で毎回束ねる)と同じ名前', () => {
    for (let seed = 1; seed <= 5; seed += 1) {
      for (const list of scenario(seed)) {
        const aggs = Array.from({ length: 40 }, (_, k) => ({ userId: `u${k}`, nickname: '', avatarUrl: '', liveId: 'lv1' }));
        const got = enrichUserLaneAggregatesWithProfileAndDisplay(aggs, list, {});
        // 参照: 名前の後ろに空白を足した写し(名前は trim して読むので答えは同じ・比べる欄が違うので控えが使えず毎回束ね直す)
        const fresh = list.map((e) => ({ ...e, nickname: `${e.nickname} ` }));
        const want = enrichUserLaneAggregatesWithProfileAndDisplay(aggs, fresh, {});
        expect(got.map((a) => a.nickname)).toEqual(want.map((a) => a.nickname));
      }
    }
  });
});

describe('countCommentsInWindowMs(並んでいれば二分探索)', async () => {
  const { countCommentsInWindowMs } = await import('./commentVelocityWindow.js');
  const ref = (entries, now, w) => {
    const cutoff = now - w;
    let n = 0;
    for (const e of entries) {
      const t = e && typeof e === 'object' && typeof e.capturedAt === 'number' ? e.capturedAt : 0;
      if (t >= cutoff && t <= now) n += 1;
    }
    return n;
  };
  it('並んでいる・並んでいない・時刻が文字列・窓の端ちょうど・NaN の窓で全部数えたのと同じ', () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      for (const list of scenario(seed)) {
        const last = list.at(-1)?.capturedAt || 0;
        for (const [now, w] of [[last, 60_000], [last - 1000, 5000], [last + 10, 1], [last, Number.NaN], [list[0]?.capturedAt ?? 0, 0.5]]) {
          expect(countCommentsInWindowMs(list, now, w)).toBe(ref(list, now, w));
        }
      }
    }
    const r = rng(9);
    const unsorted = Array.from({ length: 6000 }, (_, i) => makeRow(i, r, { unsorted: true }));
    expect(countCommentsInWindowMs(unsorted, 1_500_000, 200_000)).toBe(ref(unsorted, 1_500_000, 200_000));
    const strAt = Array.from({ length: 6000 }, (_, i) => ({ capturedAt: i % 100 === 0 ? String(i) : i }));
    expect(countCommentsInWindowMs(strAt, 5000, 3000)).toBe(ref(strAt, 5000, 3000));
  });
});

describe('名前の選び直しの控え(束ごと)', () => {
  it('同じ束に行が足され続けても、時刻が戻る行が来ても、控えなしと同じ名前', () => {
    const r = rng(11);
    let rows = Array.from({ length: 5200 }, (_, i) => ({ id: i, capturedAt: 1000 + i, userId: `u${i % 20}`, nickname: r() < 0.5 ? `name${Math.floor(r() * 9)}` : '' }));
    const aggs = Array.from({ length: 20 }, (_, k) => ({ userId: `u${k}`, nickname: '', avatarUrl: '', liveId: 'lv1' }));
    for (let step = 0; step < 15; step += 1) {
      const add = Array.from({ length: 10 }, (_, k) => ({ id: rows.length + k, capturedAt: step === 7 && k === 3 ? 5 : 1000 + rows.length + k, userId: `u${(rows.length + k) % 20}`, nickname: `late${step}_${k}` }));
      rows = rows.concat(add);
      const got = enrichUserLaneAggregatesWithProfileAndDisplay(aggs, rows, {}).map((a) => a.nickname);
      const want = enrichUserLaneAggregatesWithProfileAndDisplay(aggs, rows.map((e) => ({ ...e, nickname: `${e.nickname}${' '.repeat(step + 1)}` })), {}).map((a) => a.nickname);
      expect(got).toEqual(want);
    }
  });
});
