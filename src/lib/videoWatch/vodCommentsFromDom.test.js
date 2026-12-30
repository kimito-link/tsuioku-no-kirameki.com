import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { readVodWatchDom, countTwitchVodPageSignals, twitchVodSupportHintsFromText } from './vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel, vodVideoWatchCardHeadHtml } from './videoWatchCard.js';

/** 既存 tcPageInfo.test.js と同じ実測コメント一覧の形（2026-11-16） */
const TC_MOVIE_COMMENTS = `<div class="tw-comment-history">
<div class="tw-comment-history-item" data-comment-id="33994278190">
  <div class="tw-comment-history-item__content"><div class="tw-comment-history-item__content__text"> もう依存やん </div></div>
  <div class="tw-comment-history-item__info"><div class="tw-comment-history-item__info__user">
    <a href="/___a01desu"><img src="https://imagegw02.twitcasting.tv/image3s/pbs.twimg.com/profile_images/2108300423996256256/IXlWsKzf_bigger.jpg" class="tw-comment-history-item__user__icon"></a>
    <div class="tw-comment-history-item__details"><div class="tw-comment-history-item__details__user">
      <a class="tw-comment-history-item__details__user-link" href="/___a01desu"> ﾆｼ </a></div></div></div>
    <div><time datetime="Mon, 16 Nov 2026 18:46:03 +0900">2026/11/16 18:46</time></div>
  </div>
</div>
<div class="tw-comment-history-item" data-comment-id="33994154292">
  <div class="tw-comment-history-item__content"><div class="tw-comment-history-item__content__text"> なんでキャス </div></div>
  <div class="tw-comment-history-item__info"><div class="tw-comment-history-item__info__user">
    <a href="/c:tw1"><img src="//s01.twitcasting.tv/img/twitcas_guest1_64.jpg" class="tw-comment-history-item__user__icon"></a>
    <div class="tw-comment-history-item__details"><div class="tw-comment-history-item__details__user">
      <a class="tw-comment-history-item__details__user-link" href="/c:tw1"> 匿名コメント </a></div></div></div>
  </div>
</div>
</div>`;

function docOf(html) {
  const win = new Window();
  win.document.documentElement.innerHTML = `<head></head><body>${html}</body>`;
  return win.document;
}

