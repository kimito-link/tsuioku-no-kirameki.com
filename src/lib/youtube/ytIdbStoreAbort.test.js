import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';

// 2026-12-15 「100年後も安全」: 書き込みのまとまり(transaction)が最後の確定で止められる(ディスクの空き不足・容量の上限=
//   QuotaExceededError)と、ブラウザは abort だけを出し error は出さない。ytIdbStore は error しか見ていなかったので、
//   コメントの記録の約束(Promise)が永久に返らず、裏方の「1回だけやり直す」も「失敗の記録」も動かないまま、
//   記録が黙って止まっていた。abort でも必ず失敗として返すことを確かめる。

async function freshStore() {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  return import('../../../extension-youtube/src/ytIdbStore.js');
}

const row = (id) => ({ id, name: 'Christopher-c9h', text: `t-${id}` });

/** 約束が 1 秒で返らなければ「返らなかった」で落とす(直す前はここで止まっていた) */
function settleWithin(p, ms = 1000) {
  return Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error('never_settled')), ms))]);
}

/** 「返らなかった」ではなく、止められた失敗(AbortError や容量の上限)として返ったか */
async function expectAborted(p) {
  const err = await settleWithin(p).then(
    () => null,
    (e) => e,
  );
  expect(err).toBeTruthy();
  expect(String(err?.message)).not.toBe('never_settled');
  expect(`${err?.name || ''} ${err?.message || ''}`).toMatch(/abort/i);
}

const realCount = IDBIndex.prototype.count;
let abortNextCount = false;

/**
 * 次の count(まとまりの最後の読み)が終わった直後に、まとまりを止める。
 *   そのときは待っている読み書きが1つも無いので、最後の確定で止められた(QuotaExceededError)のと同じく abort だけが出る。
 */
function armCommitAbort() {
  abortNextCount = true;
}

describe('ytIdbStore: 最後の確定で止められたまとまり', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    abortNextCount = false;
    IDBIndex.prototype.count = function patchedCount(...args) {
      const req = realCount.apply(this, args);
      if (abortNextCount) {
        abortNextCount = false;
        req.addEventListener('success', () => req.transaction.abort());
      }
      return req;
    };
  });
  afterEach(() => {
    IDBIndex.prototype.count = realCount;
  });

  it('記録の追加は永久に待たずに失敗を返す(やり直しと失敗の記録が動けるように)', async () => {
    const s = await freshStore();
    armCommitAbort();
    await expectAborted(s.appendYtStreamCommentsIdb('vidA', [row('a1'), row('a2')]));
  });

  it('止められた分は入らず、同じつながりで次の追加はいつもどおり入る', async () => {
    const s = await freshStore();
    armCommitAbort();
    await expectAborted(s.appendYtStreamCommentsIdb('vidA', [row('a1')]));
    const res = await settleWithin(s.appendYtStreamCommentsIdb('vidA', [row('a1'), row('a2')]));
    expect(res.newlyAdded.map((r) => r.id)).toEqual(['a1', 'a2']);
    expect(res.totalCount).toBe(2);
  });

  it('切り替えの片付け(pk を指定して消す)も永久に待たない', async () => {
    const s = await freshStore();
    await s.appendYtStreamCommentsIdb('vidA', [row('a1'), row('a2')]);
    armCommitAbort();
    await expectAborted(s.deleteYtCommentsByPks('vidA', ['vidA::a1']));
    expect((await s.getYtStreamCommentsByVideoId('vidA')).map((r) => r.id)).toEqual(['a1', 'a2']);
  });

  it('完了を待つまとまりは、どれも abort を失敗として受ける(書き足したまとまりで抜けない)', () => {
    const src = readFileSync(new URL('../../../extension-youtube/src/ytIdbStore.js', import.meta.url), 'utf8');
    const completes = src.match(/\btx2?\.oncomplete\s*=/g) || [];
    const aborts = src.match(/\btx2?\.onabort\s*=/g) || [];
    expect(completes.length).toBeGreaterThan(0);
    expect(aborts.length).toBe(completes.length);
  });
});
