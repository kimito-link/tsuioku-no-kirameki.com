import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDeletedComments, deletedCommentsKey, laneMirrorWithoutGone } from './deletedComments.js';
import { applyLaneRosterKeeper, makeLaneRosterKeeperState } from './laneRosterKeeper.js';

/** @param {Record<string, any>} saved */
function fakeChrome(saved = {}) {
  /** @type {any} */
  let listener;
  vi.stubGlobal('chrome', { storage: {
    onChanged: { addListener: (/** @type {any} */ fn) => { listener = fn; } },
    local: { get: async (/** @type {string} */ key) => ({ [key]: saved[key] }) }
  } });
  return (/** @type {string} */ key, /** @type {any} */ newValue) => listener({ [key]: { newValue } }, 'local');
}
afterEach(() => vi.unstubAllGlobals());

describe('消されたコメントを、もう出している画面から外す', () => {
  it('知らせが来たら、その行だけを除く。除く行が無ければ同じ配列を返す', () => {
    const change = fakeChrome();
    const onChange = vi.fn();
    const deleted = createDeletedComments({ onChange });
    deleted.follow('lv1');
    const rows = [{ id: 'a' }, { id: 'b' }];
    expect(deleted.strip(rows)).toBe(rows);
    change(deletedCommentsKey('lv2'), { commentIds: ['a'], userIds: ['1'] });
    expect(onChange).not.toHaveBeenCalled();
    change(deletedCommentsKey('LV1'), { commentIds: ['a'], userIds: ['1'] });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(deleted.strip(rows)).toEqual([{ id: 'b' }]);
    const kept = [{ id: 'b' }];
    expect(deleted.strip(kept)).toBe(kept);
    expect(deleted.strip(null)).toBe(null);
  });

  it('開いた時点で消されていた分も読む。また書いた人は戻す', async () => {
    fakeChrome({ [deletedCommentsKey('lv1')]: { commentIds: ['a'], userIds: ['1'] } });
    const deleted = createDeletedComments({ onChange: () => {} });
    deleted.follow('lv1');
    await vi.waitFor(() => expect(deleted.hasPerson('1')).toBe(true));
    deleted.personWrote('1');
    expect(deleted.hasPerson('1')).toBe(false);
  });

  it('配信が変わったら持ち越さない', () => {
    const change = fakeChrome();
    const deleted = createDeletedComments({ onChange: () => {} });
    deleted.follow('lv1');
    change(deletedCommentsKey('lv1'), { commentIds: ['a'], userIds: ['1'] });
    expect(deleted.hasPerson('1')).toBe(true);
    deleted.follow('lv2');
    expect(deleted.hasPerson('1')).toBe(false);
  });

  it('保存の仕組みが無い画面でも動く', () => {
    vi.stubGlobal('chrome', undefined);
    const deleted = createDeletedComments({ onChange: () => {} });
    deleted.follow('lv1');
    expect(deleted.hasPerson('1')).toBe(false);
  });

  it('鏡はコメントの段からだけ外し、ギフトの段は残す', () => {
    const cell = { userId: '1' };
    const snap = { link: [cell, { userId: '2' }], gift: [cell], konta: [], tanu: [cell] };
    expect(laneMirrorWithoutGone(snap, (uid) => uid === '1')).toEqual({ link: [{ userId: '2' }], gift: [cell], konta: [], tanu: [] });
    expect(laneMirrorWithoutGone(snap, () => false)).toBe(snap);
    expect(laneMirrorWithoutGone(null, () => true)).toBe(null);
  });
});

describe('応援レーンの名簿', () => {
  const row = (/** @type {string} */ userId) => /** @type {any} */ ({ entry: { userId } });
  const ids = (/** @type {any[]} */ rows) => rows.map((r) => r.entry.userId);

  it('消された人は、候補に居る間は描き、居なくなったら復活させない。また書いたら戻る', () => {
    const state = makeLaneRosterKeeperState();
    const isGone = (/** @type {string} */ uid) => uid === '1';
    const paint = (/** @type {string[]} */ uids) => ids(applyLaneRosterKeeper(state, { liveId: 'lv1', candidates: uids.map(row), isGone }).merged);
    expect(paint(['1', '2', '3'])).toEqual(['1', '2', '3']);
    expect(paint(['2'])).toEqual(['2', '3']);
    expect(paint(['2', '1'])).toEqual(['2', '1', '3']);
  });
});
