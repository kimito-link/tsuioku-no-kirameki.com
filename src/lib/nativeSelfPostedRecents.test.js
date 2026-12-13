import { describe, it, expect } from 'vitest';
import {
  MAX_SELF_POSTED_ITEMS,
  SELF_POST_NATIVE_DEDUPE_MS,
  appendNativeSelfPostedToBag
} from './nativeSelfPostedRecents.js';
import { createProfileCacheChainWriter } from './profileCacheChainWriter.js';
import { KEY_SELF_POSTED_RECENTS } from './storageKeys.js';

const K = KEY_SELF_POSTED_RECENTS;

/** get/set のたびに一度 macrotask へ譲る、chrome.storage.local 相当の非同期ストア。 */
function makeYieldingStore(initial = {}) {
  /** @type {Record<string, unknown>} */
  const data = { ...initial };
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

/** content-entry の persistCommentRowsChain と同じ形の直列チェーン。 */
function makeChain() {
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  return {
    /** @type {<T>(job: () => Promise<T>) => Promise<T>} */
    enqueue(job) {
      const run = tail.then(job);
      tail = run.catch(() => {});
      return /** @type {any} */ (run);
    }
  };
}

/**
 * コメント記録(persistCommentRowsImpl)が記録チェーンの中でやること: 最初に控えを読み、
 * コメントの保存などで何度か待ってから、届いたコメントと合った控えを消した「残り」を書く。
 */
function recorderConsumes(store, chain, consumedText, onRead) {
  return chain.enqueue(async () => {
    const bag = await store.get([K]);
    onRead?.();
    for (let i = 0; i < 4; i += 1) await store.tick();
    const items = /** @type {any} */ (bag[K])?.items || [];
    await store.set({ [K]: { items: items.filter((x) => x.textNorm !== consumedText) } });
  });
}

const texts = (store) => (/** @type {any} */ (store.data[K])?.items || []).map((x) => x.textNorm);
const now = Date.now();

describe('appendNativeSelfPostedToBag', () => {
  it('記録が控えを使っている途中に入力欄から送っても、その控えは消えない', async () => {
    const store = makeYieldingStore({ [K]: { items: [{ liveId: 'lv1', at: now - 1000, textNorm: 'さっきの' }] } });
    const chain = makeChain();
    const w = createProfileCacheChainWriter({ ...store, enqueue: chain.enqueue });
    /** @type {Promise<unknown>|null} */
    let remember = null;
    await recorderConsumes(store, chain, 'さっきの', () => {
      // 記録が控えを読んだ直後に、入力欄からの送信が確定する。
      remember = w.rmw([K], (bag) => appendNativeSelfPostedToBag(bag, { liveId: 'lv1', textNorm: 'いまの', now }));
    });
    await remember;
    expect(texts(store)).toEqual(['いまの']);
  });

  it('入力欄からの送信のあとに記録が控えを使っても、使った控えを生き返らせない', async () => {
    const store = makeYieldingStore({ [K]: { items: [{ liveId: 'lv1', at: now - 1000, textNorm: 'さっきの' }] } });
    const chain = makeChain();
    const w = createProfileCacheChainWriter({ ...store, enqueue: chain.enqueue });
    await Promise.all([
      recorderConsumes(store, chain, 'さっきの'),
      w.rmw([K], (bag) => appendNativeSelfPostedToBag(bag, { liveId: 'lv1', textNorm: 'いまの', now }))
    ]);
    expect(texts(store)).toEqual(['いまの']);
  });

  it('生本文を残し、放送IDは小文字にそろえる', () => {
    const save = appendNativeSelfPostedToBag({}, { liveId: 'LV9', textNorm: 'a b', rawText: 'a\nb', now });
    expect(/** @type {any} */ (save)[K].items).toEqual([{ liveId: 'lv9', at: now, textNorm: 'a b', textRaw: 'a\nb' }]);
  });

  it('同じ放送・同じ文を短い間に二度は足さない', () => {
    const bag = { [K]: { items: [{ liveId: 'lv1', at: now - 1000, textNorm: 'x' }] } };
    expect(appendNativeSelfPostedToBag(bag, { liveId: 'lv1', textNorm: 'x', now })).toBeNull();
    const later = appendNativeSelfPostedToBag(bag, { liveId: 'lv1', textNorm: 'x', now: now + SELF_POST_NATIVE_DEDUPE_MS });
    expect(/** @type {any} */ (later)[K].items).toHaveLength(2);
  });

  it('期限切れ・形の壊れた控えを落とし、上限を超えたら古い順に捨てる', () => {
    const old = { liveId: 'lv1', at: now - 25 * 60 * 60 * 1000, textNorm: 'old' };
    const many = Array.from({ length: MAX_SELF_POSTED_ITEMS }, (_, i) => ({ liveId: 'lv1', at: now - 60_000 + i, textNorm: `t${i}` }));
    const save = appendNativeSelfPostedToBag({ [K]: { items: [old, null, { liveId: 1 }, ...many] } }, { liveId: 'lv1', textNorm: 'new', now });
    const items = /** @type {any} */ (save)[K].items;
    expect(items).toHaveLength(MAX_SELF_POSTED_ITEMS);
    expect(items[0].textNorm).toBe('t1');
    expect(items.at(-1).textNorm).toBe('new');
  });

  it('放送IDか本文が無ければ書かない', () => {
    expect(appendNativeSelfPostedToBag({}, { liveId: '', textNorm: 'x', now })).toBeNull();
    expect(appendNativeSelfPostedToBag({}, { liveId: 'lv1', textNorm: '', now })).toBeNull();
  });
});
