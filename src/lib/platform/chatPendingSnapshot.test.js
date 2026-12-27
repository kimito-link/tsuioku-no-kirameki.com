// 書けたと返っていないコメントの控えを、タブの sessionStorage に置く形(上限・古さ・配信キー)と、
//   読み取り役の送り口(chatItemsSender.js)が、ページを離れるときに置き・読み込み直した後に同じ配信の束の先頭に足すか。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CHAT_PENDING_KEY_PREFIX,
  CHAT_PENDING_MAX_AGE_MS,
  buildChatPendingValues,
  chatPendingStorageKey,
  isChatPendingValueStale,
  parseChatPendingValue,
} from './chatPendingSnapshot.js';

const NOW = Date.parse('2026-12-24T02:00:00Z');

/** @param {string} id @param {number} seenAt */
const row = (id, seenAt, extra = {}) => ({ id, text: `こめんと ${id}`, seenAt, ...extra });

describe('buildChatPendingValues / parseChatPendingValue', () => {
  it('配信ごとに置き、同じ配信キーでだけ読み戻す', () => {
    const values = buildChatPendingValues(
      [
        { key: 'tw.a.1', rows: [row('1', NOW - 1000), row('2', NOW - 500)] },
        { key: 'kk.b.2', rows: [row('3', NOW - 100)] },
      ],
      NOW
    );
    expect([...values.keys()].sort()).toEqual(['kk.b.2', 'tw.a.1']);
    expect(parseChatPendingValue(values.get('tw.a.1'), 'tw.a.1', NOW).map((r) => r.id)).toEqual(['1', '2']);
    expect(parseChatPendingValue(values.get('tw.a.1'), 'kk.b.2', NOW)).toEqual([]);
    expect(chatPendingStorageKey('tw.a.1')).toBe(`${CHAT_PENDING_KEY_PREFIX}tw.a.1`);
  });

  it('行数の上限を超えたら、配信をまたいで古い行から外す(配信の中の並びは変えない)', () => {
    const values = buildChatPendingValues(
      [
        { key: 'a', rows: [row('a1', NOW - 50), row('a2', NOW - 10)] },
        { key: 'b', rows: [row('b1', NOW - 40), row('b2', NOW - 20)] },
      ],
      NOW,
      { maxRows: 3 }
    );
    expect(parseChatPendingValue(values.get('a'), 'a', NOW).map((r) => r.id)).toEqual(['a2']);
    expect(parseChatPendingValue(values.get('b'), 'b', NOW).map((r) => r.id)).toEqual(['b1', 'b2']);
  });

  it('文字数の上限を超えたら、古い行から外す', () => {
    const big = 'あ'.repeat(400);
    const rows = Array.from({ length: 10 }, (_, i) => row(`r${i}`, NOW - 1000 + i, { text: big }));
    const values = buildChatPendingValues([{ key: 'k', rows }], NOW, { maxChars: 2000 });
    const back = parseChatPendingValue(values.get('k'), 'k', NOW);
    expect(back.length).toBeGreaterThan(0);
    expect(back.length).toBeLessThan(10);
    expect(back[back.length - 1].id).toBe('r9');
    expect(/** @type {string} */ (values.get('k')).length).toBeLessThan(2400);
  });

  it('30分より前の行・壊れた値・別の形は読み戻さない', () => {
    const old = row('old', NOW - CHAT_PENDING_MAX_AGE_MS - 1);
    const values = buildChatPendingValues([{ key: 'k', rows: [old, row('new', NOW - 1)] }], NOW);
    expect(parseChatPendingValue(values.get('k'), 'k', NOW).map((r) => r.id)).toEqual(['new']);
    expect(parseChatPendingValue('{', 'k', NOW)).toEqual([]);
    expect(parseChatPendingValue(JSON.stringify({ v: 2, key: 'k', rows: [row('x', NOW)] }), 'k', NOW)).toEqual([]);
    expect(parseChatPendingValue(JSON.stringify({ v: 1, key: 'k', rows: [{ text: 'id が無い', seenAt: NOW }] }), 'k', NOW)).toEqual([]);
    expect(isChatPendingValueStale(values.get('k'), NOW)).toBe(false);
    expect(isChatPendingValueStale(values.get('k'), NOW + CHAT_PENDING_MAX_AGE_MS + 1)).toBe(true);
    expect(isChatPendingValueStale('壊れた', NOW)).toBe(true);
  });
});

/** タブの sessionStorage の見本 */
function tabStorage({ quota = Infinity } = {}) {
  /** @type {Map<string, string>} */
  const m = new Map();
  return {
    m,
    get length() {
      return m.size;
    },
    /** @param {number} i */
    key: (i) => [...m.keys()][i] ?? null,
    /** @param {string} k */
    getItem: (k) => (m.has(k) ? /** @type {string} */ (m.get(k)) : null),
    /** @param {string} k @param {string} v */
    setItem: (k, v) => {
      if (String(v).length > quota) throw new DOMException('quota', 'QuotaExceededError');
      m.set(k, String(v));
    },
    /** @param {string} k */
    removeItem: (k) => void m.delete(k),
  };
}

