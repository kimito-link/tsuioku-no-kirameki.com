/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from 'vitest';
import { buildViewerBehaviorBoard, resolveViewerBehaviorAvatarUrl, viewerBehaviorBoardInnerHtml } from '../lib/viewerBehavior.js';
import { hydrateViewerBehaviorLiveLayout, stabilizeLiveLaneOrder, viewerBehaviorRowsToLaneBuckets, LIVE_LANE_ORDER_MEMORY_CAP } from './viewerBehaviorLiveLayout.js';
import { viewerBehaviorGiftBadge } from '../lib/viewerBehavior.js';
import { wireLaneUserDetailOpen } from './popup/wireLaneUserDetailOpen.js';
import { deriveAvatarUrlFromUid } from '../lib/deriveAvatarUrlFromUid.js';

const NOW = Date.parse('2026-11-26T08:40:00+09:00');
const FIRST = Date.parse('2026-11-03T12:00:00+09:00');

describe('配信モードと同じレーンと数字の帯', () => {
  it('タイルは paintStoryUserLaneDomFilled のマスで、似せた自作グリッドは出さない', () => {
    const board = buildViewerBehaviorBoard({
      nowMs: NOW,
      historyReady: true,
      platform: 'youtube',
      viewCount: 12345,
      visiblePeople: [
        { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '花子', commentCount: 2, avatarUrl: 'https://yt3.ggpht.com/hanako.jpg', pending: false },
        { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: '新しい人', commentCount: 1, giftCount: 1, knownAmountJpy: 500, avatarUrl: 'https://yt3.ggpht.com/new.jpg', pending: true, commentAnchor: 'UgxdBBB' },
        { id: '184', name: '匿名', commentCount: 3, pending: true },
        { id: 'anon:9', name: '匿名さん', commentCount: 1, pending: true },
      ],
      historyById: {
        UCaaaaaaaaaaaaaaaaaaaaaa: { name: '花子', commentCount: 12, liveVisits: 3, seenLive: true, firstAt: FIRST, lastAt: NOW },
      },
    });
    const html = viewerBehaviorBoardInnerHtml(board);
    expect(html).not.toContain('nlsb-viewer-behavior__tile');
    expect(html).toContain('data-live-lane-host');
    expect(html).toContain('data-stat-strip-host');
    // 決まり A: ライブには「おへんじ待ち」(旧 未対応)を出さない
    expect(html).not.toContain('未対応');
    expect(html).not.toContain('おへんじ待ち');
    document.body.innerHTML = html;
    hydrateViewerBehaviorLiveLayout(document.body, board, { document });
    const cells = document.querySelectorAll('.nl-story-userlane-cell');
    expect(cells.length).toBeGreaterThanOrEqual(3);
    const imgs = [...document.querySelectorAll('.nl-story-userlane-cell img')];
    expect(imgs.length).toBeGreaterThanOrEqual(2);
    expect(imgs.every((img) => img.getAttribute('loading') === 'lazy')).toBe(true);
    const strip = document.querySelector('.nlsb-stat-strip');
    expect(strip).toBeTruthy();
    expect(strip.textContent).toContain('再生');
    expect(strip.textContent).toContain('12,345');
    expect(strip.textContent).toContain('応援');
    expect(strip.textContent).toContain('ギフト');
    const names = [...cells].map((c) => c.textContent || c.getAttribute('title') || '').join(' ');
    expect(names).toMatch(/花子/);
    expect(names).toMatch(/匿名/);
    expect(document.querySelector('.nlsb-viewer-behavior__tile')).toBeNull();
  });
});


