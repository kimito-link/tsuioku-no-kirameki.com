import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const bg = readFileSync(join(here, '../../extension/background.js'), 'utf8');

/** background.js から関数を 1 つ切り出す */
function cut(name) {
  const start = bg.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const from = bg.lastIndexOf('\n', start) + 1;
  const end = bg.indexOf('\n}\n', start) + 2;
  return bg.slice(from, end);
}

function load() {
  const body = `
    const AUTO_BACKUP_DB_NAME = 'nls_auto_backup_v1';
    const AUTO_BACKUP_DB_STORE = 'snapshots';
    const AUTO_BACKUP_DB_VERSION = 1;
    const AUTO_BACKUP_MAX_PER_LIVE = 24;
    ${cut('isIndexedDbAvailable')}
    ${cut('openAutoBackupDb')}
    ${cut('saveInternalAutoBackup')}
    ${cut('pruneAutoBackupSnapshotsToLives')}
    return { saveInternalAutoBackup, pruneAutoBackupSnapshotsToLives, openAutoBackupDb };`;
  return new Function(body)();
}

async function liveIdsInDb(api) {
  const db = await api.openAutoBackupDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction('snapshots').objectStore('snapshots').getAll();
      req.onsuccess = () => resolve(req.result.map((r) => r.liveId).sort());
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

const snap = (liveId, at) => ({ liveId, exportedAtEpochMs: at, comments: [{ text: 'x' }] });

describe('自動バックアップの控えを、見張っている配信の分だけに保つ', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('見張りの一覧から外れた配信の控えを消し、残る配信の控えは消さない', async () => {
    const api = load();
    await api.saveInternalAutoBackup(snap('lv1', 1));
    await api.saveInternalAutoBackup(snap('lv1', 2));
    await api.saveInternalAutoBackup(snap('lv2', 3));
    await api.saveInternalAutoBackup(snap('lv3', 4));
    const removed = await api.pruneAutoBackupSnapshotsToLives(['lv2', 'lv3']);
    expect(removed).toBe(2);
    expect(await liveIdsInDb(api)).toEqual(['lv2', 'lv3']);
  });

  it('見張りの一覧が空のときは何も消さない(読み損ねで全部消さない)', async () => {
    const api = load();
    await api.saveInternalAutoBackup(snap('lv1', 1));
    await api.saveInternalAutoBackup(snap('lv2', 2));
    expect(await api.pruneAutoBackupSnapshotsToLives([])).toBe(0);
    expect(await liveIdsInDb(api)).toEqual(['lv1', 'lv2']);
  });

  it('5 分ごとのバックアップの終わりに後片付けを呼ぶ', () => {
    const cycle = cut('runAutoBackupCycle');
    expect(cycle).toMatch(/await pruneAutoBackupSnapshotsToLives\(Object\.keys\(freshState\.lives\)\);\s*\}\s*$/);
  });
});
