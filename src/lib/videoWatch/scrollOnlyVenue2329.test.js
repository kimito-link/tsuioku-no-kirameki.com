/** @vitest-environment happy-dom */
// v0.1.2329(りんく「この案で進めて」): 会場はスクロールだけで続きが出る・会場が 80 人で止まらない・
//   ページのスクロールで二重に数えない・何をすれば増えるかをサービスごとに本当のことだけ言う
import { describe, expect, it, vi } from 'vitest';
import { videoRecordedHowTo } from './videoTopStats.js';
import { videoGridEmptyHint, VIDEO_GRID_EMPTY_HINT, VIDEO_GRID_EMPTY_HINT_SHORTS } from '../videoVenueGrid.js';
import { createVideoBoardArchiveHydrator, readVideoArchiveViaRuntime } from './videoBoardArchiveHydrate.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { compactVideoWatchCardForStorage, VIDEO_CARD_STORED_PEOPLE_CAP } from './videoWatchCardStorage.js';
import { videoBoardFromWatchCard } from '../youtube/ytVenueStandaloneVideo.js';
import { createYtCommentFeedPage } from '../youtube/ytCommentFeedPage.js';
import { YT_NEXT_FIRST, YT_NEXT_APPEND, YT_NEXT_LAST, YT_INITIAL_DATA_WITH_COMMENTS } from '../youtube/fixtures/ytNextComments2026-11-30.js';
import { applyPlatformMetricChrome } from '../platform/platformMetricChrome.js';

describe('記録の札の一言(サービスごと)', () => {
  it.each([
    [{ platform: 'youtube' }, null, '待っていると自動で増える'],
    [{ behavior: { platform: 'youtube' }, isShorts: true }, 3, '💬を開くと増える'],
    [{ platform: 'niconico' }, 10, 'ニコニコ動画が返すのはここまでです'],
    [{ platform: 'twitch' }, null, '再生すると増える'],
    [{ platform: 'kick' }, 4, '再生すると増える'],
    [{ platform: 'twitcasting' }, null, '再生すると増える'],
    [{ platform: 'tiktok' }, 0, '待っていると自動で増える'], // v0.1.2375: 一覧の口で読める
    [{ platform: 'abema' }, 5, '読めた分だけ'],
  ])('%j (記録 %s) → %s', (card, rec, want) => {
    expect(videoRecordedHowTo(card, rec)).toBe(want);
  });

  it('空の会場の案内も、何をすれば並ぶかを言う', () => {
    expect(VIDEO_GRID_EMPTY_HINT).toBe('待っていると、コメントを書いた人が自動でここに並びます。');
    // 0.1.2388 までに保存したスクロールの案内も、いまの言い方に直す
    expect(videoGridEmptyHint({ emptyHint: '下へスクロールすると、コメントを書いた人がここに並びます。' })).toBe(VIDEO_GRID_EMPTY_HINT);
    expect(videoGridEmptyHint({ platform: 'youtube' })).toBe(VIDEO_GRID_EMPTY_HINT);
    expect(videoGridEmptyHint({ sourceUrl: 'https://www.youtube.com/shorts/abcdefghijk' })).toBe(VIDEO_GRID_EMPTY_HINT_SHORTS);
    expect(videoGridEmptyHint({ platform: 'twitch' })).toBe('再生すると、チャットを書いた人がここに並びます。');
    expect(videoGridEmptyHint({ platform: 'showroom' })).toBe('この動画のコメントは、まだ読めません。');
    // 0.1.2328 までに保存したカードの案内は、いまの言い方に直す
    expect(videoGridEmptyHint({ emptyHint: 'コメント欄が読み込まれると、ここに書いた人が並びます。' })).toBe(VIDEO_GRID_EMPTY_HINT);
  });
});

