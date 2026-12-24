// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import {
  ytChatElementIsDeleted,
  ytIsDeletedRow,
  ytIsHiddenDeletedRow,
  ytRowsWithoutDeleted,
  ytMarkRowDeleted,
  ytDropRowsFromLiveCache,
  ytChatDeletedHintKey,
  ytChatDeletedHintPks,
  ytMergeChatDeletedHint,
  ytChatDeletedHintPeople,
  ytPersonKeyOfRow,
  ytSummaryWithoutDeleted,
  YT_CHAT_DELETED_HINT_MAX,
} from './ytChatDeleted.js';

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

describe('「記録 N 件」の速い数: 読み出しと同じ決まりで印の付いた行を外す(行は読まずに数える)', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('印の付いたふつうの行は数から外し、印の付いたスパチャの行は数に残す', async () => {
    const s = await freshStore();
    await s.appendYtStreamCommentsIdb('vidCnt', [
      { id: 'm1', name: '@a', text: 'こんにちは' },
      { id: 'm2', name: '@b', text: 'ひどい言葉' },
      { id: 'm3', name: '@c', text: '応援', kind: 'superchat', amount: 500, currency: 'JPY' },
    ]);
    /** @type {string[]} */
    const hidden = [];
    expect(await s.markYtStreamCommentsDeletedIdb('vidCnt', ['m2', 'm3'], 1765000000000, hidden)).toBe(2);
    // 数から外れるのはお金の無い行だけ(読み出しと同じ決まり)
    const pks = hidden.map((row) => row.pk);
    expect(pks).toEqual(['vidCnt::m2']);
    expect(await s.countYtStreamComments('vidCnt', pks)).toBe(2);
    expect(await s.countYtStreamComments('vidCnt', pks)).toBe((await s.getYtStreamCommentsByVideoId('vidCnt')).length);
    // 控えに無い・別の配信の・印の無い pk を渡しても引かない(控えは手がかりで、数は記録で確かめる)
    expect(await s.countYtStreamComments('vidCnt', ['vidCnt::m1', 'vidCnt::m3', 'other::m2', 'vidCnt::nope'])).toBe(3);
    // 二重に渡しても1回だけ引く
    expect(await s.countYtStreamComments('vidCnt', ['vidCnt::m2', 'vidCnt::m2'])).toBe(2);
  });

  it('控え(印を付けた行の pk の一覧)は重ねて足し、同じ pk は1つ、上限を超えたら古い方から落とす', () => {
    expect(ytChatDeletedHintKey('vidX')).toBe('yt_chat_deleted_vidX');
    const a = ytMergeChatDeletedHint(undefined, ['v::a', 'v::b'], 10);
    expect(ytChatDeletedHintPks(a)).toEqual(['v::a', 'v::b']);
    const b = ytMergeChatDeletedHint(a, ['v::b', 'v::c'], 20);
    expect(ytChatDeletedHintPks(b)).toEqual(['v::a', 'v::b', 'v::c']);
    expect(b.at).toBe(20);
    const many = Array.from({ length: YT_CHAT_DELETED_HINT_MAX + 5 }, (_, i) => `v::${i}`);
    const c = ytMergeChatDeletedHint(b, many, 30);
    expect(ytChatDeletedHintPks(c).length).toBe(YT_CHAT_DELETED_HINT_MAX);
    expect(ytChatDeletedHintPks(c).at(-1)).toBe(`v::${YT_CHAT_DELETED_HINT_MAX + 4}`);
    expect(ytChatDeletedHintPks(null)).toEqual([]);
    expect(ytChatDeletedHintPks({ pks: ['ok', 3, ''] })).toEqual(['ok']);
  });

  it('控えには消された人の鍵も残す。人の無い古い控えも読める', () => {
    const rows = [{ channelId: 'UCa', name: '@a' }, { name: 'なまえ' }, { channelId: 'UCa' }];
    const hint = ytMergeChatDeletedHint({ pks: ['v::old'], at: 1 }, ['v::a'], 2, rows.map(ytPersonKeyOfRow));
    expect(hint).toEqual({ pks: ['v::old', 'v::a'], people: ['name:なまえ', 'UCa'], at: 2 });
    expect(ytChatDeletedHintPeople({ pks: ['v::old'] })).toEqual([]);
  });

  it('配信のまとめの記録件数から、外した行の分を引く', () => {
    const sum = { videoId: 'v', itemCount: 1205 };
    expect(ytSummaryWithoutDeleted(sum, { pks: Array.from({ length: 16 }, (_, i) => `v::${i}`) })).toEqual({ videoId: 'v', itemCount: 1189 });
    expect(ytSummaryWithoutDeleted(sum, undefined)).toBe(sum);
  });
});

describe('横の欄の控え: 消された知らせが届いたら、もう出している行から外す(全件を読み直さない)', () => {
  const row = (id, extra = {}) => ({ pk: `vidP::${id}`, id, recordedAt: Number(id.slice(1)), ...extra });

  it('知らせの pk の行を控えから外し、番号を進めて並べ直しと集計の数え直しを促す。お金の行は知らせに無いので残る', () => {
    const m1 = row('m1');
    const m2 = row('m2', { text: 'ひどい言葉' });
    const m3 = row('m3', { kind: 'superchat', amount: 500 });
    const cache = {
      byPk: new Map([[m1.pk, m1], [m2.pk, m2], [m3.pk, m3]]),
      ver: 4,
      sorted: [m1, m2, m3],
      sortedVer: 4,
      pending: [m3],
      replaced: false,
      replaceSeq: 1,
    };
    expect(ytDropRowsFromLiveCache(cache, ['vidP::m2'])).toBe(1);
    expect([...cache.byPk.keys()]).toEqual(['vidP::m1', 'vidP::m3']);
    expect(cache.ver).toBe(5);
    expect(cache.replaceSeq).toBe(2);
    // 並べた配列は作り直させる(外した行を出し続けない)
    expect(cache.sorted).toBeUndefined();
    expect(cache.pending).toEqual([]);
  });

  it('控えに無い pk・空の知らせ・控えが無いときは何も変えない', () => {
    const m1 = row('m1');
    const cache = { byPk: new Map([[m1.pk, m1]]), ver: 2, sorted: [m1], sortedVer: 2 };
    expect(ytDropRowsFromLiveCache(cache, ['vidP::zz'])).toBe(0);
    expect(ytDropRowsFromLiveCache(cache, [])).toBe(0);
    expect(cache.ver).toBe(2);
    expect(cache.sorted).toEqual([m1]);
    expect(ytDropRowsFromLiveCache(undefined, ['vidP::m1'])).toBe(0);
  });

  it('お金の無い印の行だけが「外す行」(読み出し・数・横の欄で同じ決まり)', () => {
    expect(ytIsHiddenDeletedRow({ deletedAt: 1 })).toBe(true);
    expect(ytIsHiddenDeletedRow({ deletedAt: 1, amount: 500 })).toBe(false);
    expect(ytIsHiddenDeletedRow({ amount: 0 })).toBe(false);
  });
});
