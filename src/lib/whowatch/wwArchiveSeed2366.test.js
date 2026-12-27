import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { createWwArchiveCommentSeed, parseWwArchiveComments, wwArchiveCommentsUrl } from './wwArchiveSeed.js';
import { readVodWatchDom } from '../videoWatch/vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel } from '../videoWatch/videoWatchCard.js';
import { exportCommentFromStoredRow } from '../youtube/exportStoredComments.js';

/** 実測(2026-12-04 lives/76720919?last_updated_at=0&limit=500・ログイン不要・終わった配信)の形を縮めたもの。新しい順 */
const user = (id, path, name) => ({ id, user_path: path, name, icon_url: `https://img.whowatch.tv/user_files/${id}/profile_icon/1.jpeg`, user_profile: {} });
const RESP = {
  live: { id: 76720919, live_status: 'FINISHED' },
  updated_at: 1791536456457,
  comments: [
    { id: 6470278078, user: user(11, 'w:taro', 'たろう'), comment_type: 'BY_PUBLIC', message: 'ハァ', posted_at: 1791536456000, not_escaped: false },
    { id: 6470277444, user: user(22, 't:hana', 'はな'), comment_type: 'BY_PUBLIC', message: 'なんだろ', posted_at: 1791536434000 },
    { id: 6470277354, user: user(11, 'w:taro', 'たろう'), comment_type: 'BY_PUBLIC', message: '何？', posted_at: 1791536431000 },
    { id: 6612768816, user: { id: 1004, user_path: 'w:ふわっち運営', name: 'ふわっち運営', user_profile: {} }, comment_type: 'BY_SYSTEM', message: 'コメントで盛り上げましょう', posted_at: 1791523902000 },
    { id: 6470000001, user: user(33, 'w:gift', 'ギフトさん'), comment_type: 'BY_PLAYITEM', message: '<b>ポンボン</b>を3個プレゼントしました (30点)', not_escaped: true, posted_at: 1791530000000, item_count: 3, play_item_pattern: { name: 'ポンボン' } },
  ],
};
const page = { platform: 'whowatch', videoId: '76720919' };
const docOf = () => { const w = new Window(); w.document.documentElement.innerHTML = '<head></head><body><div></div></body>'; return w.document; };

