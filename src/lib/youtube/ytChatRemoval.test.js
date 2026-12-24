// モデレーターが消したコメント・非表示/タイムアウト/ブロックされた人のコメント(行ごと取り除かれる・is-deleted が付かない)を、
//   記録で印を付けて数・ランキング・💾 HTML・マーケから外す(ytChatRemoval.js・ytIdbStore.markYtStreamCommentsDeletedByChannelIdb)。
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { Window } from 'happy-dom';
import {
  YT_CHAT_REMOVED_EVENT,
  createYtChatAuthorIndex,
  installYtChatRemovalRelay,
  parseYtChatRemovedDetail,
  ytChatAddedAuthors,
  ytChatRemovalsFromActions,
} from './ytChatRemoval.js';
import { createYtEchoAlias, createYtEchoDedupe } from './ytChatEchoDedupe.js';

const FX = JSON.parse(readFileSync(new URL('./fixtures/ytLiveChatRemoveActions.json', import.meta.url), 'utf8'));
const BANNED = 'UCbannedbannedbannedbann';
const FAN = 'UCfanfanfanfanfanfanfanf';

describe('チャット欄の操作から、消されたコメントと人ごとの削除を読む', () => {
  it('removeChatItemAction / markChatItemAsDeletedAction は id、…ByAuthor… は UC… を返す', () => {
    expect(ytChatRemovalsFromActions(FX.removeOne)).toEqual({ ids: ['ChwKGkNKdWZhbjAwMDAx'], channelIds: [] });
    expect(ytChatRemovalsFromActions(FX.markOne)).toEqual({ ids: ['ChwKGkNKdWZhbjAwMDAx'], channelIds: [] });
    expect(ytChatRemovalsFromActions(FX.removeByAuthor)).toEqual({ ids: [], channelIds: [BANNED] });
    expect(ytChatRemovalsFromActions(FX.markByAuthor)).toEqual({ ids: [], channelIds: [BANNED] });
  });

  it('新しいコメント・差し替え(自分のコメントの仮の行→本物の行)は消したことにしない。アーカイブの包みはほどく', () => {
    expect(ytChatRemovalsFromActions(FX.added)).toEqual({ ids: [], channelIds: [] });
    expect(ytChatRemovalsFromActions(FX.replace)).toEqual({ ids: [], channelIds: [] });
    expect(ytChatRemovalsFromActions(FX.replayWrapped).ids).toEqual(['ChwKGkNKdXJlcGxheTAx']);
    expect(ytChatRemovalsFromActions(null)).toEqual({ ids: [], channelIds: [] });
    expect(ytChatRemovalsFromActions([{ removeChatItemByAuthorAction: { externalChannelId: 'not-a-channel' } }])).toEqual({ ids: [], channelIds: [] });
  });

  it('新しいコメントの id と投稿者を覚え、人ごとの削除でその人の id を全部返す(古い方から忘れる)', () => {
    expect(ytChatAddedAuthors(FX.added)).toEqual([
      ['ChwKGkNKdWJhbm5lZDAx', BANNED],
      ['ChwKGkNKdWZhbjAwMDAx', FAN],
      ['ChwKGkNKdWJhbm5lZHBhaWQ', BANNED],
      ['ChwKGkNKdWJhbm5lZDAy', BANNED],
    ]);
    const idx = createYtChatAuthorIndex(3);
    for (const [id, ch] of ytChatAddedAuthors(FX.added)) idx.note(id, ch);
    expect(idx.size).toBe(3);
    expect(idx.idsOf([BANNED])).toEqual(['ChwKGkNKdWJhbm5lZHBhaWQ', 'ChwKGkNKdWJhbm5lZDAy']);
    expect(idx.idsOf([])).toEqual([]);
  });

  it('隔離された世界は JSON の文字だけを読み、形の違う知らせは空にする', () => {
    expect(parseYtChatRemovedDetail(JSON.stringify({ ids: ['a', ' ', 3], channelIds: [BANNED, 'x'] }))).toEqual({ ids: ['a'], channelIds: [BANNED] });
    expect(parseYtChatRemovedDetail({ ids: ['a'] })).toEqual({ ids: [], channelIds: [] });
    expect(parseYtChatRemovedDetail('{')).toEqual({ ids: [], channelIds: [] });
  });
});

