// 同じ記録を POP・コメビュ・会場の発言パネルに渡し、並ぶコメントが同じになることを見る。
//   別の投稿は連投でも両方残り、同じ投稿の読み直しは1行になる。
import { describe, expect, it } from 'vitest';
import { createCommentEntry, mergeNewComments } from './commentRecord.js';
import { combineCanonicalComeviewRows, createCountedCommentRows, foldStoredCommentRows, isFarBehindSavedRows, pickCommentRowsNotIn, readComeviewCanonicalRows } from './comeviewCanonicalRead.js';
import { mergeTailRowsIntoDisplay } from './mergeTailRowsIntoDisplay.js';
import { normalizeStoredCommentEntries } from './storedCommentEntriesNormalize.js';
import { createAppliedEntriesMemo } from './appliedEntriesMemo.js';
import { extractUserCommentRows, comeviewUserKeyForRow } from './comeviewActions.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';

const LV = 'lv349876543';
const T0 = 1_766_000_000_000;
const row = (/** @type {Record<string, unknown>} */ over) =>
  createCommentEntry({ liveId: LV, commentNo: '', text: '草', userId: '14087594', nickname: 'ぴしゃ', capturedAt: T0, ...over });

/** @param {any[]} rows 画面に並ぶ形(人・文・位置・番号) */
const seen = (rows) => rows.map((r) => `${r.userId}|${r.text}|${r.commentNo || ''}|${r.vpos ?? ''}`);

/** @param {any[]} body @param {any[]} tail */
async function screens(body, tail) {
  const comeview = await readComeviewCanonicalRows(LV, 0, {
    readDbRecentWithCount: async () => ({ rows: [], total: 0 }),
    readDbAll: async () => [],
    readLocalRows: async () => structuredClone(body),
    readTail: async () => structuredClone(tail),
    fold: createAppliedEntriesMemo({ minRows: 0 }).normalize
  });
  return {
    pop: normalizeStoredCommentEntries(mergeTailRowsIntoDisplay(body, tail, { liveId: LV })).next,
    comeview: comeview.rows,
    comeviewTotal: comeview.total,
    venuePanel: combineCanonicalComeviewRows(body, tail)
  };
}

const CASES = [
  { name: '位置の違う同じ文の連投は2件', body: [row({ vpos: 1000 }), row({ vpos: 1300, capturedAt: T0 + 3000 })], tail: [], count: 2 },
  { name: '連投の片方がテールにあっても2件', body: [row({ vpos: 1000 })], tail: [row({ vpos: 1300, capturedAt: T0 + 3000 })], count: 2 },
  { name: '番号の違う同じ文の連投は2件', body: [row({ commentNo: '10', vpos: 1000 })], tail: [row({ commentNo: '11', vpos: 1000 })], count: 2 },
  { name: '別の人の同じ文は2件', body: [row({ vpos: 1000 })], tail: [row({ vpos: 1000, userId: '99999999' })], count: 2 },
  { name: '番号の無いコメントが本体とテールの両方にあっても1件', body: [row({ vpos: 1000 })], tail: [row({ vpos: 1000, capturedAt: T0 + 5000 })], count: 1 },
  { name: '同じ番号の読み直しは1件', body: [row({ commentNo: '10', vpos: 1000 })], tail: [row({ commentNo: '10', vpos: 1000, capturedAt: T0 + 5000 })], count: 1 },
  { name: '位置のある写しと無い写しは1件', body: [row({ vpos: 1000 })], tail: [row({ capturedAt: T0 + 2000 })], count: 1 },
  { name: '10分の区切りの両側に落ちた写しは1件', body: [row({ capturedAt: T0 - (T0 % 600_000) - 1000 })], tail: [row({ capturedAt: T0 - (T0 % 600_000) + 1000 })], count: 1 },
  { name: '本体の中に残った写しも1件', body: [row({ vpos: 1000 }), row({ vpos: 1000, capturedAt: T0 + 2000 })], tail: [], count: 1 },
  { name: '30分あとの同じ文は2件', body: [row({})], tail: [row({ capturedAt: T0 + 30 * 60_000 })], count: 2 }
];

