import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canReuseDisplayEntriesMemo, displayEntriesMemoKey, displayEntriesTimeKey } from './displayEntriesMemo.js';
import { buildPendingSelfPostedRows } from './popupEntryPendingSelfPost.js';
import { SELF_POST_UNCONFIRMED_LATE_MS, matchSelfPostedRecents, prepareSelfPostedMatchRecents } from './selfPostedMatcher.js';
import { correctBeginBasedVposRowsForSnapshot } from './vposBase.js';
import { pickRowWallMs } from './commentTimelineMirror.js';
import { createBroadcasterUidTracker } from './broadcasterUidTracker.js';
import { excludeBroadcasterFromCommentEntries } from './excludeBroadcasterFromCommentEntries.js';

// 公式番組(実測 lv342383970): vposBaseTime は配信開始の 600 秒前。#1506 より前の行は 開始 + vpos×10ms で保存されている。
const LV = 'lv342383970';
const BEGIN_MS = 1695034800 * 1000;
const VPOS_BASE_MS = BEGIN_MS - 600_000;
const oldRow = (/** @type {number} */ no, /** @type {number} */ vpos) => ({
  commentNo: String(no), text: `old${no}`, userId: `u${no}`, liveId: LV, vpos, capturedAt: BEGIN_MS + vpos * 10
});

/** 最初の描画で使うスナップショット(パネルの要約から作った物など・vposBaseTime がまだ無い) */
const earlySnap = { liveId: LV, programStartAtMs: BEGIN_MS };
/** 後から届く視聴スナップショット */
const lateSnap = { liveId: LV, programStartAtMs: BEGIN_MS, vposBaseAtMs: VPOS_BASE_MS };

/**
 * popup-entry.js の paintWatchPopupUiBody と同じ手順(表示用の行は記憶を使い回すか、直して作り直す)。
 * @param {{ memo: any }} state
 * @param {unknown[]} arr
 * @param {any} snapshot watchMetaCache.snapshot
 */
function paint(state, arr, snapshot) {
  const key = displayEntriesMemoKey(snapshot, LV, [], 0);
  if (canReuseDisplayEntriesMemo(state.memo, arr, LV, key)) return state.memo.displayEntries;
  const displayEntries = correctBeginBasedVposRowsForSnapshot(arr, snapshot, LV);
  state.memo = { arr, lv: LV, displayEntries, key };
  return displayEntries;
}

describe('表示用の行の記憶: 視聴スナップショットが後から届いたとき', () => {
  it('配列が変わらなくても、届いた後の描画で時刻が直る(開始ちょうどのコメントが +10 分で居座らない)', () => {
    const arr = [oldRow(1, 60000), oldRow(2, 66000)];
    const state = { memo: null };
    const first = paint(state, arr, earlySnap);
    expect(pickRowWallMs(first[0]) - BEGIN_MS).toBe(600_000); // まだ直す材料が無い
    const second = paint(state, arr, lateSnap); // 終わったタイムシフト: 新しいコメントは来ない=arr は同じ物
    expect(pickRowWallMs(second[0]) - BEGIN_MS).toBe(0);
    expect(pickRowWallMs(second[1]) - BEGIN_MS).toBe(60_000);
  });

  it('同じ配列・同じスナップショットなら作り直さない(同じ物を返す)', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    const a = paint(state, arr, lateSnap);
    expect(paint(state, arr, { ...lateSnap })).toBe(a);
  });

  it('直す材料が無いまま(ユーザー番組など)なら、スナップショットが変わっても使い回す', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    const a = paint(state, arr, earlySnap);
    expect(paint(state, arr, { ...earlySnap, title: 'x' })).toBe(a);
    expect(paint(state, arr, { liveId: LV, programStartAtMs: BEGIN_MS, vposBaseAtMs: BEGIN_MS })).toBe(a);
  });

  it('displayEntriesTimeKey: 別の番組・スナップショット無しは空', () => {
    expect(displayEntriesTimeKey(lateSnap, LV)).not.toBe('');
    expect(displayEntriesTimeKey(lateSnap, 'lv1')).toBe('');
    expect(displayEntriesTimeKey(null, LV)).toBe('');
  });
});


/**
 * 自分の送信の控え(selfPostedRecentsCache)と視聴スナップショットの自分の名前・アイコンから作る仮の行「送信中」。
 * popup-entry.js の paintWatchPopupUiBody → buildDisplayCommentEntries と同じ手順(記憶の鍵も同じ関数)。
 * 同じ配列が続くのは 2 万行以上の記録の描き直し(appliedEntriesMemo)と、1 回の描き直しの中の何度かの描画。
 * @param {{ memo: any }} state
 * @param {any[]} arr
 * @param {any} snapshot
 * @param {any[]} recents
 * @param {number} now
 */
