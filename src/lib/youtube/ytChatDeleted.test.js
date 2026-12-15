// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { ytChatElementIsDeleted, ytIsDeletedRow, ytRowsWithoutDeleted, ytMarkRowDeleted } from './ytChatDeleted.js';

// YouTube のチャットで消された(本人の取り消し・モデレーターの削除・投稿者の非表示)コメントは、
//   行の要素に is-deleted が付き、本文(#message)は隠れて #deleted-state に「[メッセージが削除されました]」等が出る。
//   根拠: YouTube の CSS を写した xfgryujk/blivechat の yt-live-chat-text-message-renderer.css
//   (`yt-live-chat-text-message-renderer[is-deleted]:not([show-original]) #message { display: none }`)と、
//   steveseguin/social_stream の sources/youtube.js(is-deleted の付け替えを見て消す)。

function el(html) {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild;
}

describe('ytChatElementIsDeleted(チャット欄の行が消されたか)', () => {
  it('is-deleted が付いた行は消された行', () => {
    const e = el('<yt-live-chat-text-message-renderer id="Ch1" is-deleted=""><span id="author-name">@a</span><span id="message">ひどい言葉</span><span id="deleted-state">[メッセージが削除されました]</span></yt-live-chat-text-message-renderer>');
    expect(ytChatElementIsDeleted(e)).toBe(true);
  });
  it('ふつうの行・壊れた値は消された行ではない', () => {
    const e = el('<yt-live-chat-text-message-renderer id="Ch2"><span id="author-name">@a</span><span id="message">こんにちは</span><span id="deleted-state"></span></yt-live-chat-text-message-renderer>');
    expect(ytChatElementIsDeleted(e)).toBe(false);
    expect(ytChatElementIsDeleted(null)).toBe(false);
    expect(ytChatElementIsDeleted({})).toBe(false);
  });
});

describe('記録の行の「消された」印', () => {
  it('印の無い古い行は今までどおり数える', () => {
    const rows = [{ id: 'a', text: 'x' }, { id: 'b', text: 'y', deletedAt: 0 }];
    expect(ytRowsWithoutDeleted(rows)).toEqual(rows);
    expect(ytIsDeletedRow(rows[0])).toBe(false);
  });
  it('印の付いた行は外す。ただしスパチャなど受け取ったお金のある行は残す', () => {
    const rows = [
      { id: 'a', text: 'x' },
      { id: 'b', text: 'y', deletedAt: 1765000000000 },
      { id: 'c', kind: 'superchat', amount: 500, currency: 'JPY', deletedAt: 1765000000000 },
    ];
    expect(ytRowsWithoutDeleted(rows).map((r) => r.id)).toEqual(['a', 'c']);
    expect(ytIsDeletedRow(rows[1])).toBe(true);
  });
  it('印を付けても本文などは消さない。もう印がある行はそのまま', () => {
    const row = { id: 'b', text: 'y', name: '@a' };
    expect(ytMarkRowDeleted(row, 1765000000000)).toEqual({ ...row, deletedAt: 1765000000000 });
    const marked = { ...row, deletedAt: 1 };
    expect(ytMarkRowDeleted(marked, 2)).toBe(null);
  });
});

async function freshStore() {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  return import('../../../extension-youtube/src/ytIdbStore.js');
}

describe('保存の層: 消されたコメントに印を付け、読み出しから外す(行は消さない)', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('印を付けた行は全件読み・新着読みに出ない。お金のある行は出る。行そのものは残る', async () => {
    const s = await freshStore();
    await s.appendYtStreamCommentsIdb('vidDel', [
      { id: 'm1', name: '@a', text: 'こんにちは' },
      { id: 'm2', name: '@b', text: 'ひどい言葉' },
      { id: 'm3', name: '@c', text: '応援', kind: 'superchat', amount: 500, currency: 'JPY' },
    ]);
    const marked = await s.markYtStreamCommentsDeletedIdb('vidDel', ['m2', 'm3', 'nope'], 1765000000000);
    expect(marked).toBe(2);
    expect((await s.getYtStreamCommentsByVideoId('vidDel')).map((r) => r.id)).toEqual(['m1', 'm3']);
    expect((await s.getYtStreamCommentsSince('vidDel', 0)).map((r) => r.id)).toEqual(['m1', 'm3']);
    const kept = await s.getYtCommentsByPks(['vidDel::m2']);
    expect(kept[0]).toMatchObject({ id: 'm2', text: 'ひどい言葉', deletedAt: 1765000000000 });
    // 2回目は印を付け直さない(最初に見た時刻を残す)
    expect(await s.markYtStreamCommentsDeletedIdb('vidDel', ['m2'], 1765000099999)).toBe(0);
    expect((await s.getYtCommentsByPks(['vidDel::m2']))[0].deletedAt).toBe(1765000000000);
  });
});