describe('会場の席は記録の箱から戻す(80 人で止めない)', () => {
  const N = 118;
  const authors = Array.from({ length: N }, (_, i) => ({ channelId: `UC${String(i).padStart(22, '0')}`, name: `人${i}`, commentCount: 1, commentId: `c${i}`, text: `こんにちは${i}` }));
  const rows = authors.map((a, i) => ({ commentId: `c${i}`, channelId: a.channelId, name: a.name, text: a.text, postedAtMs: 1000 + i }));
  const full = buildYtVideoWatchCardModel({ videoId: 'qDrbNNuRuHI', viewCount: 100, videoAuthors: authors, videoComments: rows });
  const card = compactVideoWatchCardForStorage(full);
  const wrap = { videoId: 'qDrbNNuRuHI', card };

  it('小さくしたカードだけなら 80 人・箱から戻すと全員', async () => {
    expect(card.rosterInArchive).toBe(true);
    expect(videoBoardFromWatchCard(card).rows.length).toBe(VIDEO_CARD_STORED_PEOPLE_CAP);
    const readArchive = vi.fn(async () => rows);
    const hydrate = createVideoBoardArchiveHydrator({ readArchive });
    const board = await hydrate(wrap, videoBoardFromWatchCard);
    expect(board.rows.length).toBe(N);
    expect(board.contentKind).toBe('video');
    // 同じ中身なら箱を読み直さない(低スペック機)
    await hydrate(wrap, videoBoardFromWatchCard);
    expect(readArchive).toHaveBeenCalledTimes(1);
  });

  it('箱が読めない・少ないときはカードのまま(人数を減らさない)', async () => {
    const none = createVideoBoardArchiveHydrator({ readArchive: async () => null });
    expect((await none(wrap, videoBoardFromWatchCard)).rows.length).toBe(VIDEO_CARD_STORED_PEOPLE_CAP);
    const few = createVideoBoardArchiveHydrator({ readArchive: async () => rows.slice(0, 10) });
    expect((await few(wrap, videoBoardFromWatchCard)).rows.length).toBe(VIDEO_CARD_STORED_PEOPLE_CAP);
  });

  it('拡張の中の読み口は YT_READ_VIDEO_COMMENT_ARCHIVE', async () => {
    const sendMessage = vi.fn((msg, cb) => cb({ ok: true, rows: [{ commentId: 'x' }] }));
    const read = readVideoArchiveViaRuntime({ runtime: { sendMessage } });
    expect(await read('vc:yt:abc')).toEqual([{ commentId: 'x' }]);
    expect(sendMessage.mock.calls[0][0]).toEqual({ type: 'YT_READ_VIDEO_COMMENT_ARCHIVE', key: 'vc:yt:abc' });
    expect(await readVideoArchiveViaRuntime(null)('k')).toBeNull();
  });
});

