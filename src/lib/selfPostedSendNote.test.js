import { describe, expect, it } from 'vitest';
import { openSelfPostedNote, SELF_POST_NOTE_WAIT_MS } from './selfPostedSendNote.js';
import { applySelfPostedRecentsOps } from './selfPostedRecentsOwner.js';
import { KEY_SELF_POSTED_RECENTS } from './storageKeys.js';

const ITEM = { liveId: 'lv1', at: 1000, textNorm: 'こんにちは🎉' };

/** 裏方の代わり。failFirst なら最初の1回だけ受け取れない。 */
function owner({ failFirst = false } = {}) {
  let bag = {};
  const waits = [];
  const send = async (ops, timeoutMs) => {
    waits.push(timeoutMs);
    if (failFirst && waits.length === 1) return false;
    bag = applySelfPostedRecentsOps(bag, ops, 2000) || bag;
    return true;
  };
  return { send, waits, items: () => bag[KEY_SELF_POSTED_RECENTS]?.items ?? [] };
}

describe('会場・スマホから送るときの控え', () => {
  it('押す前に控えが入り、送れたら残る', async () => {
    const o = owner();
    const note = await openSelfPostedNote(o.send, ITEM);
    expect(o.items()).toEqual([ITEM]);
    expect(o.waits).toEqual([SELF_POST_NOTE_WAIT_MS]);
    await note.settle({ ok: true });
    expect(o.items()).toEqual([ITEM]);
  });

  it('★押したあと届いたか確かめられないときは、消さずに印を付ける', async () => {
    const o = owner();
    await (await openSelfPostedNote(o.send, ITEM)).settle({ ok: false, pressed: true, error: 'x' });
    expect(o.items()).toEqual([{ ...ITEM, unconfirmed: true }]);
  });

  it('押せなかったときは消す', async () => {
    const o = owner();
    await (await openSelfPostedNote(o.send, ITEM)).settle({ ok: false, error: '公式の送信ボタンを見つけられませんでした。' });
    expect(o.items()).toEqual([]);
  });

  it('裏方が最初に受け取れなかったら、送ったあとにもう一度足す', async () => {
    const o = owner({ failFirst: true });
    await (await openSelfPostedNote(o.send, ITEM)).settle({ ok: true });
    expect(o.items()).toEqual([ITEM]);
  });
});
