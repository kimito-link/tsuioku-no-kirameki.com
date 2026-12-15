import { describe, it, expect } from 'vitest';
import {
  MAX_SELF_POSTED_ITEMS,
  SELF_POSTED_RECENTS_OPS_MSG,
  SELF_POST_NATIVE_DEDUPE_MS,
  applySelfPostedRecentsOps,
  createSelfPostedRecentsOwner,
  sendSelfPostedRecentsOps,
  withInFlightSelfPosted
} from './selfPostedRecentsOwner.js';
import { KEY_SELF_POSTED_RECENTS } from './storageKeys.js';

const K = KEY_SELF_POSTED_RECENTS;
const now = Date.now();

/** get/set のたびに一度 macrotask へ譲る、chrome.storage.local 相当の非同期ストア(全文脈で共有)。 */
function makeYieldingStore(initial = {}) {
  /** @type {Record<string, unknown>} */
  const data = structuredClone(initial);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return {
    data,
    tick,
    /** @param {string[]} keys */
    get: async (keys) => {
      await tick();
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of keys) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    /** @param {Record<string, unknown>} items */
    set: async (items) => {
      await tick();
      Object.assign(data, structuredClone(items));
    }
  };
}

const texts = (store) => (/** @type {any} */ (store.data[K])?.items || []).map((x) => x.textNorm);
const earlier = { liveId: 'lv1', at: now - 1000, textNorm: 'さっきの' };

/**
 * 配信タブの content(記録): 控えを読み、行の保存などで何度か待ってから、届いた自分のコメントと合った控えを消す。
 * write は「消す」をどう storage へ反映するか(直したあと=裏方へ操作を送る / 直す前=残りを丸ごと書く)。
 */
async function contentRecorderConsumes(store, consumedText, onRead, write) {
  const bag = await store.get([K]);
  onRead();
  for (let i = 0; i < 4; i += 1) await store.tick();
  const items = /** @type {any} */ (bag[K])?.items || [];
  await write(items.filter((x) => x.textNorm === consumedText), items.filter((x) => x.textNorm !== consumedText));
}