function paintWithSelf(state, arr, snapshot, recents, now) {
  const key = displayEntriesMemoKey(snapshot, LV, recents, now);
  if (canReuseDisplayEntriesMemo(state.memo, arr, LV, key)) return state.memo.displayEntries;
  const list = correctBeginBasedVposRowsForSnapshot(arr, snapshot, LV);
  let displayEntries = list;
  if (recents.length) {
    const matchRows = list.map((r, index) => ({ id: r.commentNo, textNorm: r.text, capturedAt: r.capturedAt, index }));
    const { consumedIndexes } = matchSelfPostedRecents(matchRows, prepareSelfPostedMatchRecents(recents, LV));
    displayEntries = [...list, ...buildPendingSelfPostedRows(recents, LV, consumedIndexes, now, snapshot)];
  }
  state.memo = { arr, lv: LV, displayEntries, key };
  return displayEntries;
}
const T0 = BEGIN_MS + 3_600_000;
const sent = (/** @type {number} */ at, extra = {}) => ({ liveId: LV, at, textNorm: 'こんにちは', textRaw: 'こんにちは', ...extra });
const pendingOf = (/** @type {any[]} */ rows) => rows.filter((r) => String(r.id || '').startsWith('pending-self:'));

describe('表示用の行の記憶: 自分の送信の仮の行「送信中」', () => {
  it('送信した直後: 行の配列が変わらなくても「送信中」の行が出る', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    expect(pendingOf(paintWithSelf(state, arr, lateSnap, [], T0))).toHaveLength(0);
    const after = paintWithSelf(state, arr, lateSnap, [sent(T0 + 1000)], T0 + 1100);
    expect(pendingOf(after)).toHaveLength(1);
    expect(pendingOf(after)[0].text).toBe('こんにちは');
  });

  it('送信に失敗して控えを取り消したら、配列が同じでも「送信中」の行は消える', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    expect(pendingOf(paintWithSelf(state, arr, lateSnap, [sent(T0)], T0 + 100))).toHaveLength(1);
    expect(pendingOf(paintWithSelf(state, arr, lateSnap, [], T0 + 200))).toHaveLength(0);
  });

  it('時間切れで届かなかった送信: 窓が過ぎた直後の描き直しで「送信中」が消える(#1419 の残りを記憶が止めない)', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    const recents = [sent(T0, { unconfirmed: true })];
    expect(pendingOf(paintWithSelf(state, arr, lateSnap, recents, T0 + 10_000))).toHaveLength(1);
    expect(pendingOf(paintWithSelf(state, arr, lateSnap, recents, T0 + SELF_POST_UNCONFIRMED_LATE_MS + 1000))).toHaveLength(0);
  });

  it('自分の ID・アイコンが後から届いたら、「送信中」の行にも載る(配列が同じでも)', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    const recents = [sent(T0)];
    const first = pendingOf(paintWithSelf(state, arr, lateSnap, recents, T0 + 100))[0];
    expect(first.userId).toBe(null);
    expect(first.avatarUrl).toBe('');
    const withViewer = { ...lateSnap, viewerUserId: '12345678', viewerNickname: 'りんく', viewerAvatarUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/12345678.jpg' };
    const second = pendingOf(paintWithSelf(state, arr, withViewer, recents, T0 + 200))[0];
    expect(second.userId).toBe('12345678');
    expect(second.nickname).toBe('りんく');
    expect(second.avatarUrl).toBe(withViewer.viewerAvatarUrl);
  });

  it('変わっていなければ作り直さない(控えが無い配信は、自分の名前・アイコンが変わっても使い回す)', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    const recents = [sent(T0)];
    const a = paintWithSelf(state, arr, lateSnap, recents, T0 + 100);
    expect(paintWithSelf(state, arr, { ...lateSnap }, [...recents], T0 + 5000)).toBe(a);
    const none = { memo: null };
    const b = paintWithSelf(none, arr, lateSnap, [], T0);
    expect(paintWithSelf(none, arr, { ...lateSnap, viewerNickname: 'りんく' }, [], T0 + 1)).toBe(b);
    expect(paintWithSelf(none, arr, lateSnap, [{ ...sent(T0), liveId: 'lv1' }], T0 + 2)).toBe(b);
  });
});

/**
 * 配信者本人のコメントを除く手順(popup-entry.js の paintWatchPopupUiBody と同じ: 記憶の鍵 → 使い回すか、
 * resolveBroadcasterUidSticky(tracker.update) → excludeBroadcasterFromCommentEntries)。
 * 鍵に渡す配信者の印は、その時点の tracker.current().uid(他の描画の箇所も同じ tracker を更新する)。
 * @param {{ memo: any, tracker: ReturnType<typeof createBroadcasterUidTracker> }} state
 * @param {any[]} arr
 * @param {any} snapshot
 */
