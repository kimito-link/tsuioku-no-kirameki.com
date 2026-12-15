import { describe, it, expect } from 'vitest';
import {
  SELF_POST_MATCH_EARLY_MS,
  SELF_POST_MATCH_LATE_MS,
  SELF_POST_UNCONFIRMED_LATE_MS,
  filterValidSelfPostedRecents,
  matchesAnySelfPostedRecent,
  pickSelfPostedMarks
} from './selfPostedMatcher.js';
import { applySelfPostedRecentsOps, withSelfPostedUnconfirmed } from './selfPostedRecentsOwner.js';
import { COMMENT_POST_DEADLINE_MS } from './commentPostDeadline.js';
import { SUBMIT_TIMING } from './timingConstants.js';
import { KEY_SELF_POSTED_RECENTS } from './storageKeys.js';

/**
 * #1366 の 1: 横の欄からの送信が時間切れ(応答不明)だと控えは取り消さない。
 * 届いていなかったら、その控えが他人の同じ短文に「自分のコメント」の印を付けていた。
 * 時間切れの控えは「届いたか分からない」印を付け、送ってから短い窓の中に拾った行にだけ合わせる。
 */
const lv = 'lv777777777';
const t0 = 1_800_000_000_000;
const norm = (t) => String(t ?? '').trim();
const row = (id, text, capturedAt) => ({ id, text, capturedAt });

/** 裏方が控えに当てる操作を順に当て、content が読むときと同じ形で読み直す。 */
function storedAfter(ops, now) {
  let bag = {};
  for (const [op, at] of ops) bag = applySelfPostedRecentsOps(bag, [op], at) || bag;
  return filterValidSelfPostedRecents(bag[KEY_SELF_POSTED_RECENTS], now);
}

const appendOp = { kind: 'append', liveId: lv, at: t0, textNorm: '8888', dedupeMs: 5000 };
const unconfirmOp = { kind: 'unconfirm', items: [{ liveId: lv, at: t0, textNorm: '8888' }] };