describe('chatItemsSender: タブの控え', () => {
  /** @type {Map<string, Array<() => void>>} */
  let listeners = new Map();
  /** @type {any[]} */
  let sends = [];
  /** @type {string | undefined} */
  let runtimeId = 'x';

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.resetModules();
    listeners = new Map();
    sends = [];
    runtimeId = 'x';
    Object.assign(globalThis, {
      window: {
        /** @param {string} type @param {() => void} fn */
        addEventListener(type, fn) {
          listeners.set(type, [...(listeners.get(type) || []), fn]);
        },
      },
      chrome: {
        runtime: {
          get id() {
            return runtimeId;
          },
          lastError: undefined,
          sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => {
            sends.push(structuredClone(m.payload));
            cb({ ok: true });
          },
        },
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const pagehide = () => {
    for (const fn of listeners.get('pagehide') || []) fn();
  };
  const loadSender = async (/** @type {any} */ storage) => {
    vi.resetModules();
    const { createChatItemsSender } = await import('../../../extension-youtube/src/chatItemsSender.js');
    return createChatItemsSender({ sessionStorage: storage });
  };

  it('置く間隔より前に読み込み直されても、ページを離れるときに置いて読み戻す', async () => {
    const storage = tabStorage();
    const old = await loadSender(storage);
    runtimeId = undefined;
    old.send({ videoId: 'sr.room.1', chatFilterLabel: '', items: [{ id: 'c1', text: 'すぐ読み込み直された' }] });
    expect(storage.length).toBe(0);
    pagehide();
    expect(storage.length).toBe(1);
    vi.clearAllTimers();
    runtimeId = 'x';
    const next = await loadSender(storage);
    next.send({ videoId: 'sr.room.1', chatFilterLabel: '', items: [{ id: 'c2', text: '次' }] });
    expect(sends.map((p) => p.items.map((/** @type {any} */ r) => r.id))).toEqual([['c1', 'c2']]);
    expect(sends[0].items[0].seenAt).toBe(NOW); // 受け取った時刻はそのまま
    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.length).toBe(0); // 書けたので控えは外す
  });

  it('同じ配信の読み戻しは1回だけ(次の束に二度足さない)', async () => {
    const storage = tabStorage();
    const old = await loadSender(storage);
    runtimeId = undefined;
    old.send({ videoId: 'k', items: [{ id: 'c1' }] });
    pagehide();
    vi.clearAllTimers();
    runtimeId = 'x';
    const next = await loadSender(storage);
    next.send({ videoId: 'k', items: [{ id: 'c2' }] });
    next.send({ videoId: 'k', items: [{ id: 'c3' }] });
    expect(sends.flatMap((p) => p.items.map((/** @type {any} */ r) => r.id))).toEqual(['c1', 'c2', 'c3']);
  });

  it('sessionStorage の枠が足りない・使えないときは黙って諦める(送るのは止めない)', async () => {
    const storage = tabStorage({ quota: 10 });
    const s1 = await loadSender(storage);
    runtimeId = undefined;
    expect(() => s1.send({ videoId: 'k', items: [{ id: 'c1' }] })).not.toThrow();
    expect(() => pagehide()).not.toThrow();
    expect(storage.length).toBe(0);
    const broken = {
      get length() {
        throw new Error('SecurityError');
      },
      key() {
        throw new Error('SecurityError');
      },
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('SecurityError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };
    const s2 = await loadSender(broken);
    runtimeId = 'x';
    expect(() => s2.send({ videoId: 'k', items: [{ id: 'c9' }] })).not.toThrow();
    expect(() => pagehide()).not.toThrow();
    expect(sends.flatMap((p) => p.items.map((/** @type {any} */ r) => r.id))).toContain('c9');
  });

  it('書けない間に2,000行を超えて溜まっても、読み込み直した後に全部戻る', async () => {
    const storage = tabStorage();
    const old = await loadSender(storage);
    runtimeId = undefined;
    old.send({ videoId: 'k', items: Array.from({ length: 6000 }, (_, i) => ({ id: `c${i}`, text: 'こめんと' })) });
    pagehide();
    vi.clearAllTimers();
    runtimeId = 'x';
    (await loadSender(storage)).send({ videoId: 'k', items: [{ id: 'next' }] });
    expect(sends.flatMap((p) => p.items)).toHaveLength(6001);
  });

  it('枠が足りないときは、新しい行だけに減らして置く', async () => {
    const storage = tabStorage({ quota: 1_200_000 });
    const old = await loadSender(storage);
    runtimeId = undefined;
    const text = 'あ'.repeat(200);
    old.send({ videoId: 'k', items: Array.from({ length: 6000 }, (_, i) => ({ id: `c${i}`, text })) });
    pagehide();
    vi.clearAllTimers();
    runtimeId = 'x';
    (await loadSender(storage)).send({ videoId: 'k', items: [{ id: 'next' }] });
    const ids = sends.flatMap((p) => p.items.map((/** @type {any} */ r) => r.id));
    expect(ids.length).toBeGreaterThan(3000);
    expect(ids.slice(-2)).toEqual(['c5999', 'next']);
  });

  it('溜まりが多い間は、置く間隔をあける(配信ページを重くしない)', async () => {
    const storage = tabStorage();
    const setItem = vi.spyOn(storage, 'setItem');
    const s = await loadSender(storage);
    runtimeId = undefined;
    s.send({ videoId: 'k', items: Array.from({ length: 3000 }, (_, i) => ({ id: `c${i}` })) });
    await vi.advanceTimersByTimeAsync(400);
    expect(setItem).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 40; i += 1) {
      s.send({ videoId: 'k', items: [{ id: `n${i}` }] });
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(setItem).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(setItem).toHaveBeenCalledTimes(2);
  });

  it('読み込んだとき、30分より前の控えは片付ける', async () => {
    const storage = tabStorage();
    storage.setItem(chatPendingStorageKey('k'), JSON.stringify({ v: 1, key: 'k', savedAt: NOW - CHAT_PENDING_MAX_AGE_MS - 1, rows: [row('x', NOW - CHAT_PENDING_MAX_AGE_MS - 1)] }));
    storage.setItem('other_site_key', 'そのまま');
    await loadSender(storage);
    expect([...storage.m.keys()]).toEqual(['other_site_key']);
  });
});
