import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { listSavedVideoCards, loadInstagrammerProfileForExport, readSavedVideoCardForMarketing, videoCardForExport } from './instagrammerSavedCards.js';
import { computePseudoLvForVideoId } from '../lib/youtube/ytPseudoLv.js';

const A = 'igpost:SampleA01';
const B = 'igpost:SampleB02';
const lid = (k) => computePseudoLvForVideoId(k);
const card = (k, extra = {}) => ({ platform: 'instagram', kind: 'video', videoId: k, pageKey: k, ownerId: 'sample_gram', ownerName: 'サンプル', facts: { likes: 8, commentTotal: 2 }, ...extra });

let db;
async function seed(rows, create = true) {
  if (!create) return;
  db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('yt_kirameki_db', 3);
    req.onupgradeneeded = () => {
      const st = req.result.createObjectStore('comments', { keyPath: 'pk' });
      st.createIndex('by_videoId', 'videoId');
      st.createIndex('by_id', 'id');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction('comments', 'readwrite');
    for (const r of rows) tx.objectStore('comments').put(r);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
const meta = (k, c = card(k), at = 1767000000000) => ({ pk: `vrec:${lid(k)}:__video_card__`, id: '__video_card__', videoId: `vrec:${lid(k)}`, card: c, recordedAt: at });
const comment = (k, i) => ({ pk: `vrec:${lid(k)}:c${i}`, id: `c${i}`, videoId: `vrec:${lid(k)}`, text: 'test' });

function countReads() {
  const reads = [];
  const spy = (proto, names) => {
    for (const name of names) {
      const orig = proto[name];
      if (!orig) continue;
      vi.spyOn(proto, name).mockImplementation(function (...args) {
        const req = orig.apply(this, args);
        req.addEventListener('success', () => {
          const v = req.result;
          if (!v) return;
          if (v && typeof v.continue === 'function' && 'primaryKey' in v) reads.push(v.value);
          else reads.push(v);
        });
        return req;
      });
    }
  };
  spy(IDBObjectStore.prototype, ['get', 'getAll', 'openCursor']);
  spy(IDBIndex.prototype, ['get', 'getAll', 'openCursor']);
  return reads;
}

describe('インスタグラマーの保存カードの読み込み', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    db = null;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    try { db?.close(); } catch { /* no-op */ }
  });

  it('手元にカードがあれば DB を開かない', async () => {
    const open = vi.spyOn(indexedDB, 'open');
    const p = await loadInstagrammerProfileForExport({ videoId: A, at: 10, card: card(A) }, lid(A));
    expect(p.status).toBe('ok');
    expect(p.username).toBe('sample_gram');
    expect(open).not.toHaveBeenCalled();
  });

  it('手元に無ければ、コメントや別の投稿を読まず対象の1件だけ読む', async () => {
    const rows = [meta(A), meta(B, card(B, { ownerId: 'other_gram' }))];
    for (let i = 0; i < 1000; i++) rows.push(comment(i % 2 ? A : B, i));
    await seed(rows);
    const reads = countReads();
    const p = await loadInstagrammerProfileForExport(null, lid(A));
    expect(p.status).toBe('ok');
    expect(p.username).toBe('sample_gram');
    expect(p.postKey).toBe(A);
    expect(reads).toHaveLength(1);
    expect(reads[0].pk).toBe(`vrec:${lid(A)}:__video_card__`);
  });

  it('共有の置き場が別の投稿に替わっていたら、保存した投稿のカードをレポートに使う', async () => {
    const TT = 'ttvid:x/123';
    await seed([
      meta(A, card(A, { title: 'Aの本文', description: 'Aの本文の全部' })),
      meta(TT, { platform: 'tiktok', videoId: TT, title: 'TikTokの題' }),
    ]);
    const latest = { videoId: B, at: 20, card: card(B) };
    expect((await videoCardForExport([null, latest], lid(A)))?.card).toMatchObject({ title: 'Aの本文', description: 'Aの本文の全部' });
    expect((await videoCardForExport([latest], lid(TT)))?.card.title).toBe('TikTokの題');
    expect(await videoCardForExport([latest], lid('igpost:Missing0001'))).toBeNull();
    const open = vi.spyOn(indexedDB, 'open');
    expect(await videoCardForExport([latest], lid(B))).toBe(latest);
    expect(open).not.toHaveBeenCalled();
  });

  it('比較用は Instagram のカードの行だけを読み、コメントの行は読まない', async () => {
    await seed([meta(A), meta(B), comment(A, 1), comment(B, 2), meta('ttvid:x/123', { platform: 'tiktok', videoId: 'ttvid:x/123' })]);
    const reads = countReads();
    const res = await listSavedVideoCards();
    expect(res.status).toBe('ok');
    expect(res.cards.map((c) => c.videoId).sort()).toEqual([A, B]);
    expect(res.cards.every((c) => c.recordKey.startsWith('vrec:lv'))).toBe(true);
    expect(reads.every((r) => r.id === '__video_card__')).toBe(true);
  });

  it('1枚だけ読めない記録があっても、ほかのカードは比べられる', async () => {
    await seed([meta(A), meta(B, card(B, { platform: '' }))]);
    const res = await listSavedVideoCards();
    expect(res).toMatchObject({ status: 'ok', unreadable: 1 });
    expect(res.cards.map((c) => c.videoId)).toEqual([A]);
  });

  it('記録の箱が無ければ作らず、保存なしを返す', async () => {
    const p = await loadInstagrammerProfileForExport(null, lid(A));
    expect(p.status).toBe('missing');
    expect(await indexedDB.databases()).toEqual([]);
    expect(await listSavedVideoCards()).toMatchObject({ status: 'ok', cards: [] });
  });

  it('カードが無いときと、サービスの分からないカードのときを区別する', async () => {
    await seed([meta(B, card(B, { platform: '' }))]);
    expect((await loadInstagrammerProfileForExport(null, lid(A))).status).toBe('missing');
    expect((await loadInstagrammerProfileForExport(null, lid(B))).status).toBe('error');
    expect(await listSavedVideoCards()).toMatchObject({ status: 'ok', cards: [], unreadable: 1 });
  });

  it('開く処理が塞がれたら、時間切れを待たずに失敗として進む', async () => {
    const closed = vi.fn();
    const req = {};
    globalThis.indexedDB = { open: () => { queueMicrotask(() => req.onblocked?.()); return req; } };
    const p = await loadInstagrammerProfileForExport(null, lid(A), { timeoutMs: 60000 });
    expect(p.status).toBe('error');
    req.result = { close: closed };
    req.onsuccess();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('開く処理が返らなければ、時間切れで失敗として進む', async () => {
    globalThis.indexedDB = { open: () => ({}) };
    const p = await loadInstagrammerProfileForExport(null, lid(A), { timeoutMs: 20 });
    expect(p.status).toBe('error');
    expect(await listSavedVideoCards({ timeoutMs: 20 })).toMatchObject({ status: 'error', cards: [] });
  });

  it('読み込みが返らなければ、時間切れで失敗として進む', async () => {
    const abort = vi.fn();
    const close = vi.fn();
    const tx = { objectStore: () => ({ get: () => ({}) }), abort };
    const fake = { objectStoreNames: { contains: () => true }, transaction: () => tx, close };
    globalThis.indexedDB = { open: () => { const req = { result: fake }; queueMicrotask(() => req.onsuccess()); return req; } };
    const res = await Promise.race([
      readSavedVideoCardForMarketing(lid(A), { timeoutMs: 20 }),
      new Promise((r) => setTimeout(() => r('timeout'), 1000)),
    ]);
    expect(res).toEqual({ status: 'error' });
    expect(abort).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('途中で読み込みが止まれば、途中までのカードを返さず失敗にする', async () => {
    await seed([meta(A), meta(B)]);
    const orig = IDBIndex.prototype.openCursor;
    vi.spyOn(IDBIndex.prototype, 'openCursor').mockImplementation(function (...args) {
      const req = orig.apply(this, args);
      let n = 0;
      req.addEventListener('success', () => {
        n += 1;
        if (n === 2) req.transaction.abort();
      });
      return req;
    });
    const origGet = IDBObjectStore.prototype.get;
    vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (...args) {
      const req = origGet.apply(this, args);
      req.addEventListener('success', () => req.transaction.abort());
      return req;
    });
    expect(await listSavedVideoCards()).toMatchObject({ status: 'error', cards: [] });
    expect((await loadInstagrammerProfileForExport(null, lid(A))).status).toBe('error');
  });

  it('レポートの書き出しは、手元のカードと対象 ID を共通の読み込みに渡す', () => {
    const src = readFileSync(new URL('./marketing-export-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('await loadInstagrammerProfileForExport(videoCardWrap, lid,');
    expect(src).not.toMatch(/profileWrap = videoCardWrap \|\| savedCards/);
  });
});
