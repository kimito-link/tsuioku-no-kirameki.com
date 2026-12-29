// 自動の控え(extension/background.js の runAutoBackupCycle)が、控えを作っている間に届いたコメントを取り落とさないこと。
// 本物の background.js から切り出して動かす。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const bg = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../extension/background.js'), 'utf8').replace(/\r\n/g, '\n');
const STATE = 'nls_auto_backup_state';
const CURSOR = 'nls_auto_backup_cursor';

/** @param {string} name */
function cut(name) {
  const at = bg.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  expect(at, name).toBeGreaterThan(-1);
  return bg.slice(at, bg.indexOf('\n}\n', at) + 2);
}

/**
 * @param {Record<string, any>} store
 * @param {(liveId: string, meta: any) => Promise<any>} backup
 */
function load(store, backup) {
  const chrome = {
    storage: {
      local: {
        get: async (/** @type {string|string[]} */ keys) =>
          Object.fromEntries([keys].flat().filter((k) => k in store).map((k) => [k, structuredClone(store[k])])),
        set: async (/** @type {Record<string, any>} */ items) => void Object.assign(store, structuredClone(items))
      }
    }
  };
  const consts = (bg.match(/^const (?:KEY_(?:AUTO_BACKUP_\w+|LAST_WATCH_URL)|AUTO_BACKUP_PARTIAL_RETRIES) = .*;$/gm) || []).join('\n');
  return new Function(
    'chrome', 'backupLiveCommentsIfNeeded', 'pruneAutoBackupSnapshotsToLives',
    `${consts}\n${cut('normalizeAutoBackupState')}\n${cut('runAutoBackupCycle')}\nreturn runAutoBackupCycle;`
  )(chrome, backup, async () => 0);
}

/** @param {number} commentCount @param {number} updatedAt */
const row = (commentCount, updatedAt, lastBackedUpdatedAt = 0) => ({
  liveId: 'lv1', commentCount, updatedAt, lastCommentAt: updatedAt, watchUrl: '', lastBackupAt: 0, lastBackedUpdatedAt, lastBackupCount: 0
});

/** 本物と同じ決まり(前の控えより新しいときだけ作る)で、何件の控えを作ったかを残す */
function backupInto(/** @type {number[]} */ made, during = async () => {}) {
  return async (/** @type {string} */ liveId, /** @type {any} */ meta) => {
    if (meta.updatedAt <= meta.lastBackedUpdatedAt) return null;
    made.push(meta.commentCount);
    await during();
    return { liveId, backupAt: 9000, backedUpdatedAt: meta.updatedAt, backupCount: meta.commentCount };
  };
}

describe('自動の控えの位置', () => {
  it('書き戻しの直前に視聴ページが書いた件数と時刻を、古い値へ戻さない', async () => {
    /** @type {Record<string, any>} */
    const store = { [STATE]: { lives: { lv1: row(500, 2000) } } };
    /** @type {number[]} */
    const made = [];
    const run = load(store, backupInto(made));
    // 控えのあとの書き込みが届く直前に、視聴ページが最後のコメントを書く
    const page = { lives: { lv1: row(600, 3000) } };
    let wrote = false;
    const target = new Proxy(store, {
      set(t, k, v) {
        if (!wrote) { wrote = true; t[STATE] = structuredClone(page); }
        t[/** @type {string} */ (k)] = v;
        return true;
      }
    });
    await load(target, backupInto(made))();
    expect(store[STATE].lives.lv1).toMatchObject({ commentCount: 600, updatedAt: 3000 });
    await run();
    expect(made).toEqual([500, 600]);
  });

  it('増えていなければ作り直さない。前の版の印が台帳にある配信も作り直さない', async () => {
    const store = { [STATE]: { lives: { lv1: row(500, 2000, 2000) } } };
    /** @type {number[]} */
    const made = [];
    const run = load(store, backupInto(made));
    await run();
    expect(made).toEqual([]);
    store[STATE].lives.lv1 = row(510, 2500, 2000);
    await run();
    await run();
    expect(made).toEqual([510]);
  });

  it('台帳から消えた配信の位置は持ち続けない', async () => {
    const store = {
      [STATE]: { lives: { lv1: row(5, 2000) } },
      [CURSOR]: { lv0: { at: 1, updatedAt: 1, count: 1 } }
    };
    await load(store, backupInto([]))();
    expect(Object.keys(store[CURSOR])).toEqual(['lv1']);
  });

  it('一部しか読めなかった配信は、コメントが増えなくても3回まで読み直し、読めたら済みにする', async () => {
    /** @param {number} failures */
    const readsUntilDone = async (failures) => {
      /** @type {Record<string, any>} */
      const store = { [STATE]: { lives: { lv1: row(6, 2000) } } };
      let reads = 0;
      const run = load(store, async (liveId, meta) => {
        if (meta.updatedAt <= meta.lastBackedUpdatedAt) return null;
        reads += 1;
        const partial = reads <= failures;
        const count = partial ? 3 : 6;
        const keep = !partial || count > meta.lastBackupCount;
        return { liveId, backupAt: keep ? reads : 0, backedUpdatedAt: meta.updatedAt, backupCount: keep ? count : 0, partial };
      });
      for (let i = 0; i < 8; i += 1) await run();
      return { reads, cursor: store[CURSOR].lv1 };
    };
    expect(await readsUntilDone(2)).toEqual({ reads: 3, cursor: { at: 3, updatedAt: 2000, count: 6 } });
    expect(await readsUntilDone(99)).toEqual({ reads: 4, cursor: { at: 1, updatedAt: 2000, count: 3 } });
  });
});