describe('ニコ生の記名ユーザーの顔とクリック', () => {
  it('数値のユーザーIDから、配信モードと同じ公開アイコン URL を付ける', () => {
    const id = '12345678';
    const url = resolveViewerBehaviorAvatarUrl(id, '', 'niconico');
    expect(url).toBe(deriveAvatarUrlFromUid(id));
    expect(url).toContain('/nicoaccount/usericon/s/1234/12345678.jpg');
    const board = buildViewerBehaviorBoard({
      nowMs: NOW,
      historyReady: true,
      platform: 'niconico',
      contentKind: 'live',
      visiblePeople: [{ id, name: 'sigh2525', commentCount: 2 }],
      historyById: { [id]: { name: 'sigh2525', commentCount: 8, liveVisits: 2, seenLive: true, firstAt: FIRST, lastAt: NOW } },
    });
    expect(board.rows[0].avatarUrl).toBe(deriveAvatarUrlFromUid(id));
  });

  it('タイルをクリックすると、下の段と同じ発言一覧の窓を開く', () => {
    const created = [];
    globalThis.chrome = {
      runtime: { getURL: (p) => `chrome-extension://ID/${p}` },
      windows: { create: vi.fn((opts) => { created.push(opts); return Promise.resolve({}); }) },
    };
    const id = '12345678';
    const board = buildViewerBehaviorBoard({
      nowMs: NOW,
      historyReady: true,
      platform: 'niconico',
      contentKind: 'live',
      visiblePeople: [{ id, name: 'sigh2525', commentCount: 2, avatarUrl: deriveAvatarUrlFromUid(id) }],
      historyById: { [id]: { name: 'sigh2525', commentCount: 8, liveVisits: 2, seenLive: true, firstAt: FIRST, lastAt: NOW } },
    });
    document.body.innerHTML = viewerBehaviorBoardInnerHtml(board);
    hydrateViewerBehaviorLiveLayout(document.body, board, { document });
    wireLaneUserDetailOpen(document);
    const tile = document.querySelector('.nl-story-userlane-cell[data-user-key="u:12345678"]');
    expect(tile).toBeTruthy();
    tile.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(created).toHaveLength(1);
    expect(created[0].url).toContain('comeview.html?user=12345678');
    expect(created[0].url).toContain('uname=');
    delete globalThis.chrome;
  });
});

describe('動画のサムネイルはコメント欄の順(YouTube・v0.1.2273)', () => {
  it('YouTube の動画はコメント欄の順。なじみとギフトの印は残る。ライブの並びはなじみ→ギフト→ほかのまま', () => {
    const older = NOW - 3600_000;
    const newer = NOW;
    const people = [
      { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '花子', commentCount: 1, at: older },
      { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: '新しい人', commentCount: 1, giftCount: 1, knownAmountJpy: 500, at: newer },
    ];
    const hist = { UCaaaaaaaaaaaaaaaaaaaaaa: { name: '花子', commentCount: 12, liveVisits: 3, seenLive: true, firstAt: FIRST, lastAt: NOW } };
    const live = buildViewerBehaviorBoard({
      nowMs: NOW, historyReady: true, contentKind: 'live', visiblePeople: people, historyById: hist,
    });
    const liveBuckets = viewerBehaviorRowsToLaneBuckets(live);
    expect(liveBuckets.link[0].title).toBe('花子');
    expect(liveBuckets.gift[0].title).toBe('新しい人');

    const video = buildViewerBehaviorBoard({
      nowMs: NOW, historyReady: true, contentKind: 'video', platform: 'youtube', visiblePeople: people, historyById: hist,
    });
    const videoBuckets = viewerBehaviorRowsToLaneBuckets(video);
    expect(videoBuckets.tanu).toHaveLength(0);
    expect(videoBuckets.gift).toHaveLength(0);
    const order = videoBuckets.link.map((i) => i.title);
    expect(order[0]).toBe('新しい人');
    expect(order[1]).toBe('花子');
    expect(videoBuckets.link[1].meta.idLine).toContain('なじみ');
    // v0.1.2297: YouTube の動画の投げ銭は Super Thanks(札は各サービスの呼び名)
    expect(videoBuckets.link[0].meta.idLine).toContain('Super Thanks');
  });
});

