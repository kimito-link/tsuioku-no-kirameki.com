import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BACKFILL_HEARTBEAT_INDEX_MAX,
  heartbeatKeysDroppedFromIndex,
  mergeHeartbeatLidIndex
} from './backfillHeartbeat.js';

const here = dirname(fileURLToPath(import.meta.url));

const fullIndex = () =>
  Array.from({ length: BACKFILL_HEARTBEAT_INDEX_MAX }, (_, i) => `lv${1000 + i}`);

describe('索引から押し出された配信のハートビートを消す', () => {
  it('上限いっぱいの索引に新しい配信が入ると、いちばん古い配信のキーを返す', () => {
    const prev = fullIndex();
    const next = mergeHeartbeatLidIndex(prev, 'lv9999');
    expect(heartbeatKeysDroppedFromIndex(prev, next)).toEqual(['nls_backfill_hb_lv1000']);
  });

  it('同じ配信を書き直しただけ(並び替え)なら何も返さない', () => {
    const prev = fullIndex();
    const next = mergeHeartbeatLidIndex(prev, 'lv1005');
    expect(heartbeatKeysDroppedFromIndex(prev, next)).toEqual([]);
  });

  it('索引に空きがあるあいだは何も返さない', () => {
    const prev = ['lv1', 'lv2'];
    expect(heartbeatKeysDroppedFromIndex(prev, mergeHeartbeatLidIndex(prev, 'lv3'))).toEqual([]);
  });

  it('索引そのもののキーは返さない', () => {
    const prev = fullIndex();
    const keys = heartbeatKeysDroppedFromIndex(prev, mergeHeartbeatLidIndex(prev, 'lv9999'));
    expect(keys).not.toContain('nls_backfill_hb_lids_v1');
  });

  it('視聴ページは、索引を書き換えたあとに押し出したキーを消す', () => {
    const code = readFileSync(join(here, '../extension/content-entry.js'), 'utf8');
    const at = code.indexOf('setStorageLocalSilent({ [KEY_BACKFILL_HEARTBEAT_INDEX]: next });');
    expect(at).toBeGreaterThan(-1);
    const after = code.slice(at, at + 600);
    expect(after).toMatch(/heartbeatKeysDroppedFromIndex\(prev, next\)/);
    expect(after).toMatch(/chrome\.storage\.local\.remove\(dropped\)/);
  });
});
