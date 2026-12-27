import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  applyUserCommentProfileMapToEntries,
  pruneUserCommentProfileMap,
  upsertUserCommentProfileFromEntry
} from './userCommentProfileCache.js';
import { mergeEntriesIntoUserCommentProfileMap } from './userCommentProfileMerge.js';
import { toEpochMs } from './timeAuthority.js';
import { buildOwnPostedUserIdSet } from './ownPostedUserIdSet.js';
import { buildCommentTimelineMirrorSnapshot } from './commentTimelineMirror.js';
import {
  createLiveLaneAggregatesMemo,
  enrichUserLaneAggregatesWithProfileAndDisplay,
  userLaneCandidatesFromStorage
} from './userLaneCandidatesFromStorage.js';

// 2026-12-06(遅い PC の横の欄・第3陣): 作り直す物を減らした所が、前のやり方と【同じ答え】を返すことをランダム試行で固定する。
//   基準は「前のやり方そのもの」(ここに写した)か「1行ずつ・毎回全部数える素直なやり方」。

/** 決まった種から同じ乱数列を作る(失敗したときに同じ入力で再現できるように) */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

const NICKS = ['', ' ', 'りんく', 'りんく ', 'こん太', 'たぬ姉さん', 'user1', '匿名', '（未取得）', 'ゲスト', 'a\u0000b', 'a'];
const avatarFor = (uid) => [
  '',
  `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/${Math.floor(Number(uid) / 10000)}/${uid}.jpg`,
  'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/defaults/blank.jpg',
  'https://example.com/other.png',
  'data:image/png;base64,xx'
];

/** 人が少なめで、同じ人の名前・顔がときどき変わる行の並び */
function randomRows(r, n, { people = 12, t0 = 1_800_000_000_000, shuffleTime = false } = {}) {
  const rows = [];
  /** @type {Map<string, { nickname: string, avatarUrl: string }>} */
  const cur = new Map();
  for (let i = 0; i < n; i += 1) {
    const uid = r() < 0.05 ? '' : String(1000000 + Math.floor(r() * people));
    let p = cur.get(uid);
    if (!p || r() < 0.15) {
      p = { nickname: pick(r, NICKS), avatarUrl: pick(r, avatarFor(uid || '0')) };
      cur.set(uid, p);
    }
    const at = shuffleTime ? t0 + Math.floor(r() * 50) * 1000 : t0 + i * 1000 - (r() < 0.1 ? 1000 : 0);
    rows.push({
      id: `c${i}`,
      commentNo: i + 1,
      liveId: 'lv1',
      userId: uid,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl,
      text: pick(r, ['', '  ', `こんにちは ${i}`, `わこつ\n${i}`, 'x'.repeat(130)]),
      capturedAt: r() < 0.03 ? 0 : at,
      ...(r() < 0.03 ? { selfPosted: true } : {})
    });
  }
  return rows;
}

function randomProfileMap(r, people = 12) {
  /** @type {Record<string, { nickname?: string, avatarUrl?: string, updatedAt: number }>} */
  const map = {};
  for (let i = 0; i < people; i += 1) {
    if (r() < 0.3) continue;
    const uid = String(1000000 + i);
    const nick = pick(r, NICKS).trim();
    const av = pick(r, avatarFor(uid));
    map[uid] = { updatedAt: 1_800_000_000_000 - Math.floor(r() * 1e6), ...(nick ? { nickname: nick } : {}), ...(av ? { avatarUrl: av } : {}) };
  }
  return map;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('applyUserCommentProfileMapToEntries(人ごとに直前の答えを使い回す)', () => {
  it('1行ずつ補ったときと同じ行・同じ数(ランダム 300 回)', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = rng(seed);
      const rows = randomRows(r, 1 + Math.floor(r() * 80));
      const map = randomProfileMap(r);
      const got = applyUserCommentProfileMapToEntries(rows, map);
      let patched = 0;
      const want = rows.map((e) => {
        const one = applyUserCommentProfileMapToEntries([e], map);
        patched += one.patched;
        return one.next[0];
      });
      expect(got.next, `seed ${seed}`).toEqual(want);
      expect(got.patched, `seed ${seed}`).toBe(patched);
      // 補わなかった行は同じ物のまま
      got.next.forEach((x, i) => {
        if (want[i] === rows[i]) expect(x).toBe(rows[i]);
      });
    }
  });
});