describe('時間切れで届かなかった送信の控えが、他人の同じ短文に印を付けない(#1366 の 1)', () => {
  it('送って時間切れ → 届かず、5分後に他人が同じ「8888」 → 印を付けない', () => {
    const afterTimeout = t0 + COMMENT_POST_DEADLINE_MS;
    const pending = storedAfter([[appendOp, t0], [unconfirmOp, afterTimeout]], t0 + 5 * 60_000);
    expect(pending).toHaveLength(1);
    const r = pickSelfPostedMarks([row('other', '8888', t0 + 5 * 60_000)], pending, lv, norm);
    expect(r.markedIds.size).toBe(0);
    expect(r.usedItems).toEqual([]);
  });

  it('時間切れでも数秒後に実は届いていた → 印を付けて控えを使う(畳み込みが遅れて30分後でも)', () => {
    const pending = storedAfter([[appendOp, t0], [unconfirmOp, t0 + COMMENT_POST_DEADLINE_MS]], t0 + 30 * 60_000);
    const r = pickSelfPostedMarks(
      [row('mine', '8888', t0 + 3_000), row('other', '8888', t0 + 5 * 60_000)],
      pending,
      lv,
      norm
    );
    expect([...r.markedIds]).toEqual(['mine']);
    expect(r.usedItems).toHaveLength(1);
  });

  it('窓の境界: 送ってから窓ちょうどの行には付き、1ms 過ぎた行には付かない', () => {
    const pending = storedAfter([[appendOp, t0], [unconfirmOp, t0 + COMMENT_POST_DEADLINE_MS]], t0);
    expect(
      pickSelfPostedMarks([row('edge', '8888', t0 + SELF_POST_UNCONFIRMED_LATE_MS)], pending, lv, norm).markedIds.size
    ).toBe(1);
    expect(
      pickSelfPostedMarks([row('late', '8888', t0 + SELF_POST_UNCONFIRMED_LATE_MS + 1)], pending, lv, norm).markedIds.size
    ).toBe(0);
  });

  it('送れた(時間切れでない)控えは今までどおり: 5分後に届いた同じ文にも印を付ける', () => {
    const pending = storedAfter([[appendOp, t0]], t0 + 5 * 60_000);
    const r = pickSelfPostedMarks([row('mine', '8888', t0 + 5 * 60_000)], pending, lv, norm);
    expect([...r.markedIds]).toEqual(['mine']);
  });

  it('popup の照合の予備(matchesAnySelfPostedRecent)も同じ窓を使う', () => {
    const pending = storedAfter([[appendOp, t0], [unconfirmOp, t0 + COMMENT_POST_DEADLINE_MS]], t0);
    expect(matchesAnySelfPostedRecent({ textNorm: '8888', capturedAt: t0 + 3_000 }, pending, lv)).toBe(true);
    expect(matchesAnySelfPostedRecent({ textNorm: '8888', capturedAt: t0 + 5 * 60_000 }, pending, lv)).toBe(false);
    const confirmed = storedAfter([[appendOp, t0]], t0);
    expect(matchesAnySelfPostedRecent({ textNorm: '8888', capturedAt: t0 + 5 * 60_000 }, confirmed, lv)).toBe(true);
  });

  it('窓は送信側の最悪の待ち(欄待ち+ボタン待ち)より十分長く、通常の遅れの窓より短い', () => {
    const sendWorstMs = COMMENT_POST_DEADLINE_MS + SUBMIT_TIMING.editorPollTimeoutMs + SUBMIT_TIMING.buttonPollTimeoutMs;
    expect(SELF_POST_UNCONFIRMED_LATE_MS).toBe(2 * 60 * 1000);
    expect(SELF_POST_UNCONFIRMED_LATE_MS).toBeGreaterThan(sendWorstMs + SELF_POST_MATCH_EARLY_MS);
    expect(SELF_POST_UNCONFIRMED_LATE_MS).toBeLessThan(SELF_POST_MATCH_LATE_MS);
  });
});

describe('裏方の「届いたか分からない」印(unconfirm 操作)', () => {
  it('その送信の控えだけに印を付け、同じ文の別の控えには付けない', () => {
    let bag = applySelfPostedRecentsOps({}, [appendOp, { ...appendOp, at: t0 + 60_000 }], t0 + 60_000);
    bag = applySelfPostedRecentsOps(bag, [unconfirmOp], t0 + 60_000);
    const items = /** @type {any} */ (bag)[KEY_SELF_POSTED_RECENTS].items;
    expect(items.map((x) => x.unconfirmed === true)).toEqual([true, false]);
  });

  it('もう使われた(消えた)控えへの印は何も書かない', () => {
    expect(applySelfPostedRecentsOps({}, [unconfirmOp], t0)).toBeNull();
  });

  it('2回当てても同じ(送り直しで二重にならない)', () => {
    const once = applySelfPostedRecentsOps(applySelfPostedRecentsOps({}, [appendOp], t0), [unconfirmOp], t0);
    expect(applySelfPostedRecentsOps(once, [unconfirmOp], t0)).toBeNull();
  });

  it('popup の手元の控えも同じ関数で印を付ける(当たらなければ同じ配列のまま)', () => {
    const list = [{ liveId: lv, at: t0, textNorm: '8888' }, { liveId: lv, at: t0 + 1, textNorm: '草' }];
    const next = withSelfPostedUnconfirmed(list, unconfirmOp.items);
    expect(next.map((x) => x.unconfirmed === true)).toEqual([true, false]);
    expect(list[0]).not.toHaveProperty('unconfirmed');
    expect(withSelfPostedUnconfirmed(list, [{ liveId: lv, at: t0 + 9, textNorm: '8888' }])).toBe(list);
  });
});