describe('VOD ページの DOM から題とコメント投稿者を読む', () => {
  it('Twitch の公式プロフィール人数を読み、共通の動画配信者カードへ渡す', () => {
    const doc = docOf('<span data-a-target="followers-count">1,234 followers</span>');
    const read = readVodWatchDom(doc, { platform: 'twitch', ownerId: 'channel' });
    const card = buildVodVideoWatchCardModel({
      platform: 'twitch',
      pageKey: 'video-1',
      ownerId: 'channel',
      ownerName: 'Channel',
      broadcasterCount: read.broadcasterCount,
    });
    expect(read.broadcasterCount).toMatchObject({ count: 1234, rounded: false });
    expect(vodVideoWatchCardHeadHtml(card)).toContain('フォロワー 1,234');
  });

  it('ツイキャス録画は公式プロフィールのサポーター数を共有カードへ渡す', () => {
    const doc = docOf('<ul class="tw-user-nav-stat"><li>サポーター 1,234</li></ul>');
    const read = readVodWatchDom(doc, { platform: 'twitcasting', ownerId: 'channel' });
    const card = buildVodVideoWatchCardModel({
      platform: 'twitcasting',
      pageKey: 'movie-1',
      ownerId: 'channel',
      ownerName: 'Channel',
      broadcasterCount: read.broadcasterCount,
    });
    expect(read.broadcasterCount).toMatchObject({ count: 1234, noun: 'サポーター' });
    expect(vodVideoWatchCardHeadHtml(card)).toContain('サポーター 1,234');
  });

  it('ツイキャスは、既に描かれているコメント一覧（実測の形）から投稿者を読む', () => {
    const doc = docOf(
      `<meta property="og:title" content="Romi の録画">` +
      `<div id="comment-list-app" data-broadcaster-name="Romi" data-broadcaster-screen-name="romi_lele" data-broadcaster-profile-image="https://imagegw02.twitcasting.tv/image3s/pbs.twimg.com/a.jpg" data-movie-id="843382496"></div>` +
      TC_MOVIE_COMMENTS,
    );
    const read = readVodWatchDom(doc, { platform: 'twitcasting', ownerId: 'romi_lele' });
    expect(read.title).toBe('Romi の録画');
    expect(read.ownerName).toBe('Romi');
    expect(read.ownerIconUrl).toBe('https://imagegw02.twitcasting.tv/image3s/pbs.twimg.com/a.jpg');
    expect(read.commentsVerified).toBe(true);
    expect(read.authors.map((a) => a.id).sort()).toEqual(['tc:___a01desu', 'tc:c:tw1']);
    expect(read.authors.find((a) => a.id === 'tc:___a01desu')?.name).toContain('ﾆｼ');
  });

  it('ツイキャスの録画ページ初回 HTML のようにコメント欄が空なら、投稿者は 0 人', () => {
    const doc = docOf(
      `<meta property="og:title" content="Romi (@Romi_lele) 's Live - Twitcast">` +
      `<div id="comment-container"><div id="comment-root"></div><div id="comment-list-app" data-movie-id="843382496" data-broadcaster-name="Romi" data-account-type="not_logged_in"></div></div>`,
    );
    const read = readVodWatchDom(doc, { platform: 'twitcasting', ownerId: 'romi_lele' });
    expect(read.authors).toEqual([]);
    expect(read.commentsFound).toBe(false);
  });

  it('ABEMA の公開 JSON-LD から題を読み、コメントは無い', () => {
    const doc = docOf(
      `<script type="application/ld+json">${JSON.stringify({
        '@type': 'VideoObject',
        name: '異世界食堂２ - 第1話 「チーズケーキ」',
        '@id': 'https://abema.tv/video/episode/194-25_s2_p1',
      })}</script>`,
    );
    const read = readVodWatchDom(doc, { platform: 'abema' });
    expect(read.title).toContain('異世界食堂');
    expect(read.authors).toEqual([]);
    expect(read.commentsVerified).toBe(false);
  });

  it('Twitch / Kick の初回 HTML にコメントが無ければ投稿者は 0 人（未確認）', () => {
    const twitch = readVodWatchDom(docOf('<title>Twitch</title>'), { platform: 'twitch' });
    const kick = readVodWatchDom(docOf('<meta property="og:title" content="xQc VOD on KICK">'), { platform: 'kick' });
    expect(twitch.authors).toEqual([]);
    expect(kick.title).toContain('xQc VOD');
    expect(kick.authors).toEqual([]);
  });
});

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
describe('実測の録画 DOM（2026-11-26・未ログイン）から投稿者を読む (0.1.2239)', () => {
  it('Twitch 録画の再生チャット .vod-message から投稿者を読む。顔画像は無い', () => {
    const html = readFileSync(join(FIX, 'twitch-vod-2940252213-replay-chat.slim.html'), 'utf8');
    const read = readVodWatchDom(docOf(html), { platform: 'twitch' });
    expect(read.commentsFound).toBe(true);
    expect(read.commentsVerified).toBe(true);
    expect(read.authors).toHaveLength(1);
    expect(read.authors[0].id).toBe('tw:minto_vtuber');
    expect(read.authors[0].name).toContain('みんみんついっち');
    // 2026-12-22: 2 行目(0:04 の受け取り行)は 0:03 のまとめ贈り(10 件)の内訳なので数えない(twitchVodMassGift.test.js)
    expect(read.authors[0].commentCount).toBe(1);
    expect(read.authors[0].avatarUrl).toBe('');
    expect(read.authors[0].giftCount).toBe(10);
    expect(read.authors[0].comments?.every((c) => c.paid && c.giftName === 'サブスクギフト')).toBe(true);
    const sig = countTwitchVodPageSignals(docOf(html));
    expect(sig).toMatchObject({ faces: 1, texts: 1, replies: 0, likes: 0, gifts: 10 });
    expect(sig.authorKeys).toEqual(['tw:minto_vtuber']);
  });

  it('ツイキャス録画プレイヤーの .tw-comment-item から投稿者と顔と新しい順を読む', () => {
    const html = readFileSync(join(FIX, 'twitcasting-movie-843232645-comment-items.slim.html'), 'utf8');
    const read = readVodWatchDom(docOf(html), { platform: 'twitcasting', ownerId: 'c:yuucho311' });
    expect(read.commentsFound).toBe(true);
    expect(read.commentsVerified).toBe(true);
    expect(read.authors.map((a) => a.id)).toEqual(['tc:aqua2207', 'tc:coke_x1', 'tc:c:tw3']);
    expect(read.authors[0].name).toBe('Aqua');
    expect(read.authors[0].postedAtMs).toBe(Date.parse('2026-11-22T10:07:38+09:00'));
    expect(read.authors[0].avatarUrl).toMatch(/^https:\/\/imagegw02\.twitcasting\.tv\//);
    expect(read.authors.find((a) => a.id === 'tc:c:tw3')?.name).toContain('匿名コメント');
    expect(read.authors[0].postedAtMs).toBeGreaterThan(read.authors[1].postedAtMs);
  });

  it('Kick の録画 HTML にチャット投稿者が無ければ 0 人のまま', () => {
    const read = readVodWatchDom(docOf('<title>SirGime VOD on KICK</title>'), { platform: 'kick' });
    expect(read.authors).toEqual([]);
    expect(read.commentsFound).toBe(false);
  });
});

describe('Twitch 録画チャットのギフト材料と返信 (0.1.2280)', () => {
  it('システム行の英文からギフトサブの件数を拾う。ただの会話は空', () => {
    expect(twitchVodSupportHintsFromText("alice is gifting 10 Tier 1 Subs to bob's community!")).toEqual({ giftCount: 10 });
    expect(twitchVodSupportHintsFromText('alice gifted a Tier 1 sub to pcrjm!')).toEqual({ giftCount: 1 });
    expect(twitchVodSupportHintsFromText('alice subscribed at Tier 1.')).toEqual({ subMonths: 1 });
    expect(twitchVodSupportHintsFromText('Cheer100 nice')).toEqual({});
    expect(twitchVodSupportHintsFromText('hello there')).toEqual({});
  });

  it('返信ヘッダと Cheer の本文を、画面件数とコメントの形に載せる', () => {
    const html = `
      <div class="vod-message">
        <div class="vod-message__header"><p>0:10</p></div>
        <span class="chat-author__display-name" data-a-user="bob" data-a-target="chat-message-username">Bob</span>
        <div data-a-target="chat-line-message-reply">Replying to @alice</div>
        <div class="video-chat__message"><span class="text-fragment" data-a-target="chat-message-text">thanks</span></div>
      </div>
      <div class="vod-message">
        <div class="vod-message__header"><p>0:11</p></div>
        <span class="chat-author__display-name" data-a-user="cara" data-a-target="chat-message-username">Cara</span>
        <div class="video-chat__message"><span class="text-fragment" data-a-target="chat-message-text">Cheer100 おめ</span></div>
      </div>`;
    const read = readVodWatchDom(docOf(html), { platform: 'twitch' });
    expect(read.authors).toHaveLength(2);
    const bob = read.authors.find((a) => a.id === 'tw:bob');
    const cara = read.authors.find((a) => a.id === 'tw:cara');
    expect(bob?.comments?.[0]?.replyToName).toBe('alice');
    expect(cara?.comments?.[0]?.paid).toBe(true);
    expect(cara?.comments?.[0]?.giftName).toBe('ビッツ');
    expect(cara?.comments?.[0]?.amount).toBe(100);
    expect(countTwitchVodPageSignals(docOf(html))).toMatchObject({ faces: 2, texts: 2, replies: 1, likes: 0, gifts: 1 });
  });
});

describe('ツイキャス録画: ページ自身の一覧をたどって読めたコメントを足す(0.1.2331)', () => {
  const p = (n) => ({ id: `u${n}`, name: `ユーザー${n}`, screenName: `u${n}`, profileImage: '' });
  const r = (id, n) => ({ type: 'comment', id, message: `本文${id}`, createdAt: 1_700_000_000_000 + id * 1000, author: p(n) });
  const page = { platform: 'twitcasting', ownerId: 'c:yuucho311', videoId: '843584323' };
  it('公式のコメント欄が空でも、読めた一覧から「記録」の人と本文ができる', () => {
    const doc = docOf('<div id="comment-list-app" data-cnum="7666"><div class="tw-comment-list-view"></div></div>');
    const none = readVodWatchDom(doc, page);
    expect(none.authors.length).toBe(0);
    const got = readVodWatchDom(doc, page, { tcRows: [r(9, 1), r(8, 2), r(7, 1), r(6, 3)] });
    expect(got.authors.length).toBe(3);
    expect(got.commentsFound).toBe(true);
    const u1 = got.authors.find((a) => a.id === 'tc:u1');
    expect(u1?.commentCount).toBe(2);
    expect(u1?.comments?.[0]?.text).toBe('本文9');
  });
  it('tcRows を渡さない呼び方(従来)は何も変わらない', () => {
    const doc = docOf('<div></div>');
    expect(readVodWatchDom(doc, page).authors).toEqual([]);
  });
});

describe('録画の持ち主をページから読む(2026-12-07 PC 実測の形)', () => {
  it('Twitch: .channel-info-content の顔リンクから ID・名前・顔。題はタブの題から', () => {
    const doc = docOf(`<html><head><title>列車版raft ワンオペサバイバル - Twitch</title><meta property="og:title" content="Twitch"></head><body>
      <nav><a href="/obormentv"><img src="https://static-cdn.jtvnw.net/x/side.png"></a> おぼです (obormentv)</nav>
      <div class="channel-info-content"><a href="/obormentv"><img alt="おぼ" src="https://static-cdn.jtvnw.net/jtv_user_pictures/a-profile_image-70x70.png"></a>
      <a href="/obormentv"><h1 class="tw-title">おぼです</h1></a></div></body></html>`);
    const r = readVodWatchDom(doc, { platform: 'twitch', videoId: '2951576029', ownerId: '' });
    expect(r.title).toBe('列車版raft ワンオペサバイバル');
    expect(r.ownerName).toBe('おぼです');
    expect(r.ownerId).toBe('obormentv');
    expect(/** @type {any} */ (r).ownerIconUrl).toBe('https://static-cdn.jtvnw.net/jtv_user_pictures/a-profile_image-70x70.png');
  });

  it('Kick: JSON-LD の Person から名前、/<チャンネル> の顔、og:title の末尾は外す', () => {
    const doc = docOf(`<html><head><meta property="og:title" content="与沢翼さん - abzou VOD on KICK">
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Person","@id":"https://kick.com/abzou#person","name":"abzou"}]}</script></head><body>
      <a href="/daasuu"><img src="https://files.kick.com/images/user/2/other.webp"></a>
      <a href="/abzou"><img alt="abzou" src="https://files.kick.com/images/user/86860872/profile_image/conversion/a-medium.webp"></a></body></html>`);
    const r = readVodWatchDom(doc, { platform: 'kick', videoId: 'v1', ownerId: 'abzou' });
    expect(r.title).toBe('与沢翼さん');
    expect(r.ownerName).toBe('abzou');
    expect(/** @type {any} */ (r).ownerIconUrl).toBe('https://files.kick.com/images/user/86860872/profile_image/conversion/a-medium.webp');
  });

  it('Twitch で置き場所が無ければ持ち主は空(横の一覧のリンクを拾わない)', () => {
    const doc = docOf(`<html><head><title>題 - Twitch</title></head><body><nav><a href="/someone"><img src="https://static-cdn.jtvnw.net/x.png"></a></nav></body></html>`);
    const r = readVodWatchDom(doc, { platform: 'twitch', videoId: '1', ownerId: '' });
    expect(r.ownerName).toBe('');
    expect(r.ownerId).toBeUndefined();
  });
});

describe('一覧からページの中で録画へ移ったとき(ページの頭が前のページのまま)', () => {
  /** @param {string} href @param {string} head @param {string} [body] */
  const pageOf = (href, head, body = '') => {
    const win = new Window({ url: href });
    win.document.documentElement.innerHTML = `<head>${head}</head><body>${body}</body>`;
    return /** @type {any} */ (win.document);
  };
  const list = 'https://abema.tv/video/genre/news';
  const episode = 'https://abema.tv/video/episode/89-78_s10_p305';
  const tab = '<title>わたしらしく、生きる - テレメンタリー2026 - 本編 (ニュース) | 無料動画・見逃し配信を見るなら | ABEMA</title>';
  const head = (/** @type {string} */ url, /** @type {string} */ title) =>
    `${tab}<meta property="og:url" content="${url}"><meta property="og:title" content="${title}"><meta name="description" content="${title}の説明">`;

  it('ABEMA: 前のページの題と説明を使わず、タブの題を使う', () => {
    const r = readVodWatchDom(pageOf(episode, head(list, 'ニュース | 無料動画')), { platform: 'abema', loadedHref: list });
    expect(r.title).toBe('わたしらしく、生きる - テレメンタリー2026');
    expect(r.description).toBeUndefined();
  });

  it.each([
    ['台湾総統「平和守るには実力必要」 - 最新の国際ニュース【随時更新】 (ニュース)', '台湾総統「平和守るには実力必要」 - 最新の国際ニュース【随時更新】'],
    ['#1：絶叫！最果ての沼地 - 世界の果てに、くるま置いてきた - season3 (バラエティ)', '#1：絶叫！最果ての沼地 - 世界の果てに、くるま置いてきた - season3'],
  ])('ABEMA: 頭が消えたページでも、つながった h1 を使わずタブの題を読む(%s)', (title, shown) => {
    const doc = pageOf(episode, `<title>${title} | 無料動画・見逃し配信を見るなら | ABEMA</title>`, '<h1><span>話の題</span><span>番組名</span></h1>');
    expect(readVodWatchDom(doc, { platform: 'abema', loadedHref: 'https://abema.tv/' }).title).toBe(shown);
  });

  it('ABEMA: 直接開いても、ページの中で移っても、題は同じ並びになる', () => {
    const ld = `<script type="application/ld+json">${JSON.stringify({ '@type': 'VideoObject', name: 'テレメンタリー2026 - わたしらしく、生きる' })}</script>`;
    const direct = readVodWatchDom(pageOf(episode, tab + ld), { platform: 'abema', loadedHref: episode }).title;
    const moved = readVodWatchDom(pageOf(episode, tab), { platform: 'abema', loadedHref: list }).title;
    expect([direct, moved]).toEqual(Array(2).fill('わたしらしく、生きる - テレメンタリー2026'));
  });

  it('頭がこの録画のものなら今までどおり頭から読む', () => {
    const doc = pageOf(episode, head(episode, 'この録画の題'));
    expect(readVodWatchDom(doc, { platform: 'abema', loadedHref: list }).title).toBe('この録画の題');
    expect(readVodWatchDom(doc, { platform: 'abema', loadedHref: `${episode}?a=1` }).title).toBe('この録画の題');
  });

  it('録画から別の録画へ移ったら、前の録画の JSON-LD(題・再生数・説明)を使わない', () => {
    const ld = { '@type': 'VideoObject', name: '前の録画', description: '前の説明', interactionStatistic: { interactionType: 'WatchAction', userInteractionCount: 99 } };
    const doc = pageOf('https://www.twitch.tv/videos/222', `<title>次の録画 - Twitch</title><meta property="og:url" content="https://www.twitch.tv/videos/111?lang=ja"><script type="application/ld+json">${JSON.stringify(ld)}</script>`);
    const r = readVodWatchDom(doc, { platform: 'twitch', loadedHref: 'https://www.twitch.tv/videos/111' });
    expect(r).toMatchObject({ title: '次の録画', viewCount: null });
    expect(r.description).toBeUndefined();
  });
});

describe('ABEMA の見逃しの再生数', () => {
  it('題のすぐ下の「○万視聴」を読む。一覧に並ぶ別の回の数は拾わない', () => {
    const w = new Window();
    const other = '<span class="com-contentlist-ContentlistEpisodeItemViewCount">5 万視聴</span>';
    w.document.body.innerHTML = `${other}<p class="com-video-EpisodeTitleBlock__supplement"><span class="com-video-EpisodeTitleBlock__supplement-item">無料</span><span class="com-video-EpisodeTitleBlock__supplement-item">92.8 万視聴</span></p>`;
    expect(readVodWatchDom(/** @type {any} */ (w.document), { platform: 'abema' }).viewCount).toBe(928_000);
    w.document.body.innerHTML = other;
    expect(readVodWatchDom(/** @type {any} */ (w.document), { platform: 'abema' }).viewCount).toBe(null);
  });
});
