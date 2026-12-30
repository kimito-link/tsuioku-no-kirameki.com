import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { YT_UNWRITTEN_MAX_ROWS, YT_UNWRITTEN_RETRY_DELAYS_MS, createYtUnwrittenChatRows } from './ytUnwrittenChatRows.js';

// YouTube などのコメントは、画面が送った時点で束を空にする(同じコメントを二度送らない)。裏方が IndexedDB へ
//   書けなかったとき(容量の上限・abort。開き直して1回やり直しても失敗)、以前は裏方も束を捨てていたので、
//   失敗している間のコメントは記録から消えていた。書けるまで手元に持ち、次の束か書き直しで書くことを確かめる。

const quotaError = () => Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
const row = (id) => ({ id, name: 'Christopher-c9h', text: `t-${id}` });

async function freshStore() {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  return import('../../../extension-youtube/src/ytIdbStore.js');
}

/**
 * 裏方の保存の仕事(background-entry.js の YT_CHAT_ITEMS)と同じ並び: 覚えている行を先頭に足し、
 *   書けなければ開き直して1回やり直し、それも失敗したら覚えておく。
 */
function makeSaver(store, held, append) {
  const retry = (videoId) => save(videoId, []);
  async function save(videoId, rows) {
    const all = held.take(videoId).concat(rows);
    try {
      return await append(videoId, all);
    } catch {
      store.resetYtCommentsDb();
      try {
        return await append(videoId, all);
      } catch (err2) {
        held.keep(videoId, all, () => retry(videoId));
        throw err2;
      }
    }
  }
  return save;
}

