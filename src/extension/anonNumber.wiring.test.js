import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAnonNumberWriter } from './anon-number-sw.js';
import {
  listenAnonNumberChanges,
  noteAnonIdsForNumbering,
  resetAnonNumberClientForTest,
  startAnonNumberClient
} from './anonNumberClient.js';
import { lookupAnonNumber, onAnonNumbersChanged, resetAnonNumberRegistryForTest } from '../lib/anonNumberRegistry.js';
import {
  ANON_NUMBER_KEEP_LIVES,
  ANON_NUMBER_NEW_MAX,
  KEY_ANON_NUMBER_INDEX,
  anonLedgerFromBag,
  anonNumberNewStorageKey,
  anonNumberStorageKey
} from '../lib/anonNumberLedger.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(path.join(here, rel), 'utf8');

function fakeStorage() {
  /** @type {Record<string, any>} */
  const data = {};
  const listeners = [];
  const local = {
    data,
    async get(keys) {
      const ks = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of ks) if (k in data) out[k] = structuredClone(data[k]);
      await Promise.resolve();
      return out;
    },
    async set(obj) {
      await Promise.resolve();
      const changes = {};
      for (const [k, v] of Object.entries(obj)) {
        changes[k] = { newValue: structuredClone(v) };
        data[k] = structuredClone(v);
      }
      for (const fn of listeners) fn(changes, 'local');
    },
    async remove(keys) {
      const changes = {};
      for (const k of keys) {
        if (k in data) changes[k] = { oldValue: data[k] };
        delete data[k];
      }
      for (const fn of listeners) fn(changes, 'local');
    }
  };
  return { local, onChanged: { addListener: (fn) => listeners.push(fn) } };
}

describe('匿名番号: SW の書き手', () => {
  it('同時に届いても1人1番号(直列化)', async () => {
    const st = fakeStorage();
    const write = createAnonNumberWriter({ storage: st.local });
    await Promise.all([
      write('lv1', ['a:aaaa1111', 'a:bbbb2222']),
      write('lv1', ['a:bbbb2222', 'a:cccc3333']),
      write('lv1', ['a:dddd4444'])
    ]);
    expect(anonLedgerFromBag(st.local.data, 'lv1').ids).toEqual([
      'a:aaaa1111', 'a:bbbb2222', 'a:cccc3333', 'a:dddd4444'
    ]);
    expect(st.local.data[KEY_ANON_NUMBER_INDEX]).toEqual(['lv1']);
  });

  it('古い放送の台帳は消える(storage を増やし続けない)', async () => {
    const st = fakeStorage();
    const write = createAnonNumberWriter({ storage: st.local });
    for (let i = 1; i <= ANON_NUMBER_KEEP_LIVES + 1; i += 1) await write(`lv${i}`, [`a:id${i}xxxx`]);
    expect(anonNumberNewStorageKey('lv1') in st.local.data).toBe(false);
    expect(anonNumberNewStorageKey('lv2') in st.local.data).toBe(true);
    expect(st.local.data[KEY_ANON_NUMBER_INDEX].length).toBe(ANON_NUMBER_KEEP_LIVES);
  });
});

describe('匿名番号: 1人増えるたびに台帳の全文を書かない', () => {
  const id = (i) => `a:person${String(i).padStart(5, '0')}`;
  const people = (from, to) => Array.from({ length: to - from }, (_, i) => id(from + i));

  beforeEach(() => {
    resetAnonNumberClientForTest();
    resetAnonNumberRegistryForTest();
  });

  it('増えた人だけを小さい鍵へ書き、たまったら台帳へ移す。番号は変わらない', async () => {
    const st = fakeStorage();
    st.local.data[KEY_ANON_NUMBER_INDEX] = ['lv5'];
    st.local.data[anonNumberStorageKey('lv5')] = { v: 1, ids: people(0, 3000) };
    const write = createAnonNumberWriter({ storage: st.local });
    listenAnonNumberChanges({ storage: st });
    await startAnonNumberClient({ storage: st });
    const written = [];
    st.onChanged.addListener((c) => written.push(Object.keys(c)));
    for (let i = 3000; i < 3000 + ANON_NUMBER_NEW_MAX + 5; i += 1) {
      await write('lv5', [id(i), id(i - 1)]);
      expect(lookupAnonNumber(id(i))).toBe(i + 1);
    }
    expect(written.filter((keys) => keys.includes(anonNumberStorageKey('lv5')))).toHaveLength(1);
    expect(st.local.data[anonNumberNewStorageKey('lv5')]).toEqual({ v: 1, at: 3000 + ANON_NUMBER_NEW_MAX, ids: people(3000 + ANON_NUMBER_NEW_MAX, 3005 + ANON_NUMBER_NEW_MAX) });
    expect(anonLedgerFromBag(st.local.data, 'lv5').ids).toEqual(people(0, 3005 + ANON_NUMBER_NEW_MAX));
  });

  it('途中から開いた画面(前の人を知らない)は、台帳から読み直して同じ番号になる', async () => {
    const st = fakeStorage();
    st.local.data[anonNumberStorageKey('lv5')] = { v: 1, ids: people(0, 300) };
    listenAnonNumberChanges({ storage: st });
    await createAnonNumberWriter({ storage: st.local })('lv5', [id(300)]);
    await vi.waitFor(() => expect(lookupAnonNumber(id(300))).toBe(301));
    expect(lookupAnonNumber(id(0))).toBe(1);
  });

  it('番号が付いた人だけを画面へ知らせる', async () => {
    const st = fakeStorage();
    listenAnonNumberChanges({ storage: st });
    const told = [];
    onAnonNumbersChanged((added) => told.push([...added]));
    const write = createAnonNumberWriter({ storage: st.local });
    await write('lv5', [id(1)]);
    await write('lv5', [id(2), id(1)]);
    expect(told).toEqual([[id(1)], [id(2)]]);
  });
});

