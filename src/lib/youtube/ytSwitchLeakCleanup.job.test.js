import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runSwitchLeakCleanupJob } from './ytSwitchLeakCleanup.js';

const JOB = { key: 'yt_cleanup_switch_leak_T', target: 'T', prev: 'P' };

/** @param {Record<string, any[]>} rowsByVideo */
function fakeDeps(rowsByVideo) {
  /** @type {Record<string, unknown>} */
  const store = {};
  /** @type {string[]} */
  const calls = [];
  const deps = {
    get: vi.fn(async (/** @type {string} */ k) => ({ [k]: store[k] })),
    set: vi.fn(async (/** @type {Record<string, unknown>} */ o) => {
      calls.push(`set:${Object.keys(o).join(',')}`);
      Object.assign(store, o);
    }),
    readComments: vi.fn(async (/** @type {string} */ vid) => (rowsByVideo[vid] || []).slice()),
    deleteByPks: vi.fn(async (/** @type {string} */ vid, /** @type {string[]} */ pks) => {
      calls.push(`delete:${pks.join(',')}`);
      rowsByVideo[vid] = (rowsByVideo[vid] || []).filter((r) => !pks.includes(r.pk));
      return rowsByVideo[vid].length;
    }),
    onTotal: vi.fn(async () => {}),
    now: () => 1234
  };
  return { deps, store, calls };
}

describe('runSwitchLeakCleanupJob(一回きりの片付けが、裏方が起きるたびに走り直さない)', () => {
  it('記録が無い PC: 印を付けて、次からは記録を読みに行かない', async () => {
    const { deps, store } = fakeDeps({});
    await runSwitchLeakCleanupJob(JOB, deps);
    expect(store[JOB.key]).toBeTruthy();
    deps.readComments.mockClear();
    expect(await runSwitchLeakCleanupJob(JOB, deps)).toBe('done');
    expect(deps.readComments).not.toHaveBeenCalled();
  });

  it('片方の配信だけ記録がある PC: 消さずに印を付ける(あとから両方を記録しても、そのコメントは消さない)', async () => {
    const rows = { T: [{ pk: 'T::1', channelId: 'UCa', recordedAt: 1000 }] };
    const { deps, store } = fakeDeps(rows);
    await runSwitchLeakCleanupJob(JOB, deps);
    expect(deps.deleteByPks).not.toHaveBeenCalled();
    expect(store[JOB.key]).toBeTruthy();
    // 後から前の配信も記録した(入口で混ざらないので、最初の数秒のコメントは本物)
    /** @type {any} */ (rows).P = [{ pk: 'P::1', channelId: 'UCa', recordedAt: 10 }];
    expect(await runSwitchLeakCleanupJob(JOB, deps)).toBe('done');
    expect(deps.deleteByPks).not.toHaveBeenCalled();
    expect(rows.T).toHaveLength(1);
  });

  it('両方の記録がある PC: 混ざった分を消す前に控えを残し、印を付ける', async () => {
    const rows = {
      T: [
        { pk: 'T::1', channelId: 'UCmiku', recordedAt: 1000 },
        { pk: 'T::2', channelId: 'UCdaigo', recordedAt: 90000 }
      ],
      P: [{ pk: 'P::1', channelId: 'UCmiku', recordedAt: 10 }]
    };
    const { deps, store, calls } = fakeDeps(rows);
    expect(await runSwitchLeakCleanupJob(JOB, deps)).toBe('cleaned');
    expect(calls.indexOf(`set:${JOB.key}_removed`)).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf(`set:${JOB.key}_removed`)).toBeLessThan(calls.indexOf('delete:T::1'));
    expect(/** @type {any} */ (store[`${JOB.key}_removed`]).rows.map((/** @type {any} */ r) => r.pk)).toEqual(['T::1']);
    expect(rows.T.map((r) => r.pk)).toEqual(['T::2']);
    expect(deps.onTotal).toHaveBeenCalledWith('T', 1);
    expect(store[JOB.key]).toEqual({ at: 1234, removed: 1, total: 1 });
  });

  it('読めなかったときは印を付けない(次に起きたときにもう一度)', async () => {
    const { deps, store } = fakeDeps({});
    deps.readComments.mockRejectedValueOnce(new Error('idb'));
    await expect(runSwitchLeakCleanupJob(JOB, deps)).rejects.toThrow('idb');
    expect(store[JOB.key]).toBeUndefined();
  });

  it('裏方はこの関数で片付ける(記録が無いと印を付けずに抜ける写しを戻さない)', () => {
    const src = readFileSync(new URL('../../../extension-youtube/src/background-entry.js', import.meta.url), 'utf8');
    const body = src.slice(src.indexOf('async function runSwitchLeakCleanups'), src.indexOf('void runSwitchLeakCleanups();'));
    expect(body).toContain('runSwitchLeakCleanupJob(');
    expect(body).not.toContain('pickSwitchLeakPks(');
  });
});