function chatPage() {
  const win = new Window({ url: 'https://www.youtube.com/live_chat?continuation=abc' });
  /** @type {any[]} */
  const got = [];
  win.document.addEventListener(YT_CHAT_REMOVED_EVENT, (/** @type {any} */ ev) => got.push(JSON.parse(ev.detail)));
  const fire = (actions) =>
    win.document.body.dispatchEvent(
      new win.CustomEvent('yt-action', { bubbles: true, composed: true, detail: { actionName: 'yt-live-chat-actions', args: [actions] } })
    );
  return { win, got, fire };
}

describe('ページの世界: YouTube 自身の知らせ(yt-action)から読んで、隔離された世界へ渡す', () => {
  it('1件の削除は id を渡す。行が画面から外れただけ(間引き)では何も渡さない', () => {
    const { win, got, fire } = chatPage();
    expect(installYtChatRemovalRelay(win)).toBe(true);
    expect(installYtChatRemovalRelay(win)).toBe(false); // 2回目は付けない
    win.document.body.innerHTML = '<yt-live-chat-text-message-renderer id="ChwKGkNKdWZhbjAwMDAx"></yt-live-chat-text-message-renderer>';
    win.document.body.innerHTML = ''; // 間引き
    expect(got).toEqual([]);
    fire(FX.removeOne);
    expect(got).toEqual([{ ids: ['ChwKGkNKdWZhbjAwMDAx'], channelIds: [] }]);
  });

  it('人ごとの削除は、覚えたその人のコメントと、覚える前から画面にあったその人の行の id を添える(他の人の行は入れない)', () => {
    const { win, got, fire } = chatPage();
    installYtChatRemovalRelay(win);
    win.document.body.innerHTML =
      '<yt-live-chat-text-message-renderer id="ChwKGkNKdWJhbm5lZDAw"></yt-live-chat-text-message-renderer>' +
      '<yt-live-chat-text-message-renderer id="ChwKGkNKdWZhbjAwMDAw"></yt-live-chat-text-message-renderer>';
    const [early, other] = /** @type {any[]} */ ([...win.document.querySelectorAll('yt-live-chat-text-message-renderer')]);
    early.data = { id: 'ChwKGkNKdWJhbm5lZDAw', authorExternalChannelId: BANNED };
    other.rawProps = { data: () => ({ id: 'ChwKGkNKdWZhbjAwMDAw', authorExternalChannelId: FAN }) };
    fire(FX.added);
    expect(got).toEqual([]);
    fire(FX.removeByAuthor);
    expect(got).toHaveLength(1);
    expect(got[0].channelIds).toEqual([BANNED]);
    expect(new Set(got[0].ids)).toEqual(new Set(['ChwKGkNKdWJhbm5lZDAx', 'ChwKGkNKdWJhbm5lZHBhaWQ', 'ChwKGkNKdWJhbm5lZDAy', 'ChwKGkNKdWJhbm5lZDAw']));
  });

  it('チャット欄でないページ・別の知らせでは何もしない', () => {
    const w = new Window({ url: 'https://www.youtube.com/watch?v=abc' });
    expect(installYtChatRemovalRelay(w)).toBe(false);
    const { win, got } = chatPage();
    installYtChatRemovalRelay(win);
    win.document.body.dispatchEvent(new win.CustomEvent('yt-action', { bubbles: true, detail: { actionName: 'yt-other', args: [FX.removeOne] } }));
    expect(got).toEqual([]);
  });
});

describe('自分のコメントの差し替え(仮の行→本物の行)は消したことにしない', () => {
  it('仮の行の id の削除は飛ばし、本物の行の id の削除は記録に残した仮の行の id に読み替える', () => {
    const dd = createYtEchoDedupe();
    const alias = createYtEchoAlias();
    const el = { isConnected: true };
    const temp = { id: 'tmp1', channelId: FAN, text: '自分のコメント', kind: 'text' };
    expect(dd.classify(temp, el, { now: 1000 })).toBe('new');
    const real = { ...temp, id: 'real1' };
    const prev = dd.lastIdFor(real);
    expect(dd.classify(real, el, { now: 1500 })).toBe('echo');
    alias.note(real.id, prev);
    expect(alias.resolve(['tmp1'])).toEqual([]);
    expect(alias.resolve(['real1', 'other', 'other'])).toEqual(['tmp1', 'other']);
  });
});