describe('ページのスクロールで二重に数えない', () => {
  const VID = 'UC_qla6FQwM';
  /** @param {any[]} responses */
  const rig = (responses) => {
    /** @type {any[]} */ const calls = [];
    /** @type {any[]} */ const posts = [];
    /** @type {(() => void)[]} */ const timers = [];
    let t = 1_000_000;
    const feed = createYtCommentFeedPage({
      fetchFn: async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => responses.shift() }; },
      getVideoId: () => VID,
      getInitialData: () => YT_INITIAL_DATA_WITH_COMMENTS,
      getContext: () => ({ client: { clientName: 'WEB' } }),
      post: (m) => posts.push(m),
      setTimeoutFn: (fn) => { timers.push(fn); return timers.length; },
      clearTimeoutFn: () => {},
      now: () => t,
    });
    return { feed, calls, posts, timers, tick: (/** @type {number} */ ms) => { t += ms; }, flush: () => new Promise((r) => setTimeout(r, 0)) };
  };

  it('同じページを YouTube が読み直しても、読んだ数は増えない', () => {
    const { feed } = rig([]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    expect(feed.snapshot().loaded).toBe(3);
  });

  it('会場が先に読んだあと、ページのスクロールが読み直しただけなら、続きを1ページ読む', async () => {
    const { feed, calls, timers, tick, flush } = rig([YT_NEXT_APPEND, YT_NEXT_LAST]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal(`more:${VID}`); // 会場で 1 ページ読んだ
    await flush();
    expect(calls).toHaveLength(1);
    expect(feed.snapshot().loaded).toBe(6);
    // ページを普通にスクロール: YouTube 自身が 2 ページ目(読んだことがある)を読む
    tick(5000);
    feed.onNextResponse(YT_NEXT_APPEND, '', VID);
    expect(feed.snapshot().loaded).toBe(6);
    expect(timers).toHaveLength(1);
    timers.shift()?.();
    await flush();
    expect(calls).toHaveLength(2);
    expect(JSON.parse(calls[1].init.body).continuation).toBe('TOKEN-PAGE-3');
    expect(feed.snapshot().loaded).toBe(7);
    // 続けて届いても、間をあける(連打しない)
    feed.onNextResponse(YT_NEXT_APPEND, '', VID);
    expect(timers).toHaveLength(0);
  });

  it('会場で読む前(ページが自分で読んでいる)は、何も送らない', () => {
    const { feed, calls, timers } = rig([]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    expect(calls).toHaveLength(0);
    expect(timers).toHaveLength(0);
  });
});

describe('動画のページの「同時視聴者数」は「再生数」に', () => {
  it('YouTube で出ている数が再生数と同じなら、見出しは再生数・単位は回', () => {
    document.body.innerHTML = '<div id="watchConcurrentCard"><img class="nl-live-stat-icon"><div class="nl-live-stat-label">同時視聴者数</div><div id="watchConcurrentEst">18,668</div><div id="watchConcurrentSub"></div></div>';
    applyPlatformMetricChrome(document, { platform: 'youtube', facts: { viewCount: 18668 } });
    expect(document.querySelector('.nl-live-stat-label')?.textContent).toBe('再生回数');
    expect(document.querySelector('#watchConcurrentSub')?.textContent).toBe('回');
    expect(document.documentElement.dataset.nlVideoPage).toBe('1');
  });
  it('ライブ(人数が再生数と違う)はそのまま', () => {
    document.body.innerHTML = '<div id="watchConcurrentCard"><div class="nl-live-stat-label">同時視聴者数</div><div id="watchConcurrentEst">120</div><div id="watchConcurrentSub"></div></div>';
    applyPlatformMetricChrome(document, { platform: 'youtube', facts: { viewers: 120, viewCount: null, contentKind: 'live' } });
    expect(document.querySelector('.nl-live-stat-label')?.textContent).toBe('同時視聴者数');
    expect(document.documentElement.dataset.nlVideoPage).toBeUndefined();
  });
});

describe('空の ticker(動画のページ)', () => {
  it('動画のページの印があれば「コメント欄まで下へスクロールしてね」、ライブは「コメントが来ると、ここに出ます」', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(`${process.cwd()}/src/extension/popup-entry.js`, 'utf8');
    expect(src).toContain("document.documentElement.dataset.nlVideoPage === '1' ? 'コメント欄まで下へスクロールしてね' :");
    expect(src).toContain("const TICKER_EMPTY_TEXT = 'コメントが来ると、ここに出ます';");
  });
});

describe('mix の曲送りの直後(りんく PC 実測)', () => {
  it('前の曲の印・画面のときは、画面に残った数を同時視聴者数にしない', async () => {
    const { readFileSync } = await import('node:fs');
    const cs = readFileSync(`${process.cwd()}/extension-youtube/src/content-chat-entry.js`, 'utf8');
    expect(cs).toContain('if (kindIsStale || domIsOther) viewersForKind = null;');
    expect(cs).not.toContain('!kindVid && !ytWatchDomIsFor');
  });

  it('同じタブがカードを書き続けられる(別の窓が前でも)・横の欄は同じタブの動画の形を保つ', async () => {
    const { readFileSync } = await import('node:fs');
    const bg = readFileSync(`${process.cwd()}/extension-youtube/src/background-entry.js`, 'utf8');
    expect(bg).toMatch(/senderTabId === videoCardOwnerTabId && sender\?\.tab\?\.active === true/);
    expect(bg).toMatch(/if \(ownsCard \|\| await senderIsFrontVideoTab\(sender\)\)/);
    const paint = readFileSync(`${process.cwd()}/src/extension/viewerBehaviorBoardPaint.js`, 'utf8');
    expect(paint).toMatch(/ytVideoHold\.tabId === pageTabId/);
    expect(paint).toMatch(/now - ytVideoHold\.at < 20_000 && !ytLiveNow/);
  });
});