describe('createYtUnwrittenChatRows', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('覚えた行は次の取り出しで先頭から返り、取り出したらもう覚えていない', () => {
    const h = createYtUnwrittenChatRows();
    h.keep('v', [row('a'), row('b')], () => {});
    expect(h.take('v').map((r) => r.id)).toEqual(['a', 'b']);
    expect(h.take('v')).toEqual([]);
  });

  it('配信ごとに分けて覚える', () => {
    const h = createYtUnwrittenChatRows();
    h.keep('v1', [row('a')], () => {});
    h.keep('v2', [row('b')], () => {});
    expect(h.take('v2').map((r) => r.id)).toEqual(['b']);
    expect(h.size('v1')).toBe(1);
  });

  it('次の束が来なくても書き直しを呼び、失敗が続くと間隔を伸ばす', () => {
    const h = createYtUnwrittenChatRows();
    const retry = vi.fn();
    h.keep('v', [row('a')], retry);
    vi.advanceTimersByTime(YT_UNWRITTEN_RETRY_DELAYS_MS[0] - 1);
    expect(retry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(retry).toHaveBeenCalledTimes(1);
    // 書き直しも失敗(取り出して覚え直す)=2回目の間隔
    h.keep('v', h.take('v'), retry);
    vi.advanceTimersByTime(YT_UNWRITTEN_RETRY_DELAYS_MS[1] - 1);
    expect(retry).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it('取り出した後は予約した書き直しを呼ばない(次の束が先に書いた)', () => {
    const h = createYtUnwrittenChatRows();
    const retry = vi.fn();
    h.keep('v', [row('a')], retry);
    h.take('v');
    vi.advanceTimersByTime(YT_UNWRITTEN_RETRY_DELAYS_MS.at(-1) * 2);
    expect(retry).not.toHaveBeenCalled();
  });

  it('上限を超えたら古い方から外す(裏方のメモリを食い尽くさない)', () => {
    const h = createYtUnwrittenChatRows({ maxRows: 3 });
    h.keep('v', [row('a'), row('b')], () => {});
    h.keep('v', [row('c'), row('d')], () => {});
    expect(h.take('v').map((r) => r.id)).toEqual(['b', 'c', 'd']);
    expect(YT_UNWRITTEN_MAX_ROWS).toBeGreaterThanOrEqual(10_000);
  });
});

describe('記録に書けなかったコメントを捨てない(本物の ytIdbStore・書き込みは容量の上限で断られる)', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  it('失敗している間に届いた束は、書けるようになった次の束と一緒に記録へ入る', async () => {
    const store = await freshStore();
    const held = createYtUnwrittenChatRows();
    let full = true;
    const append = (vid, rows) => (full ? Promise.reject(quotaError()) : store.appendYtStreamCommentsIdb(vid, rows, { rejectOwnedElsewhere: true }));
    const save = makeSaver(store, held, append);

    await expect(save('vidA', [row('a1'), row('a2')])).rejects.toThrow(/quota/);
    full = false;
    const res = await save('vidA', [row('a3')]);
    expect(res.newlyAdded.map((r) => r.id)).toEqual(['a1', 'a2', 'a3']);
    expect((await store.getYtStreamCommentsByVideoId('vidA')).map((r) => r.id)).toEqual(['a1', 'a2', 'a3']);
  });

  it('次の束が来ない(配信の終わり際)ときも、書き直しで記録へ入る', async () => {
    const store = await freshStore();
    const held = createYtUnwrittenChatRows();
    let full = true;
    const append = (vid, rows) => (full ? Promise.reject(quotaError()) : store.appendYtStreamCommentsIdb(vid, rows, { rejectOwnedElsewhere: true }));
    const save = makeSaver(store, held, append);

    await expect(save('vidA', [row('a1')])).rejects.toThrow(/quota/);
    full = false;
    await vi.advanceTimersByTimeAsync(YT_UNWRITTEN_RETRY_DELAYS_MS[0]);
    vi.useRealTimers();
    await vi.waitFor(async () => {
      expect((await store.getYtStreamCommentsByVideoId('vidA')).map((r) => r.id)).toEqual(['a1']);
    });
    expect(held.size('vidA')).toBe(0);
  });

  it('途中まで入った束を書き直しても二重にならない', async () => {
    const store = await freshStore();
    await store.appendYtStreamCommentsIdb('vidA', [row('a1')]);
    const held = createYtUnwrittenChatRows();
    held.keep('vidA', [row('a1'), row('a2')], () => {});
    const res = await makeSaver(store, held, (vid, rows) => store.appendYtStreamCommentsIdb(vid, rows))('vidA', [row('a3')]);
    expect(res.newlyAdded.map((r) => r.id)).toEqual(['a2', 'a3']);
    expect(res.totalCount).toBe(3);
  });
});

describe('配線: 裏方(background-entry.js)は書けなかった束を覚え、次に書くとき先頭に足す', () => {
  const bg = readFileSync(new URL('../../../extension-youtube/src/background-entry.js', import.meta.url), 'utf8');

  it('やり直しも失敗したら束を覚え、書き直しを予約する(以前はここで捨てていた)', () => {
    const at = bg.indexOf('} catch (err2) {');
    expect(at).toBeGreaterThan(0);
    const block = bg.slice(at, bg.indexOf('throw err2;', at));
    expect(block).toMatch(/ytUnwrittenChatRows\.keep\(videoId, enrichedIncoming, \(\) => retryUnwrittenYtChatRows\(videoId\)\)/);
  });

  it('保存の仕事は、記録が ON と分かってから覚えている行を先頭にして束を組む', () => {
    // 書き直し(retryUnwrittenYtChatRows)にも同じ判定があるので、保存の仕事(YT_CHAT_ITEMS)の中だけで順番を見る
    const job = bg.indexOf("if (message.type === 'YT_CHAT_ITEMS') {");
    expect(job).toBeGreaterThan(0);
    const on = bg.indexOf('if (!(await ytRecordingOn())) {', job);
    const start = bg.indexOf('const enrichedIncoming = ytUnwrittenChatRows.take(videoId);', job);
    const loop = bg.indexOf('for (const rawItem of incoming) {', start);
    expect(on).toBeGreaterThan(0);
    expect(start).toBeGreaterThan(on);
    expect(loop).toBeGreaterThan(start);
  });

  it('書き直しも、記録を OFF にしている間は書かず、覚え直す', () => {
    const at = bg.indexOf('function retryUnwrittenYtChatRows(videoId) {');
    expect(at).toBeGreaterThan(0);
    const body = bg.slice(at, bg.indexOf('\n}\n', at));
    const off = body.indexOf('if (!(await ytRecordingOn())) {');
    const write = body.indexOf('appendYtStreamCommentsIdb(');
    expect(off).toBeGreaterThan(0);
    expect(write).toBeGreaterThan(off);
    expect(body.slice(off, write)).toMatch(/ytUnwrittenChatRows\.keep\(videoId, rows, \(\) => retryUnwrittenYtChatRows\(videoId\)\);\s*return;/);
  });

  it('書き直しは保存の列に並び、通ったら帯を消し、失敗したら覚え直す', () => {
    const at = bg.indexOf('function retryUnwrittenYtChatRows(videoId) {');
    expect(at).toBeGreaterThan(0);
    const body = bg.slice(at, bg.indexOf('\n}\n', at));
    expect(body).toMatch(/chatSaveLanes\.live\(/);
    expect(body).toMatch(/ytUnwrittenChatRows\.take\(videoId\)/);
    expect(body).toMatch(/appendYtStreamCommentsIdb\(videoId, rows, \{ rejectOwnedElsewhere: true \}\)/);
    expect(body).toMatch(/noteYtRecordWriteOk\(\)/);
    expect(body).toMatch(/ytUnwrittenChatRows\.keep\(videoId, rows, \(\) => retryUnwrittenYtChatRows\(videoId\)\)/);
    expect(body).toMatch(/noteYtRecordWriteFailed\(err\)/);
  });
});