describe('ライブのレーンで一度並んだ顔を動かさない(決まり B・v0.1.2297)', () => {
  const hist = {
    U1: { name: 'なじみ1', commentCount: 5, liveVisits: 2, seenLive: true, firstAt: FIRST, lastAt: NOW },
    U2: { name: 'なじみ2', commentCount: 5, liveVisits: 2, seenLive: true, firstAt: FIRST, lastAt: NOW },
  };
  const board = (people) => buildViewerBehaviorBoard({ nowMs: NOW, historyReady: true, contentKind: 'live', visiblePeople: people, historyById: hist });
  const titles = (list) => list.map((i) => i.title);

  it('コメントが増えても順番は変わらず、新しく来た人はレーンの末尾に足される', () => {
    const memory = { seq: 0, pos: new Map() };
    const b1 = stabilizeLiveLaneOrder(viewerBehaviorRowsToLaneBuckets(board([
      { id: 'U1', name: 'なじみ1', commentCount: 1 },
      { id: 'U2', name: 'なじみ2', commentCount: 1 },
      { id: 'A', name: 'Aさん', commentCount: 1 },
      { id: 'B', name: 'Bさん', commentCount: 1 },
    ])), memory);
    const firstTanu = titles(b1.tanu);
    const firstLink = titles(b1.link);
    // B が何度もコメントすると、元の並び(コメント数の多い順)なら先頭へ上がる
    const b2 = stabilizeLiveLaneOrder(viewerBehaviorRowsToLaneBuckets(board([
      { id: 'U1', name: 'なじみ1', commentCount: 1 },
      { id: 'U2', name: 'なじみ2', commentCount: 9 },
      { id: 'A', name: 'Aさん', commentCount: 1 },
      { id: 'B', name: 'Bさん', commentCount: 9 },
      { id: 'C', name: 'Cさん', commentCount: 1 },
    ])), memory);
    expect(titles(b2.link)).toEqual(firstLink);
    expect(titles(b2.tanu)).toEqual([...firstTanu, 'Cさん']);
  });

  it('途中でギフトを贈った人は、ギフトのレーンの末尾へ移る', () => {
    const memory = { seq: 0, pos: new Map() };
    stabilizeLiveLaneOrder(viewerBehaviorRowsToLaneBuckets(board([
      { id: 'G1', name: '先にギフト', commentCount: 1, giftCount: 1, knownAmountJpy: 100 },
      { id: 'A', name: 'Aさん', commentCount: 1 },
      { id: 'B', name: 'Bさん', commentCount: 1 },
    ])), memory);
    const b2 = stabilizeLiveLaneOrder(viewerBehaviorRowsToLaneBuckets(board([
      { id: 'G1', name: '先にギフト', commentCount: 1, giftCount: 1, knownAmountJpy: 100 },
      { id: 'A', name: 'Aさん', commentCount: 1, giftCount: 1, knownAmountJpy: 10000 },
      { id: 'B', name: 'Bさん', commentCount: 1 },
    ])), memory);
    // 金額が大きくても先頭に割り込まない
    expect(titles(b2.gift)).toEqual(['先にギフト', 'Aさん']);
    expect(titles(b2.tanu)).toEqual(['Bさん']);
  });

  it('匿名の1枚はいつも最後。別の配信に切り替わったら覚えを捨てる', () => {
    const memory = { seq: 0, pos: new Map() };
    const b1 = stabilizeLiveLaneOrder(viewerBehaviorRowsToLaneBuckets(board([
      { id: 'A', name: 'Aさん', commentCount: 1 },
      { id: '184', name: '匿名', commentCount: 3 },
    ])), memory);
    expect(b1.tanu[b1.tanu.length - 1].title).toMatch(/匿名/);
    stabilizeLiveLaneOrder(viewerBehaviorRowsToLaneBuckets(board([
      { id: 'X', name: 'Xさん', commentCount: 1 },
    ])), memory);
    expect([...memory.pos.keys()]).toEqual(['tanu:X']);
  });

  it('覚えは上限で頭打ちになる(長い配信でもメモリが増え続けない)', () => {
    const memory = { seq: 0, pos: new Map() };
    const people = [];
    for (let i = 0; i < LIVE_LANE_ORDER_MEMORY_CAP + 50; i++) people.push({ entry: { userId: `u${i}` }, title: `u${i}` });
    stabilizeLiveLaneOrder({ link: [], gift: [], ad: [], konta: [], tanu: people }, memory);
    expect(memory.pos.size).toBe(LIVE_LANE_ORDER_MEMORY_CAP);
  });

  it('動画のレーンには使わない(動画はコメント欄の順のまま)', () => {
    document.body.innerHTML = '<div data-live-lane-host></div>';
    const video = buildViewerBehaviorBoard({
      nowMs: NOW, historyReady: false, contentKind: 'video', platform: 'twitch',
      visiblePeople: [{ id: 'A', name: 'Aさん', commentCount: 1, at: NOW }],
    });
    expect(() => hydrateViewerBehaviorLiveLayout(document.body, video, { document })).not.toThrow();
  });
});