/** 前のやり方(「名前\0顔」の文字列で直前と比べる)をそのまま写したもの */
function referenceMerge(map, arr, opts = {}) {
  const nowRaw = Number(opts.nowMs);
  const nowMs = Number.isFinite(nowRaw) && nowRaw > 0 ? nowRaw : Date.now();
  const before = { ...map };
  const beforeCount = Object.keys(before).length;
  const lastSeenOfNew = new Map();
  const lastLearned = new Map();
  for (const e of arr) {
    const row = e;
    const uid = String(row?.userId || '').trim();
    if (!uid) continue;
    const sig = `${String(row?.nickname || '')}\u0000${String(row?.avatarUrl || '')}`;
    let changed = false;
    if (lastLearned.get(uid) !== sig) {
      lastLearned.set(uid, sig);
      changed = upsertUserCommentProfileFromEntry(map, e);
    }
    if (before[uid]) continue;
    if (!changed && !lastSeenOfNew.has(uid)) continue;
    const at = toEpochMs(row?.capturedAt);
    const seen = at >= 1_000_000_000_000 ? Math.min(nowMs, at) : nowMs;
    const cur = lastSeenOfNew.get(uid);
    if (cur === undefined || seen > cur) lastSeenOfNew.set(uid, seen);
  }
  for (const [uid, seen] of lastSeenOfNew) {
    const hit = map[uid];
    if (hit) hit.updatedAt = seen;
  }
  const ap = applyUserCommentProfileMapToEntries(arr, map);
  const pruned = pruneUserCommentProfileMap(map, opts.max, { nowMs });
  const afterKeys = Object.keys(pruned);
  let cacheTouched = afterKeys.length !== beforeCount;
  if (!cacheTouched) {
    for (const k of afterKeys) {
      if (pruned[k] !== before[k]) {
        cacheTouched = true;
        break;
      }
    }
  }
  return { map: pruned, arr: ap.patched > 0 ? ap.next : arr, commentsPatched: ap.patched > 0, cacheTouched };
}

describe('mergeEntriesIntoUserCommentProfileMap(名前と顔を別々に比べる)', () => {
  it('前のやり方と同じ控え・同じ行・同じ知らせ(ランダム 300 回・名前に \\0 を含む行は除く)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_800_000_100_000);
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = rng(seed * 7 + 3);
      const rows = randomRows(r, 1 + Math.floor(r() * 120)).filter((x) => !String(x.nickname).includes('\u0000'));
      const base = randomProfileMap(r);
      const max = r() < 0.3 ? 4 : undefined;
      const a = mergeEntriesIntoUserCommentProfileMap(structuredClone(base), rows, { nowMs: 1_800_000_050_000, max });
      const b = referenceMerge(structuredClone(base), rows, { nowMs: 1_800_000_050_000, max });
      expect(a.map, `seed ${seed}`).toEqual(b.map);
      expect(a.arr, `seed ${seed}`).toEqual(b.arr);
      expect(a.commentsPatched, `seed ${seed}`).toBe(b.commentsPatched);
      expect(a.cacheTouched, `seed ${seed}`).toBe(b.cacheTouched);
    }
  });
});

/** 前のやり方(全行の userId を文字列に直してから見る) */
function referenceOwnPosted(entries, matchedIds, stableIdOf) {
  const set = new Set();
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return set;
  const hasMatch = matchedIds instanceof Set && matchedIds.size > 0;
  const idOf = typeof stableIdOf === 'function' ? stableIdOf : null;
  for (const entry of list) {
    const uid = String(entry?.userId ?? '').trim();
    if (!uid) continue;
    if (set.has(uid)) continue;
    if (entry?.selfPosted) {
      set.add(uid);
      continue;
    }
    if (hasMatch && idOf && matchedIds.has(idOf(entry))) set.add(uid);
  }
  return set;
}

describe('buildOwnPostedUserIdSet(照合済みが無いときは selfPosted の行だけ見る)', () => {
  it('前のやり方と同じ集合・同じ順(ランダム 300 回)', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = rng(seed * 13 + 1);
      const rows = randomRows(r, Math.floor(r() * 60)).map((x) => (r() < 0.05 ? { ...x, userId: ` ${x.userId} ` } : x));
      const idOf = (e) => String(e?.id ?? '');
      const matched = r() < 0.5 ? new Set() : new Set(rows.filter(() => r() < 0.1).map(idOf));
      const fn = r() < 0.1 ? null : idOf;
      expect([...buildOwnPostedUserIdSet(rows, matched, fn)], `seed ${seed}`).toEqual([...referenceOwnPosted(rows, matched, fn)]);
    }
  });
});