describe('自分の投稿の控え: popup と content が同時に直しても1件も落ちない', () => {
  it('直す前の書き方(各文脈が読む→直す→丸ごと書く)だと、記録の途中に popup が足した1件が消える', async () => {
    const store = makeYieldingStore({ [K]: { items: [earlier] } });
    /** @type {Promise<unknown>|null} */
    let popupWrite = null;
    await contentRecorderConsumes(
      store,
      'さっきの',
      () => {
        // 記録が控えを読んだ直後に popup の送信ボタンが押される(popup は手元の控えに足して丸ごと書く)。
        const cache = [earlier, { liveId: 'lv1', at: now, textNorm: 'いまの' }];
        popupWrite = store.set({ [K]: { items: cache } });
      },
      (_used, remaining) => store.set({ [K]: { items: remaining } })
    );
    await popupWrite;
    expect(texts(store)).toEqual([]); // ← 「いまの」が消えた(これが印の消える原因)
  });

  it('裏方1人が操作を当てると、記録の途中に popup が足しても消えず、使った控えは生き返らない', async () => {
    const store = makeYieldingStore({ [K]: { items: [earlier] } });
    const owner = createSelfPostedRecentsOwner({ ...store, now: () => now });
    /** popup と content はそれぞれ別の文脈。どちらも storage を書かず、操作だけ裏方へ送る。 */
    const send = (msg) => owner.apply(msg.ops).then((wrote) => ({ ok: true, wrote }));
    /** @type {Promise<unknown>|null} */
    let popupSend = null;
    await contentRecorderConsumes(
      store,
      'さっきの',
      () => {
        popupSend = sendSelfPostedRecentsOps(send, [{ kind: 'append', liveId: 'lv1', at: now, textNorm: 'いまの' }]);
      },
      (used) => sendSelfPostedRecentsOps(send, [{ kind: 'remove', items: used }])
    );
    expect(await popupSend).toBe(true);
    expect(texts(store)).toEqual(['いまの']);
  });

  it('popup・入力欄・別タブの操作がどの順で重なっても、全部の追記と消去が残る', async () => {
    const store = makeYieldingStore({ [K]: { items: [earlier] } });
    const owner = createSelfPostedRecentsOwner({ ...store, now: () => now });
    await Promise.all([
      owner.apply([{ kind: 'append', liveId: 'lv1', at: now, textNorm: 'popup' }]),
      owner.apply([{ kind: 'remove', items: [earlier] }]),
      owner.apply([{ kind: 'append', liveId: 'lv1', at: now + 1, textNorm: 'native', dedupeMs: SELF_POST_NATIVE_DEDUPE_MS }]),
      owner.apply([{ kind: 'append', liveId: 'lv2', at: now + 2, textNorm: 'other-tab' }])
    ]);
    expect(texts(store)).toEqual(['popup', 'native', 'other-tab']);
  });

  it('1回書けなくても列は止まらず、次の操作は読み直した控えに当たる', async () => {
    const store = makeYieldingStore({ [K]: { items: [earlier] } });
    let fail = true;
    const owner = createSelfPostedRecentsOwner({
      get: store.get,
      set: async (v) => {
        if (fail) {
          fail = false;
          throw new Error('quota');
        }
        await store.set(v);
      },
      now: () => now
    });
    await expect(owner.apply([{ kind: 'append', liveId: 'lv1', at: now, textNorm: 'a' }])).rejects.toThrow('quota');
    expect(await owner.apply([{ kind: 'append', liveId: 'lv1', at: now + 1, textNorm: 'b' }])).toBe(true);
    expect(texts(store)).toEqual(['さっきの', 'b']);
  });
});

describe('applySelfPostedRecentsOps', () => {
  it('生本文を残し、放送IDは小文字にそろえる', () => {
    const save = applySelfPostedRecentsOps({}, [{ kind: 'append', liveId: 'LV9', at: now, textNorm: 'a b', textRaw: 'a\nb' }], now);
    expect(/** @type {any} */ (save)[K].items).toEqual([{ liveId: 'lv9', at: now, textNorm: 'a b', textRaw: 'a\nb' }]);
  });

  it('同じ放送・同じ文を短い間に二度は足さない(同じ1件の再送も足さない)', () => {
    const bag = { [K]: { items: [{ liveId: 'lv1', at: now - 1000, textNorm: 'x' }] } };
    const op = (at) => ({ kind: /** @type {const} */ ('append'), liveId: 'lv1', at, textNorm: 'x', dedupeMs: SELF_POST_NATIVE_DEDUPE_MS });
    expect(applySelfPostedRecentsOps(bag, [op(now)], now)).toBeNull();
    expect(applySelfPostedRecentsOps(bag, [{ kind: 'append', liveId: 'lv1', at: now - 1000, textNorm: 'x' }], now)).toBeNull();
    const later = applySelfPostedRecentsOps(bag, [op(now + SELF_POST_NATIVE_DEDUPE_MS)], now);
    expect(/** @type {any} */ (later)[K].items).toHaveLength(2);
  });

  it('期限切れ・形の壊れた控えを落とし、上限を超えたら古い順に捨てる', () => {
    const old = { liveId: 'lv1', at: now - 25 * 60 * 60 * 1000, textNorm: 'old' };
    const many = Array.from({ length: MAX_SELF_POSTED_ITEMS }, (_, i) => ({ liveId: 'lv1', at: now - 60_000 + i, textNorm: `t${i}` }));
    const save = applySelfPostedRecentsOps({ [K]: { items: [old, null, { liveId: 1 }, ...many] } }, [{ kind: 'append', liveId: 'lv1', at: now, textNorm: 'new' }], now);
    const items = /** @type {any} */ (save)[K].items;
    expect(items).toHaveLength(MAX_SELF_POSTED_ITEMS);
    expect(items[0].textNorm).toBe('t1');
    expect(items.at(-1).textNorm).toBe('new');
  });

  it('消すのは放送ID・時刻・本文がそろった1件だけ(同じ文の別の投稿は残す)', () => {
    const a = { liveId: 'lv1', at: now - 2000, textNorm: '888' };
    const b = { liveId: 'lv1', at: now - 1000, textNorm: '888', textRaw: '888' };
    const save = applySelfPostedRecentsOps({ [K]: { items: [a, b] } }, [{ kind: 'remove', items: [{ ...b, liveId: 'LV1' }] }], now);
    expect(/** @type {any} */ (save)[K].items).toEqual([a]);
    expect(applySelfPostedRecentsOps({ [K]: { items: [a] } }, [{ kind: 'remove', items: [b] }], now)).toBeNull();
  });

  it('古い形のデータ({ items })をそのまま読み、放送IDか本文が無い追記は書かない', () => {
    expect(applySelfPostedRecentsOps({ [K]: { items: [earlier] } }, [{ kind: 'append', liveId: '', at: now, textNorm: 'x' }], now)).toBeNull();
    expect(applySelfPostedRecentsOps({}, [{ kind: 'append', liveId: 'lv1', at: now, textNorm: '' }], now)).toBeNull();
    expect(applySelfPostedRecentsOps({ [K]: 'broken' }, /** @type {any} */ ([{ kind: 'unknown' }]), now)).toBeNull();
  });
});