describe('匿名番号: 画面側(読む係)と watch ページ(送る係)', () => {
  beforeEach(() => {
    resetAnonNumberClientForTest();
    resetAnonNumberRegistryForTest();
  });

  it('送る→SW が書く→画面が番号を引ける', async () => {
    vi.useFakeTimers();
    try {
      const st = fakeStorage();
      const write = createAnonNumberWriter({ storage: st.local });
      const chromeApi = {
        storage: st,
        runtime: { sendMessage: (msg) => write(msg.liveId, msg.ids) }
      };
      listenAnonNumberChanges(chromeApi);
      await startAnonNumberClient(chromeApi);
      noteAnonIdsForNumbering('lv5', [{ userId: 'a:first0001' }, { userId: '12345678' }, { userId: 'a:second002' }], chromeApi);
      noteAnonIdsForNumbering('lv5', [{ userId: 'a:first0001' }, { userId: 'a:third0003' }], chromeApi);
      await vi.advanceTimersByTimeAsync(300);
      await vi.runAllTimersAsync();
      expect(lookupAnonNumber('a:first0001')).toBe(1);
      expect(lookupAnonNumber('a:second002')).toBe(2);
      expect(lookupAnonNumber('a:third0003')).toBe(3);
      expect(lookupAnonNumber('12345678')).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('開いたときに目次の台帳を読み込む', async () => {
    const st = fakeStorage();
    st.local.data[KEY_ANON_NUMBER_INDEX] = ['lv9'];
    st.local.data[anonNumberStorageKey('lv9')] = { v: 1, ids: ['a:aaaa1111', 'a:bbbb2222'] };
    await startAnonNumberClient({ storage: st });
    expect(lookupAnonNumber('a:bbbb2222')).toBe(2);
  });

  it('送れなかった ID は次に見たとき送り直す', async () => {
    vi.useFakeTimers();
    try {
      const calls = [];
      const chromeApi = { runtime: { sendMessage: (m) => { calls.push(m.ids); return Promise.reject(new Error('no sw')); } } };
      noteAnonIdsForNumbering('lv5', [{ userId: 'a:first0001' }], chromeApi);
      await vi.runAllTimersAsync();
      noteAnonIdsForNumbering('lv5', [{ userId: 'a:first0001' }], chromeApi);
      await vi.runAllTimersAsync();
      expect(calls).toEqual([['a:first0001'], ['a:first0001']]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('匿名番号: 配線', () => {
  it('watch ページは保存の口で送る(記録を止めない try の中)', () => {
    const src = read('content-entry.js');
    expect(src).toMatch(/try \{ noteAnonIdsForNumbering\(liveId \|\| '', filtered\); \} catch/);
  });

  it('SW は台帳の書き手を登録する', () => {
    expect(read('backfill-sw-entry.js')).toContain("import './anon-number-sw.js';");
  });

  it('マーケ画面は開いたときに1回だけ読む(onChanged を足さない)', () => {
    const src = read('marketing-export-entry.js');
    expect(src).toContain('void startAnonNumberClient();');
    expect(src).not.toContain('listenAnonNumberChanges');
  });

  it.each(['popup-entry.js', 'comeview-entry.js', 'venue-entry.js', 'content-entry.js'])(
    '%s は台帳を読む係を起動する',
    (f) => {
      expect(read(f)).toContain("import './anonNumberClientBoot.js';");
    }
  );
  it('コメビュは台帳が届いたら、その人の行の名前だけ書き直す(届く前の仮の番号が残らない)', () => {
    const src = readFileSync(new URL('./comeview-entry.js', import.meta.url), 'utf8');
    expect(src).toMatch(/onAnonNumbersChanged\(\(addedIds\) => \{\s*if \(addedIds\.size\) refreshRenderedRowNotes\(addedIds\);/);
    expect(src).toMatch(/if \(onlyUserIds && !onlyUserIds\.has\(/);
  });
});
