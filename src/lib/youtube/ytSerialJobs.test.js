import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSerialJobs, reportLateJobFailure, YT_LATE_JOB_GRACE_MS, YT_SERIAL_JOB_TIMEOUT_MS } from './ytSerialJobs.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** 25秒かかる(列の時間切れを超える)仕事を走らせ、知らせた失敗を返す @param {() => Promise<any>} job */
async function runLate(job) {
  const failed = vi.fn();
  const run = createSerialJobs();
  const done = run(job).catch((err) => reportLateJobFailure(err, failed));
  await vi.advanceTimersByTimeAsync(YT_SERIAL_JOB_TIMEOUT_MS);
  expect(failed).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(YT_LATE_JOB_GRACE_MS);
  await done;
  return failed;
}
const after = (ms, fn) => new Promise((resolve, reject) => setTimeout(() => { try { resolve(fn()); } catch (e) { reject(e); } }, ms));

describe('時間切れになった保存の見届け', () => {
  it('遅れて書き終わった保存は、失敗と知らせない', async () => {
    expect(await runLate(() => after(25_000, () => 'saved'))).not.toHaveBeenCalled();
  });

  it('遅れて失敗した保存は、その失敗の理由で知らせる', async () => {
    const failed = await runLate(() => after(25_000, () => { throw new Error('idb_append_aborted'); }));
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed.mock.calls[0][0].message).toBe('idb_append_aborted');
  });

  it('待っても終わらない保存は、時間切れとして知らせる', async () => {
    const failed = await runLate(() => new Promise(() => {}));
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed.mock.calls[0][0].message).toBe('job_timeout');
  });

  it('固まった仕事があっても、後ろの仕事は時間切れのあとに走る', async () => {
    const run = createSerialJobs();
    run(() => new Promise(() => {})).catch(() => {});
    const next = run(async () => 'next');
    await vi.advanceTimersByTimeAsync(YT_SERIAL_JOB_TIMEOUT_MS);
    expect(await next).toBe('next');
  });
});

it('配線: 記録係は時間切れの時点では帯を出さず、見届けてから出す', () => {
  const bg = readFileSync(new URL('../../../extension-youtube/src/background-entry.js', import.meta.url), 'utf8');
  expect(bg).toMatch(/void reportLateJobFailure\(err, noteYtRecordWriteFailed\)/);
  expect(bg).not.toMatch(/'job_timeout'\) noteYtRecordWriteFailed/);
});