describe('sendSelfPostedRecentsOps / withInFlightSelfPosted', () => {
  it('決まった type で送り、返事が ok なら true', async () => {
    /** @type {any[]} */
    const sent = [];
    const ok = await sendSelfPostedRecentsOps(async (m) => (sent.push(m), { ok: true }), [{ kind: 'remove', items: [] }]);
    expect(ok).toBe(true);
    expect(sent[0].type).toBe(SELF_POSTED_RECENTS_OPS_MSG);
  });

  it('投げても・返事が来なくても投げ返さず false(空の操作は送らない)', async () => {
    expect(await sendSelfPostedRecentsOps(() => { throw new Error('Extension context invalidated'); }, [{ kind: 'remove', items: [] }], 3000, [1, 1])).toBe(false);
    let waited = 0;
    expect(await sendSelfPostedRecentsOps(() => (waited += 1, new Promise(() => {})), [{ kind: 'remove', items: [] }], 5, [1, 1])).toBe(false);
    expect(waited).toBe(1); // 時間切れは送り直さない(記録の流れを長く止めない)
    let called = false;
    expect(await sendSelfPostedRecentsOps(() => { called = true; }, [])).toBe(false);
    expect(called).toBe(false);
  });

  it('裏方が起き直していてすぐ失敗したら送り直す(#1354)', async () => {
    let calls = 0;
    const send = async () => {
      calls += 1;
      if (calls < 3) throw new Error('Could not establish connection. Receiving end does not exist.');
      return { ok: true };
    };
    expect(await sendSelfPostedRecentsOps(send, [{ kind: 'append', liveId: 'lv1', at: now, textNorm: 'x' }], 3000, [1, 1])).toBe(true);
    expect(calls).toBe(3);
  });

  it('裏方の返事待ちの追記を読み直した控えに重ねる(重複はしない)', () => {
    const mine = { liveId: 'lv1', at: now, textNorm: 'いまの' };
    expect(withInFlightSelfPosted([earlier], [mine])).toEqual([earlier, mine]);
    expect(withInFlightSelfPosted([earlier, { ...mine }], [mine])).toEqual([earlier, mine]);
    const stored = [earlier];
    expect(withInFlightSelfPosted(stored, [])).toBe(stored);
  });
});