describe('ふわっち配信履歴のコメントを開いたとき 1 回読む(0.1.2366)', () => {
  it('ページ自身と同じ値の名前で頼む(ライブの last_updated_at だと普通のコメントが 200 件で切れる)', () => {
    expect(wwArchiveCommentsUrl('76720919', 0)).toBe('https://api.whowatch.tv/lives/76720919?next_comment_updated_at=0&limit=500');
  });

  it('運営のお知らせは除き、アイテムは点(本文の「(N点)」)と個数つきの記録にする', () => {
    const rows = parseWwArchiveComments(RESP, '76720919');
    expect(rows.map((r) => r.id)).toEqual(['ww-6470278078', 'ww-6470277444', 'ww-6470277354', 'ww-6470000001']);
    expect(rows[3]).toMatchObject({ kind: 'superchat', amount: 30, currency: 'WWPT', giftCount: 3, giftName: 'ポンボン' });
    expect(parseWwArchiveComments({ comments: 'x' }, '1')).toEqual([]);
    expect(parseWwArchiveComments(null, '1')).toEqual([]);
  });

  it('配信履歴 1 本につき 1 回だけ送り、読めたら onProgress を 1 回呼ぶ', async () => {
    const getJson = vi.fn(async () => RESP);
    const onProgress = vi.fn();
    const seed = createWwArchiveCommentSeed({ getJson, onProgress });
    await Promise.all([seed.ensure('76720919'), seed.ensure('76720919')]);
    await seed.ensure('76720919');
    expect(getJson).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenCalledTimes(1);
    expect(seed.rows('76720919')).toHaveLength(4);
  });

  it('下まで送ると続きを頼み、空の返事で終わる。配信者・再生数・公式の件数も同じ返事から取る', async () => {
    const live = { ...RESP.live, title: '題', user: user(9, 'w:owner', '配信する人'), comment_count: 8958 };
    /** @type {string[]} */
    const asked = [];
    const pages = [
      { ...RESP, live, archive_play_count: 110, next_comment_updated_at: 1791530000000 },
      { live, comments: [{ ...RESP.comments[0], id: 5, posted_at: 1791520000000 }], next_comment_updated_at: 1791520000000 },
      { live, comments: [], next_comment_updated_at: 1791520000000 },
    ];
    const seed = createWwArchiveCommentSeed({ getJson: async (url) => { asked.push(url); return pages[asked.length - 1]; } });
    await seed.ensure('76720919');
    expect(await seed.more('76720919')).toBe(true);
    expect(await seed.more('76720919')).toBe(false);
    expect(await seed.more('76720919')).toBe(false);
    expect(asked.map((u) => new URL(u).searchParams.get('next_comment_updated_at'))).toEqual(['0', '1791530000000', '1791520000000']);
    expect(seed.feedState('76720919')).toMatchObject({ loaded: 5, done: true });
    const read = readVodWatchDom(docOf(), page, { wwSeedRows: seed.rows('76720919'), pageInfo: seed.info('76720919'), commentTotal: seed.total('76720919') });
    expect(read).toMatchObject({ ownerName: '配信する人', ownerId: '9', viewCount: 110, facts: { commentTotal: 8958 } });
  });

  it('失敗(形違い含む)のあとは間をあけて 1 回だけ読み直す。別の配信履歴へ移ったら捨てる', async () => {
    let t = 5_000_000;
    const getJson = vi.fn(async () => ({ nope: 1 }));
    const seed = createWwArchiveCommentSeed({ getJson, now: () => t });
    await seed.ensure('5'); await seed.ensure('5');
    expect(getJson).toHaveBeenCalledTimes(1);
    t += 10_000; await seed.ensure('5');
    t += 10_000; await seed.ensure('5');
    expect(getJson).toHaveBeenCalledTimes(2);
    await seed.ensure('abc'); // 数字でなければ送らない
    expect(getJson).toHaveBeenCalledTimes(2);
    const ok = createWwArchiveCommentSeed({ getJson: async () => RESP });
    await ok.ensure('1'); await ok.ensure('2');
    expect(ok.rows('1')).toEqual([]);
  });

  it('種が無ければ今までどおり 0 人・種があれば人ごとに本文つきで並ぶ(新しい順)', () => {
    expect(readVodWatchDom(docOf(), page).authors).toEqual([]);
    const rows = parseWwArchiveComments(RESP, '76720919');
    const read = readVodWatchDom(docOf(), page, { wwSeedRows: rows });
    expect(read.commentsFound).toBe(true);
    expect(read.commentsVerified).toBe(true);
    expect(read.authors.map((a) => a.id).sort()).toEqual(['ww:11', 'ww:22', 'ww:33']);
    const taro = read.authors.find((a) => a.id === 'ww:11');
    expect(taro?.commentCount).toBe(2);
    expect(taro?.name).toBe('たろう');
    expect(taro?.comments?.map((c) => c.text)).toEqual(['ハァ', '何？']);
    expect(taro?.avatarUrl).toMatch(/^https:\/\/img\.whowatch\.tv\//);
    expect(read.authors.find((a) => a.id === 'ww:33')?.comments?.[0]?.paid).toBe(true);
    expect(read.authors[0].id).toBe('ww:11'); // 最後に話した人が先頭
  });

  it('まとめて贈ったアイテムは、レポートの行まで個数を持つ。人の件数は贈った回数のまま', () => {
    const { authors } = readVodWatchDom(docOf(), page, { wwSeedRows: parseWwArchiveComments(RESP, '76720919') });
    expect(authors.find((a) => a.id === 'ww:33')?.giftCount).toBe(1);
    const card = buildVodVideoWatchCardModel({ platform: 'whowatch', videoId: '76720919', videoAuthors: authors });
    const rows = card?.videoRows.map((r, i) => exportCommentFromStoredRow(r, i, 'lv1')) || [];
    expect(rows.find((r) => r.ytGiftName === 'ポンボン')?.ytGiftCount).toBe(3);
    expect(rows.find((r) => r.text === 'ハァ')?.ytGiftCount).toBeUndefined();
  });

  it('入口は新しいタイマー・Observer を作らず、既存の refresh の中で読む', () => {
    const src = readFileSync(new URL('../../extension/vod-video-watch-entry.js', import.meta.url), 'utf8');
    expect(src).toMatch(/wwArchiveSeed\.ensure\(page\.videoId\)/);
    expect(src).toMatch(/wwSeedRows: wwArchiveSeed\.rows\(page\.videoId\)/);
    const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(strip(src)).not.toMatch(/setInterval|setTimeout|MutationObserver/);
    expect(strip(readFileSync(new URL('./wwArchiveSeed.js', import.meta.url), 'utf8'))).not.toMatch(/setInterval|setTimeout|MutationObserver|chrome\./);
  });
});
