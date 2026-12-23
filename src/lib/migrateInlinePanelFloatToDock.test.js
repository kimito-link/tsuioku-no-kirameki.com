import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED,
  KEY_INLINE_PANEL_PLACEMENT,
  KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT,
  INLINE_PANEL_PLACEMENT_DOCK_BOTTOM,
  INLINE_PANEL_PLACEMENT_FLOATING
} from './storageKeys.js';
import { migrateFloatingInlinePanelToDockOnce } from './migrateInlinePanelFloatToDock.js';

describe('migrateFloatingInlinePanelToDockOnce', () => {
  it('floating なら dock_bottom にしフラグを立てる', async () => {
    const sets = [];
    const storage = {
      async get(keys) {
        expect(keys).toContain(KEY_INLINE_PANEL_PLACEMENT);
        return {
          [KEY_INLINE_PANEL_PLACEMENT]: INLINE_PANEL_PLACEMENT_FLOATING,
          [KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED]: undefined
        };
      },
      async set(o) {
        sets.push(o);
      }
    };
    const r = await migrateFloatingInlinePanelToDockOnce(storage);
    expect(r.changed).toBe(true);
    expect(sets).toHaveLength(1);
    expect(sets[0][KEY_INLINE_PANEL_PLACEMENT]).toBe(
      INLINE_PANEL_PLACEMENT_DOCK_BOTTOM
    );
    expect(sets[0][KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED]).toBe(true);
  });

  it('既に移行済みなら何もしない', async () => {
    let setCalls = 0;
    const storage = {
      async get() {
        return {
          [KEY_INLINE_PANEL_PLACEMENT]: INLINE_PANEL_PLACEMENT_FLOATING,
          [KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED]: true
        };
      },
      async set() {
        setCalls += 1;
      }
    };
    const r = await migrateFloatingInlinePanelToDockOnce(storage);
    expect(r.changed).toBe(false);
    expect(setCalls).toBe(0);
  });

  it('floating 以外は触らない', async () => {
    let setCalls = 0;
    const storage = {
      async get() {
        return {
          [KEY_INLINE_PANEL_PLACEMENT]: 'below',
          [KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED]: undefined
        };
      },
      async set() {
        setCalls += 1;
      }
    };
    const r = await migrateFloatingInlinePanelToDockOnce(storage);
    expect(r.changed).toBe(false);
    expect(setCalls).toBe(0);
  });
});

/**
 * get/set だけの chrome.storage.local 互換。get は持っているキーだけ返す。
 * @param {Record<string, unknown>} initial
 */
function memoryStorage(initial) {
  const store = { ...initial };
  /** @type {Record<string, unknown>[]} */
  const sets = [];
  return {
    store,
    sets,
    /** @param {string|string[]} keys */
    async get(keys) {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of Array.isArray(keys) ? keys : [keys]) if (k in store) out[k] = store[k];
      return out;
    },
    /** @param {Record<string, unknown>} o */
    async set(o) {
      sets.push(o);
      Object.assign(store, o);
    }
  };
}

/** extension/background.js の裏方側の写し(migrateFloatingPanelToDockProfileOnce)を取り出して、偽の chrome で動かす。 */
function loadSwFloatMigration() {
  const sw = readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const m = sw.match(/async function migrateFloatingPanelToDockProfileOnce\(\) \{\n[\s\S]*?\n\}\n/);
  if (!m) throw new Error('migrateFloatingPanelToDockProfileOnce が background.js に見つからない');
  return /** @type {(chrome: unknown) => () => Promise<void>} */ (
    new Function('chrome', `${m[0]}\nreturn migrateFloatingPanelToDockProfileOnce;`)
  );
}

// popup で「ポップアップ風」を選ぶと、配置と USER_EXPLICIT=true が同時に保存される(inlinePanelPlacementStorage.js)。
//   移行済みの印は floating だった人にしか立たないので、後から floating を選んだ人の bag は下の形になる。
const EXPLICIT_FLOATING_BAG = Object.freeze({
  [KEY_INLINE_PANEL_PLACEMENT]: INLINE_PANEL_PLACEMENT_FLOATING,
  [KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT]: true
});

describe('自分で選んだ「ポップアップ風」を移行が画面下へ戻さない', () => {
  it('content 側: USER_EXPLICIT=true の floating はそのまま・書き込みなし', async () => {
    const storage = memoryStorage(EXPLICIT_FLOATING_BAG);
    const r = await migrateFloatingInlinePanelToDockOnce(storage);
    expect(r.changed).toBe(false);
    expect(storage.store[KEY_INLINE_PANEL_PLACEMENT]).toBe(INLINE_PANEL_PLACEMENT_FLOATING);
    expect(storage.sets).toHaveLength(0);
  });

  it('content 側: 自分で選んでいない旧 floating は従来どおり画面下へ移す', async () => {
    const storage = memoryStorage({
      [KEY_INLINE_PANEL_PLACEMENT]: INLINE_PANEL_PLACEMENT_FLOATING,
      [KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT]: false
    });
    const r = await migrateFloatingInlinePanelToDockOnce(storage);
    expect(r.changed).toBe(true);
    expect(storage.store[KEY_INLINE_PANEL_PLACEMENT]).toBe(INLINE_PANEL_PLACEMENT_DOCK_BOTTOM);
  });

  it('裏方(background.js)側: USER_EXPLICIT=true の floating はブラウザ起動・更新時も戻さない', async () => {
    const storage = memoryStorage(EXPLICIT_FLOATING_BAG);
    const run = loadSwFloatMigration()({ storage: { local: storage } });
    await run();
    expect(storage.store[KEY_INLINE_PANEL_PLACEMENT]).toBe(INLINE_PANEL_PLACEMENT_FLOATING);
    expect(storage.sets).toHaveLength(0);
  });

  it('裏方(background.js)側: 自分で選んでいない旧 floating は従来どおり画面下へ移す', async () => {
    const storage = memoryStorage({ [KEY_INLINE_PANEL_PLACEMENT]: INLINE_PANEL_PLACEMENT_FLOATING });
    const run = loadSwFloatMigration()({ storage: { local: storage } });
    await run();
    expect(storage.store[KEY_INLINE_PANEL_PLACEMENT]).toBe(INLINE_PANEL_PLACEMENT_DOCK_BOTTOM);
    expect(storage.store[KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED]).toBe(true);
  });
});