describe('記録の箱の読み直しは控えめに(低スペック機)', () => {
  it('箱が名簿より少なくても、読み直すのは 4 秒あけて 1 回だけ', async () => {
    const authors = Array.from({ length: 100 }, (_, i) => ({ channelId: `UC${String(i).padStart(22, '0')}`, name: `人${i}`, commentCount: 1, commentId: `c${i}`, text: `t${i}` }));
    const rows = authors.map((a, i) => ({ commentId: `c${i}`, channelId: a.channelId, name: a.name, text: a.text, postedAtMs: 1000 + i }));
    const card = compactVideoWatchCardForStorage(buildYtVideoWatchCardModel({ videoId: 'qDrbNNuRuHI', viewCount: 1, videoAuthors: authors, videoComments: rows }));
    const wrap = { videoId: 'qDrbNNuRuHI', card: { ...card, rosterCount: 500 } };
    let t = 0;
    const readArchive = vi.fn(async () => rows);
    const hydrate = createVideoBoardArchiveHydrator({ readArchive, now: () => t });
    for (let i = 0; i < 10; i += 1) { await hydrate(wrap, videoBoardFromWatchCard); t += 5000; }
    expect(readArchive).toHaveBeenCalledTimes(2);
    expect((await hydrate(wrap, videoBoardFromWatchCard)).rows.length).toBe(100);
  });
});

describe('カードが変わらないまま、保存だけが進んだとき', () => {
  const people = (n) => Array.from({ length: n }, (_, i) => ({ commentId: `c${i}`, channelId: `UC${String(i).padStart(22, '0')}`, name: `人${i}`, text: `t${i}`, postedAtMs: 1000 + i }));
  const setup = () => {
    const authors = people(178).map((r) => ({ ...r, commentCount: 1 }));
    const wrap = { videoId: 'qDrbNNuRuHI', card: compactVideoWatchCardForStorage(buildYtVideoWatchCardModel({ videoId: 'qDrbNNuRuHI', viewCount: 1, videoAuthors: authors, videoComments: people(178) })) };
    const box = { saved: 178, t: 0 };
    const readArchive = vi.fn(async () => people(box.saved));
    const countArchive = vi.fn(async () => box.saved);
    const hydrate = createVideoBoardArchiveHydrator({ readArchive, countArchive, now: () => box.t });
    const ask = async () => { const b = await hydrate(wrap, videoBoardFromWatchCard); box.t += 5000; return b.rows.length; };
    return { box, readArchive, countArchive, ask };
  };

  it('保存が 178 人から 918 人へ増えたら、会場も 918 人になる', async () => {
    const { box, readArchive, ask } = setup();
    expect(await ask()).toBe(178);
    box.saved = 918;
    let n = 0;
    for (let i = 0; i < 5; i += 1) n = await ask();
    expect(n).toBe(918);
    expect(readArchive).toHaveBeenCalledTimes(2);
  });

  it('保存が増えていなければ読み直さず、件数を数えるのも 10 秒に 1 回まで', async () => {
    const { readArchive, countArchive, ask } = setup();
    for (let i = 0; i < 20; i += 1) await ask();
    expect(readArchive).toHaveBeenCalledTimes(1);
    expect(countArchive.mock.calls.length).toBeLessThanOrEqual(10);
  });
});

describe('v0.1.2376: 横の欄は、次の描き直しが始まった後に届いた箱の返事も捨てない', () => {
  const rowsOf = (n) => ({ rows: Array.from({ length: n }, (_, i) => ({ id: `u${i}` })) });
  it('古い描き直しの返事(300 人)は描かないが控えに入り、次の描き直しはそれを塗る', async () => {
    const { createVideoRosterKeeper, videoRosterArchiveReply } = await import('./videoBoardArchiveHydrate.js');
    const keeper = createVideoRosterKeeper();
    expect(videoRosterArchiveReply({ keeper, key: 'vc:sm1', hydrated: rowsOf(230), held: null, stale: false })?.rows.length).toBe(230);
    expect(videoRosterArchiveReply({ keeper, key: 'vc:sm1', hydrated: rowsOf(300), held: null, stale: true })).toBe(null);
    const held = keeper.peek('vc:sm1');
    expect(held?.rows).toBe(300);
    // 次の描き直しの返事が少なくても(書き途中)、減らさない・同じ控えなので塗り直さない
    expect(videoRosterArchiveReply({ keeper, key: 'vc:sm1', hydrated: rowsOf(120), held, stale: false })).toBe(null);
    expect(keeper.peek('vc:sm1')?.rows).toBe(300);
  });
  it('横の欄の読み口は、描き直しが変わっても返事を捨てずに控えへ渡す', async () => {
    const { readFileSync } = await import('node:fs');
    const paint = readFileSync(`${process.cwd()}/src/extension/viewerBehaviorBoardPaint.js`, 'utf8');
    expect(paint).not.toMatch(/currentSequence\(\) !== args\.sequence\) return;/);
    expect(paint).toMatch(/videoRosterArchiveReply\(\{/);
  });
});