describe('同じ記録なら、POP・コメビュ・会場の発言パネルに同じコメントが並ぶ', () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const s = await screens(c.body, c.tail);
      expect(s.pop).toHaveLength(c.count);
      expect(seen(s.comeview)).toEqual(seen(s.pop));
      expect(seen(s.venuePanel)).toEqual(seen(s.pop));
      expect(s.comeviewTotal).toBe(c.count);
    });
  }

  it('保存を通した行(連投と読み直し)も、保存・POP・コメビュ・会場で同じ数', async () => {
    const first = mergeNewComments(LV, [], [row({ vpos: 1000 }), row({ vpos: 1300 })]).next;
    const saved = mergeNewComments(LV, first, [row({ vpos: 1000, capturedAt: T0 + 9000 })]).next;
    expect(saved).toHaveLength(2);
    const s = await screens(saved, saved);
    expect([s.pop.length, s.comeview.length, s.venuePanel.length]).toEqual([2, 2, 2]);
    const key = comeviewUserKeyForRow({ userId: '14087594' });
    expect(extractUserCommentRows(s.comeview, key, 200).total).toBe(2);
    expect(extractUserCommentRows(s.venuePanel, key, 200).total).toBe(2);
  });

  it('他サービスの行(全行に番号が付く)も、連投は2件・本体とテールの重なりは1件', async () => {
    const rows = ['a', 'b'].map((id, i) =>
      ytRecordToNicoEntry({ id, channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: 'A', text: '草', recordedAt: T0 + i * 1000 }, i, LV, 'UCaaaaaaaaaaaaaaaaaaaaaa', i)
    );
    const s = await screens(rows, [rows[1]]);
    expect([s.pop.length, s.comeview.length, s.venuePanel.length]).toEqual([2, 2, 2]);
  });
});

describe('コメビュの新着の足し方', () => {
  it('まとめたテールをもう一度まとめても減らない', () => {
    const once = foldStoredCommentRows([row({ vpos: 1000 }), row({ capturedAt: T0 + 1000 }), row({ vpos: 1300, capturedAt: T0 + 3000 }), null]);
    expect(once).toHaveLength(2);
    expect(foldStoredCommentRows(once)).toEqual(once);
  });

  it('出ているコメントの写しは足さず、別の位置の連投は足す', () => {
    const shown = foldStoredCommentRows([row({ vpos: 1000 })]);
    const next = row({ vpos: 1300, capturedAt: T0 + 3000 });
    expect(pickCommentRowsNotIn(shown, [row({ vpos: 1000, capturedAt: T0 + 5000 }), next])).toEqual([next]);
    expect(pickCommentRowsNotIn([], [next])).toEqual([next]);
    expect(pickCommentRowsNotIn(shown, [])).toEqual([]);
  });

  it('本体へ移ったコメントの読み直しは数えず、本当の新着だけ数える(読み直したときの件数と同じ)', async () => {
    const body = [row({ vpos: 1000 }), row({ commentNo: '10', text: 'こんにちは', vpos: 1200 }), row({ text: '8888', vpos: 1400 })];
    const counted = createCountedCommentRows((await screens(body, [])).comeview);
    const next = row({ commentNo: '11', text: 'はじめまして', vpos: 5000 });
    const tail = [
      row({ vpos: 1000, capturedAt: T0 + 5000 }),
      row({ commentNo: '10', text: 'こんにちは', vpos: 1200, ndgrUpgrade: true }),
      row({ text: '8888', capturedAt: T0 + 2000 }),
      next,
      next
    ];
    const added = counted.takeNew(tail);
    expect(added).toEqual([next]);
    expect(counted.takeNew(tail)).toEqual([]);
    const s = await screens(body, tail);
    expect(s.comeviewTotal).toBe(body.length + added.length);
    expect(s.pop).toHaveLength(s.comeviewTotal);
  });

  it('過去のコメントがまとめて本体に入ったら早めに読み直し、もう足した新着の分や少しの遅れでは読み直さない', () => {
    const at = (/** @type {number} */ savedNow, /** @type {number} */ addedSinceRead, /** @type {number} */ shown) =>
      isFarBehindSavedRows({ savedNow, savedAtRead: 0, addedSinceRead, shown });
    expect(at(1973, 0, 4)).toBe(true);
    expect(at(500, 480, 480)).toBe(false);
    expect(at(99, 0, 0)).toBe(false);
    expect(isFarBehindSavedRows({ savedNow: 30_500, savedAtRead: 30_000, addedSinceRead: 0, shown: 30_000 })).toBe(false);
    expect(isFarBehindSavedRows({ savedNow: 33_000, savedAtRead: 30_000, addedSinceRead: 0, shown: 30_000 })).toBe(true);
  });
});