describe('動画の札の呼び名(各サービス・v0.1.2297)', () => {
  it('サービスごとの呼び名。ABEMA は札なし。表に無いものはギフト', () => {
    expect(viewerBehaviorGiftBadge('youtube')).toBe('Super Thanks');
    expect(viewerBehaviorGiftBadge('twitch')).toBe('Bits');
    expect(viewerBehaviorGiftBadge('kick')).toBe('KICKs');
    expect(viewerBehaviorGiftBadge('twitcasting')).toBe('アイテム');
    expect(viewerBehaviorGiftBadge('whowatch')).toBe('アイテム');
    expect(viewerBehaviorGiftBadge('mixch')).toBe('アイテム');
    expect(viewerBehaviorGiftBadge('showroom')).toBe('ギフト');
    expect(viewerBehaviorGiftBadge('tiktok')).toBe('ギフト');
    expect(viewerBehaviorGiftBadge('abema')).toBe('');
    expect(viewerBehaviorGiftBadge('niconico')).toBe('ギフト');
    expect(viewerBehaviorGiftBadge('')).toBe('ギフト');
  });

  it('ABEMA の動画では札を付けない', () => {
    const video = buildViewerBehaviorBoard({
      nowMs: NOW, historyReady: false, contentKind: 'video', platform: 'abema',
      visiblePeople: [{ id: 'A', name: 'Aさん', commentCount: 1, giftCount: 1, at: NOW }],
    });
    const buckets = viewerBehaviorRowsToLaneBuckets(video);
    expect(buckets.link[0].meta.idLine).not.toContain('ギフト');
  });
});

describe('動画のカードを描き直しても、顔は作り直さない', () => {
  const boardOf = (/** @type {number} */ likes, extra = []) => buildViewerBehaviorBoard({
    nowMs: NOW, historyReady: false, historyById: {}, platform: 'kick', contentKind: 'video',
    visiblePeople: [
      { id: 'kk:@aaa', name: 'aaa', commentCount: 1, comments: [{ id: 'c1', text: 'こんにちは', likeCount: likes }] },
      { id: 'kk:@bbb', name: 'bbb', commentCount: 1, comments: [{ id: 'c2', text: 'やあ' }] },
      ...extra,
    ],
  });
  const paint = (/** @type {HTMLElement} */ host, /** @type {any} */ board) => {
    host.innerHTML = viewerBehaviorBoardInnerHtml(board); // 件数の文字が変わると、カードの HTML は丸ごと入れ替わる
    hydrateViewerBehaviorLiveLayout(host, board, { document });
    return Object.fromEntries([...host.querySelectorAll('.nl-story-userlane-cell')].map((c) => [c.getAttribute('data-user-key'), /** @type {HTMLElement} */ (c)]));
  };

  it('前からいる人の顔は同じ要素のまま。新しい人だけ足し、いいねの数と説明は新しくなる', async () => {
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    const first = paint(host, boardOf(2));
    expect(first['u:kk:@aaa'].textContent).toContain('👍2');
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    const second = paint(host, boardOf(5, [{ id: 'kk:@ccc', name: 'ccc', commentCount: 1, comments: [{ id: 'c3', text: 'どうも' }] }]));
    expect(Object.keys(second)).toHaveLength(3);
    expect(second['u:kk:@aaa']).toBe(first['u:kk:@aaa']);
    expect(second['u:kk:@aaa'].querySelector('img')).toBe(first['u:kk:@aaa'].querySelector('img'));
    expect(second['u:kk:@bbb']).toBe(first['u:kk:@bbb']);
    expect(second['u:kk:@aaa'].querySelectorAll('.nl-story-userlane-reactions')).toHaveLength(1);
    expect(second['u:kk:@aaa'].textContent).toContain('👍5');
    expect(second['u:kk:@aaa'].getAttribute('title')).toContain('いいね 5');
    expect(second['u:kk:@aaa'].getAttribute('title')).not.toContain('いいね 2');
  });
});