function paintWithBroadcaster(state, arr, snapshot) {
  const key = displayEntriesMemoKey(snapshot, BC_LV, [], 0, state.tracker.current().uid);
  if (canReuseDisplayEntriesMemo(state.memo, arr, BC_LV, key)) return state.memo;
  const bcUid = state.tracker.update({ liveId: BC_LV, entries: arr, snapshot: snapshot || {} }).uid;
  const displayEntries = excludeBroadcasterFromCommentEntries(correctBeginBasedVposRowsForSnapshot(arr, snapshot, BC_LV), bcUid);
  state.memo = { arr, lv: BC_LV, key, displayEntries, broadcasterUid: bcUid };
  return state.memo;
}
const BC_LV = 'lv350000001';
const BC_UID = '98765432';
const bcRows = () => [
  { commentNo: '1', text: '始めます', userId: BC_UID, nickname: '配信者さん', liveId: BC_LV, capturedAt: T0 },
  { commentNo: '2', text: 'わこつ', userId: '11112222', nickname: 'りすなー', liveId: BC_LV, capturedAt: T0 + 1000 }
];
const textsOf = (/** @type {any} */ m) => m.displayEntries.map((/** @type {any} */ r) => r.text);
const newState = () => ({ memo: null, tracker: createBroadcasterUidTracker(() => 0) });

describe('表示用の行の記憶: 配信者本人の ID が後から分かったとき', () => {
  it('視聴スナップショットの配信者 ID が後から届いたら、配列が同じでも配信者のコメントを除く', () => {
    const arr = bcRows();
    const state = newState();
    expect(textsOf(paintWithBroadcaster(state, arr, { liveId: BC_LV }))).toEqual(['始めます', 'わこつ']);
    const after = paintWithBroadcaster(state, arr, { liveId: BC_LV, broadcasterUserId: BC_UID });
    expect(textsOf(after)).toEqual(['わこつ']);
    expect(after.broadcasterUid).toBe(BC_UID); // 件数の内訳(配信者の数)も同じ値を見る
  });

  it('配信者ページの URL だけが後から届いても除く', () => {
    const arr = bcRows();
    const state = newState();
    paintWithBroadcaster(state, arr, { liveId: BC_LV });
    const after = paintWithBroadcaster(state, arr, { liveId: BC_LV, broadcasterPageUrl: `https://www.nicovideo.jp/user/${BC_UID}` });
    expect(textsOf(after)).toEqual(['わこつ']);
  });

  it('チャンネル放送(ID が取れない): 配信者の名前が後から届いたら、名前の一致で除く', () => {
    const arr = bcRows();
    const state = newState();
    paintWithBroadcaster(state, arr, { liveId: BC_LV });
    expect(textsOf(paintWithBroadcaster(state, arr, { liveId: BC_LV, broadcasterName: '配信者さん' }))).toEqual(['わこつ']);
  });

  it('ほかの描画の箇所が配信者を確定させたら(この配列には名前が無い)、次の描画で除く', () => {
    const arr = bcRows().map((r) => ({ ...r, nickname: '' }));
    const snap = { liveId: BC_LV, broadcasterName: '配信者さん' };
    const state = newState();
    expect(textsOf(paintWithBroadcaster(state, arr, snap))).toEqual(['始めます', 'わこつ']);
    state.tracker.update({ liveId: BC_LV, entries: bcRows(), snapshot: snap }); // 例: ユーザー別の応援件数の描画
    expect(textsOf(paintWithBroadcaster(state, arr, snap))).toEqual(['わこつ']);
  });

  it('配信者が変わらなければ作り直さない(同じ物を返す)', () => {
    const arr = bcRows();
    const state = newState();
    const snap = { liveId: BC_LV, broadcasterUserId: BC_UID };
    paintWithBroadcaster(state, arr, snap);
    const a = paintWithBroadcaster(state, arr, snap); // 1 回目の作り直しで tracker が確定した分の 1 回だけ作り直す
    expect(paintWithBroadcaster(state, arr, { ...snap, title: 'x' })).toBe(a);
    expect(paintWithBroadcaster(state, arr, { ...snap })).toBe(a);
  });
});

describe('popup-entry.js の配線', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const src = fs.readFileSync(path.join(here, '../extension/popup-entry.js'), 'utf8');
  it('表示用の行の記憶は、直す材料の印と自分の送信の控えの印も比べる(buildDisplayCommentEntries と同じ物から)', () => {
    expect(src).toContain('const _dispKey = displayEntriesMemoKey(watchMetaCache.snapshot, lv, selfPostedRecentsCache, Date.now(), _broadcasterUidTracker.current().uid);');
    expect(src).toContain('if (canReuseDisplayEntriesMemo(_displayEntriesMemo, arr, lv, _dispKey)) {');
    expect(src).toMatch(/_displayEntriesMemo = \{\s*arr,\s*lv,\s*key: _dispKey,/);
    expect(src).not.toContain('_displayEntriesMemo.arr === arr');
    const fn = src.slice(src.indexOf('function buildDisplayCommentEntries'), src.indexOf('function storyGrowthAvatarSrcCandidate'));
    expect(fn).toContain('buildPendingSelfPostedRows(selfPostedRecentsCache, lid, consumedIndexes, Date.now(), watchMetaCache.snapshot)');
  });
});