async function freshStore() {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  return import('../../../extension-youtube/src/ytIdbStore.js');
}

describe('保存の層: 人ごとの削除で、もう記録したその人の行すべてに印を付ける(お金の行は残す)', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('その人のふつうの行は読み出しと速い数から外れ、スパチャと他の人・他の配信の行は残る', async () => {
    const s = await freshStore();
    await s.appendYtStreamCommentsIdb('vidBan', [
      { id: 'b1', channelId: BANNED, name: '@spam', text: '宣伝1' },
      { id: 'f1', channelId: FAN, name: '@fan', text: 'こんばんは' },
      { id: 'b2', channelId: BANNED, name: '@spam', text: '応援', kind: 'superchat', amount: 500, currency: 'JPY' },
      { id: 'b3', channelId: BANNED, name: '@spam', text: '宣伝2' },
    ]);
    await s.appendYtStreamCommentsIdb('vidOther', [{ id: 'b9', channelId: BANNED, name: '@spam', text: '別の配信' }]);
    // 直す前: 印を付ける口が無いので、消された人の行が数えられ続ける
    expect(typeof s.markYtStreamCommentsDeletedByChannelIdb).toBe('function');
    /** @type {string[]} */
    const hidden = [];
    expect(await s.markYtStreamCommentsDeletedByChannelIdb('vidBan', [BANNED], 1765000000000, hidden)).toBe(3);
    expect(hidden.map((row) => row.pk).sort()).toEqual(['vidBan::b1', 'vidBan::b3']);
    expect((await s.getYtStreamCommentsByVideoId('vidBan')).map((r) => r.id)).toEqual(['f1', 'b2']);
    expect(await s.countYtStreamComments('vidBan', hidden.map((row) => row.pk))).toBe(2);
    expect((await s.getYtStreamCommentsByVideoId('vidOther')).map((r) => r.id)).toEqual(['b9']);
    // 行そのものは残る(印だけ)
    expect((await s.getYtCommentsByPks(['vidBan::b1']))[0]).toMatchObject({ text: '宣伝1', deletedAt: 1765000000000 });
    // 2回目は印を付け直さない
    expect(await s.markYtStreamCommentsDeletedByChannelIdb('vidBan', [BANNED], 1765000099999)).toBe(0);
    expect(await s.markYtStreamCommentsDeletedByChannelIdb('vidBan', [], 1)).toBe(0);
  });
});

describe('配線: ページの世界の知らせ → 記録係 → 裏方の印', () => {
  const read = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

  it('ページの世界の束がチャット欄で見張りを付ける', () => {
    expect(read('extension-youtube/src/content-chat-main-entry.js')).toMatch(/installYtChatRemovalRelay\(/);
  });

  it('記録係: 知らせを少し待ってから、差し替えを読み替え、送る束から外し、id と UC… で印を頼む', () => {
    const src = read('extension-youtube/src/content-chat-entry.js');
    expect(src).toMatch(/addEventListener\(YT_CHAT_REMOVED_EVENT/);
    expect(src).toMatch(/parseYtChatRemovedDetail\(ev\?\.detail\)/);
    expect(src).toMatch(/setTimeout\(\(\) => markRemoved\(vid, r\), 3000\)/);
    expect(src).toMatch(/echoAlias\.resolve\(r\.ids\)/);
    expect(src).toMatch(/echoAlias\.note\(parsed\.id, echoPrevId\)/);
    expect(src).toMatch(/type: 'YT_CHAT_DELETED', payload: \{ videoId: vid, ids, channelIds: r\.channelIds \}/);
  });

  it('裏方: UC… の分も同じ列で印を付け、控え(速い数)と画面への知らせに同じ pk を入れる', () => {
    const src = read('extension-youtube/src/background-entry.js');
    const at = src.indexOf("message.type === 'YT_CHAT_DELETED'");
    const block = src.slice(at, at + 2800);
    expect(block).toMatch(/chatSaveLanes\.remove\([\s\S]{0,600}markYtStreamCommentsDeletedByChannelIdb\(vid, channelIds, now, hidden\)/);
    expect(block).toMatch(/ytMergeChatDeletedHint\(bag\?\.\[key\], pks,/);
  });
});