describe('buildCommentTimelineMirrorSnapshot(包みと切り詰めた本文を作らない・並んでいれば並べ替えない)', () => {
  it('1行ずつ直して時刻順に並べた素直なやり方と同じ(ランダム 200 回・時刻が前後する並びも)', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const r = rng(seed * 31 + 5);
      const comments = randomRows(r, Math.floor(r() * 150), { shuffleTime: r() < 0.5 }).map((x) =>
        r() < 0.05 ? { ...x, text: null } : r() < 0.05 ? { ...x, text: 0 } : r() < 0.05 ? { ...x, text: '　\n' } : x
      );
      const gifts = r() < 0.5 ? [] : randomRows(r, Math.floor(r() * 10), { shuffleTime: true }).map((g) => ({ ...g, text: '', itemName: 'star', point: 100 }));
      const resolveName = (c) => String(c.nickname || '');
      const resolveAvatar = (c) => String(c.avatarUrl || '');
      const cap = r() < 0.3 ? 5 : undefined;
      const got = buildCommentTimelineMirrorSnapshot({ liveId: 'LV1', comments, giftEvents: gifts, capturedAt: 9, resolveName, resolveAvatar, cap });
      const one = (it, gift) => {
        const snap = buildCommentTimelineMirrorSnapshot({ liveId: 'LV1', comments: gift ? [] : [it], giftEvents: gift ? [it] : [], capturedAt: 9, resolveName, resolveAvatar });
        return snap ? snap.rows[0] : null;
      };
      const all = [...comments.map((c) => one(c, false)), ...gifts.map((g) => one(g, true))].filter(Boolean);
      all.sort((x, y) => (x.at || 0) - (y.at || 0));
      if (!all.length) {
        expect(got, `seed ${seed}`).toBeNull();
        continue;
      }
      expect(got?.totalSeen, `seed ${seed}`).toBe(all.length);
      expect(got?.rows, `seed ${seed}`).toEqual(all.slice(-(cap || 60)));
    }
  });
});

describe('enrichUserLaneAggregatesWithProfileAndDisplay(並んでいる行は写さない)', () => {
  it('行を時刻順に並べ替えてから渡したときと同じ答え(ランダム 200 回)', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const r = rng(seed * 17 + 11);
      const rows = randomRows(r, 1 + Math.floor(r() * 100), { shuffleTime: r() < 0.5 });
      const aggs = userLaneCandidatesFromStorage(rows, 'lv1');
      const map = randomProfileMap(r);
      // 時刻の昇順(同時刻は元の順)に並べ直した行では、並び替えの近道を通る
      const sorted = rows.slice().sort((a, b) => (Number(a.capturedAt) || 0) - (Number(b.capturedAt) || 0));
      expect(enrichUserLaneAggregatesWithProfileAndDisplay(aggs, rows, map), `seed ${seed}`).toEqual(
        enrichUserLaneAggregatesWithProfileAndDisplay(aggs, sorted, map)
      );
    }
  });
});

describe('createLiveLaneAggregatesMemo(控えを2つ持つ)', () => {
  it('全部の記録と直近だけの記録を交互に渡しても、毎回全部数えたときと同じ答え(ランダム 60 回)', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const r = rng(seed * 101 + 7);
      const all = randomRows(r, 1500, { people: 40 });
      const memo = createLiveLaneAggregatesMemo(50);
      let n = 400;
      for (let step = 0; step < 25; step += 1) {
        const k = r();
        n = Math.min(all.length, n + Math.floor(r() * 30));
        /** @type {any[]} */
        let rows;
        if (k < 0.4) rows = all.slice(0, n); // 全部(うしろに伸びる)
        else if (k < 0.7) rows = all.slice(Math.max(0, n - 60 - Math.floor(r() * 30)), n); // 直近だけ
        else if (k < 0.8) rows = all.slice(0, n).map((x) => ({ ...x })); // 作り直された同じ行
        else if (k < 0.9) rows = all.slice(0, 30); // 少ない(控えを使わない)
        else rows = all.slice(0, n).filter((_, i) => i !== 5); // 途中が抜けた
        const opts = { broadcasterUid: r() < 0.1 ? '1000003' : '', broadcasterIconUrl: '', requireText: true };
        expect(memo.get(rows, 'lv1', opts), `seed ${seed} step ${step}`).toEqual(userLaneCandidatesFromStorage(rows, 'lv1', opts));
      }
      expect(memo.diag.hits + memo.diag.folded + memo.diag.misses + memo.diag.bypassed).toBe(25);
    }
  });

  it('全部→直近→全部(足しただけ)の繰り返しで、全部の記録を数え直さない', () => {
    const r = rng(5);
    const all = randomRows(r, 3000, { people: 40 });
    const memo = createLiveLaneAggregatesMemo(50);
    for (let n = 1000; n < 3000; n += 100) {
      memo.get(all.slice(0, n), 'lv1', { requireText: true });
      memo.get(all.slice(n - 80, n), 'lv1', { requireText: true });
    }
    // 1回目の全部と直近だけの回は数え直す。2回目以降の全部は足しただけ
    expect(memo.diag.folded).toBe(19);
  });

  it('短い記録を続けて渡しても、全部の記録の控えは残る(2026-12-27・10万件の配信で毎回数え直していた)', () => {
    const all = randomRows(rng(6), 3000, { people: 40 });
    const memo = createLiveLaneAggregatesMemo(400);
    memo.get(all.slice(0, 2000), 'lv1', { requireText: true });
    for (let i = 0; i < 5; i += 1) memo.get(all.slice(1900 - i * 40, 2000), 'lv1', { requireText: true });
    memo.get(all.slice(0, 2100), 'lv1', { requireText: true });
    expect([memo.diag.misses, memo.diag.folded, memo.diag.bypassed]).toEqual([1, 1, 5]);
  });
});
