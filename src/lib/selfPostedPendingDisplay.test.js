import { describe, it, expect } from 'vitest';
import {
  SELF_POST_UNCONFIRMED_LATE_MS,
  filterValidSelfPostedRecents,
  matchSelfPostedRecents,
  prepareSelfPostedMatchRecents
} from './selfPostedMatcher.js';
import { applySelfPostedRecentsOps } from './selfPostedRecentsOwner.js';
import { selectPendingSelfPostedItems } from './popupEntryPendingSelfPost.js';
import {
  COMMENT_POST_DEADLINE_MS,
  shouldMarkOptimisticPostUnconfirmed,
  shouldRevertOptimisticPost
} from './commentPostDeadline.js';
import { KEY_SELF_POSTED_RECENTS } from './storageKeys.js';

/**
 * #1419 の残り: 時間切れ(応答不明)で届かなかった送信の仮の行「自分のコメント（送信中）」が
 * 24 時間出続けた。照合の窓(SELF_POST_UNCONFIRMED_LATE_MS)が過ぎたら、もう届いた行が
 * 合うことは無いので、仮の行を出さない(明確な失敗で取り消したときと同じ見え方)。
 * 判定は「送った時刻+窓」と今の時刻で見るので、popup を開き直しても同じ答え。
 */
const lv = 'lv888888888';
const t0 = 1_800_000_000_000;
const appendOp = { kind: 'append', liveId: lv, at: t0, textNorm: '8888', dedupeMs: 5000 };
const unconfirmOp = { kind: 'unconfirm', items: [{ liveId: lv, at: t0, textNorm: '8888' }] };

/** 裏方が控えに当てる操作を順に当て、popup が読み直すときと同じ形で読む。 */
function storedAfter(ops, now) {
  let bag = {};
  for (const [op, at] of ops) bag = applySelfPostedRecentsOps(bag, [op], at) || bag;
  return filterValidSelfPostedRecents(bag[KEY_SELF_POSTED_RECENTS], now);
}

/** popup の buildDisplayCommentEntries と同じ順: 照合で使った控えを除き、残りを仮の行にする。 */
function pendingRows(rows, recents, now) {
  const matchRows = rows.map((r, index) => ({ id: r.id, textNorm: r.text, capturedAt: r.capturedAt, index }));
  const { matchedIds, consumedIndexes } = matchSelfPostedRecents(matchRows, prepareSelfPostedMatchRecents(recents, lv));
  return { matchedIds, pending: selectPendingSelfPostedItems(recents, lv, consumedIndexes, now) };
}

const timedOut = [[appendOp, t0], [unconfirmOp, t0 + COMMENT_POST_DEADLINE_MS]];

describe('時間切れで届かなかった送信の仮の行は、窓が過ぎたら「送信中」で出し続けない(#1419 の残り)', () => {
  it('窓の中はまだ「送信中」の仮の行を出す(届くのを待っている)', () => {
    const now = t0 + 10_000;
    expect(pendingRows([], storedAfter(timedOut, now), now).pending).toHaveLength(1);
  });

  it('届かずに窓が過ぎた → 仮の行を出さない(開き直しても同じ)', () => {
    const now = t0 + SELF_POST_UNCONFIRMED_LATE_MS + 1;
    expect(pendingRows([], storedAfter(timedOut, now), now).pending).toEqual([]);
    const reopened = t0 + 60 * 60_000;
    expect(pendingRows([], storedAfter(timedOut, reopened), reopened).pending).toEqual([]);
  });

  it('境界は照合と同じ: 窓ちょうどはまだ出し、1ms 過ぎたら出さない', () => {
    const edge = t0 + SELF_POST_UNCONFIRMED_LATE_MS;
    expect(pendingRows([], storedAfter(timedOut, edge), edge).pending).toHaveLength(1);
    expect(pendingRows([], storedAfter(timedOut, edge + 1), edge + 1).pending).toEqual([]);
  });

  it('窓が過ぎてから他人が同じ文を書いても、自分の印も仮の行も出ない', () => {
    const now = t0 + 5 * 60_000;
    const r = pendingRows([{ id: 'other', text: '8888', capturedAt: now }], storedAfter(timedOut, now), now);
    expect(r.matchedIds.size).toBe(0);
    expect(r.pending).toEqual([]);
  });

  it('時間切れでも数秒で届いていた → 普通の行に自分の印が付き、仮の行は出ない(30分後に開いても)', () => {
    const now = t0 + 30 * 60_000;
    const r = pendingRows([{ id: 'mine', text: '8888', capturedAt: t0 + 3_000 }], storedAfter(timedOut, now), now);
    expect([...r.matchedIds]).toEqual(['mine']);
    expect(r.pending).toEqual([]);
  });

  it('送れた(時間切れでない)送信は今までどおり: 数秒で届いた行に印が付き、届くまでは仮の行を出す', () => {
    const delivered = pendingRows([{ id: 'mine', text: '8888', capturedAt: t0 + 2_000 }], storedAfter([[appendOp, t0]], t0 + 2_000), t0 + 2_000);
    expect([...delivered.matchedIds]).toEqual(['mine']);
    expect(delivered.pending).toEqual([]);
    const later = t0 + SELF_POST_UNCONFIRMED_LATE_MS + 1;
    expect(pendingRows([], storedAfter([[appendOp, t0]], later), later).pending).toHaveLength(1);
  });

  it('明確な失敗は今までどおり: 控えを取り消すので仮の行は出ない(時間切れの印とは同時に成り立たない)', () => {
    const fail = { ok: false, error: '送信に失敗しました。' };
    expect(shouldRevertOptimisticPost(fail)).toBe(true);
    expect(shouldMarkOptimisticPostUnconfirmed(fail)).toBe(false);
    const removeOp = { kind: 'remove', items: [{ liveId: lv, at: t0, textNorm: '8888' }] };
    expect(pendingRows([], storedAfter([[appendOp, t0], [removeOp, t0 + 500]], t0 + 1_000), t0 + 1_000).pending).toEqual([]);
  });

  it('別の配信・空の本文・時刻の無い控えは仮の行にしない。古い順に並べる', () => {
    const recents = [
      { liveId: lv, at: t0 + 2, textNorm: 'b' },
      { liveId: 'lv1', at: t0, textNorm: 'x' },
      { liveId: lv, at: t0 + 1, textNorm: 'a' },
      { liveId: lv, at: 0, textNorm: 'z' },
      { liveId: lv, at: t0, textNorm: '  ' }
    ];
    expect(selectPendingSelfPostedItems(recents, lv, new Set(), t0).map((p) => p.itemIndex)).toEqual([2, 0]);
    expect(selectPendingSelfPostedItems(recents, lv, new Set([2]), t0).map((p) => p.itemIndex)).toEqual([0]);
  });
});
