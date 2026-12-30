/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { videoTopStatsHtml, videoTopStatsModel, VIDEO_TOP_STATS_ATTR } from './videoTopStats.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { buildVodVideoWatchCardModel } from './videoWatchCard.js';
import { applyPlatformMetricChrome } from '../platform/platformMetricChrome.js';
import { applyMarketingExportGate } from '../marketingExportGate.js';
import { paintViewerBehaviorBoardEl, planViewerBehaviorBoardPaint } from '../../extension/viewerBehaviorBoardPaint.js';

const authors = Array.from({ length: 3 }, (_, i) => ({ channelId: `UC${String(i).padStart(22, 'a')}`, name: `人${i}`, commentCount: 1 }));

describe('終わった配信に、配信中に記録したチャットがあるとき', () => {
  const feed = { loading: false, done: false, loaded: 0 };
  it('コメント欄をまだ読めていなくても、記録したチャットの件数を出す', () => {
    const html = videoTopStatsHtml(buildYtVideoWatchCardModel({ videoId: 'v', chatRecorded: 472, commentFeed: feed }));
    expect(html).toContain('>472<');
    expect(html).toContain('件のチャット');
    expect(html).not.toContain('読み込み中');
    expect(videoTopStatsHtml(buildYtVideoWatchCardModel({ videoId: 'v', chatRecorded: 472, commentFeed: { ...feed, error: 'x' } }))).toContain('止まりました');
  });
  it('コメント欄を読めたら、その件数とチャットの件数を分けて出す', () => {
    const videoComments = [{ id: 'c1', text: 'よかった', handle: '@a', name: '@a' }];
    const html = videoTopStatsHtml(buildYtVideoWatchCardModel({ videoId: 'v', chatRecorded: 472, commentFeed: feed, videoComments }));
    expect(html).toContain('件読んだ');
    expect(html).toContain('チャットの記録 472 件');
  });
  it('記録したチャットが無ければ、今までどおり読み込み中と出す', () => {
    expect(videoTopStatsHtml(buildYtVideoWatchCardModel({ videoId: 'v', commentFeed: feed }))).toContain('読み込み中');
  });
});

describe('動画ページの一番上の数字 (v0.1.2313・ライブの横の欄と同じ形)', () => {
  it('YouTube の通常動画: 記録(読み込んだコメント)・再生数・公式のコメント数・高評価・投稿・長さ', () => {
    const card = buildYtVideoWatchCardModel({
      videoId: 'qDrbNNuRuHI', viewCount: 18668, videoAuthors: authors,
      facts: { commentTotal: 78, likes: 379, publishDate: '2026-11-30T01:00:07-08:00', length: 'PT11M42S' },
    });
    const m = videoTopStatsModel(card);
    expect(m?.recorded).toBe(3);
    expect(m?.views).toBe(18668);
    expect(m?.officialComments).toBe(78);
    expect(m?.chips.map((c) => c.key)).toEqual(['comments', 'likes', 'published', 'length']);
    document.body.innerHTML = videoTopStatsHtml(card);
    const root = document.querySelector(`[${VIDEO_TOP_STATS_ATTR}]`);
    expect(root?.classList.contains('nl-live-stat-cards')).toBe(true);
    const big = [...document.querySelectorAll('.nl-live-stat-card')].map((el) => el.querySelector('.nl-live-stat-label')?.textContent + ':' + el.querySelector('.nl-live-stat-value')?.textContent);
    expect(big).toEqual(['記録:3', '再生数:18,668']);
    expect(document.querySelector('.nl-live-stat-unit')?.textContent).toBe('件読んだ（全78件）');
    expect(document.querySelector('.nl-video-stat-load')?.textContent).toContain('読み込み中…');
    expect(document.querySelector('.nl-video-stat-progress')).toBeTruthy();
    const chips = [...document.querySelectorAll('.nl-official-nico-stats__chip')].map((el) => el.textContent);
    expect(chips).toEqual(['コメント78件', '高評価379', '投稿2026/11/30', '長さ11:42']);
    // ライブの札の id とぶつけない
    expect(document.querySelector('[id]')).toBeNull();
  });

  it('読めていない数は「—」のまま(0 にしない)', () => {
    const card = buildVodVideoWatchCardModel({ videoId: 'twvod:1', platform: 'twitch', viewCount: null, videoAuthors: [] });
    const m = videoTopStatsModel(card);
    expect(m?.recorded).toBeNull();
    expect(m?.views).toBeNull();
    document.body.innerHTML = videoTopStatsHtml(card);
    const vals = [...document.querySelectorAll('.nl-live-stat-value')].map((el) => el.textContent);
    expect(vals).toEqual(['—', '—']);
    expect(document.querySelectorAll('.nl-live-stat-value.is-placeholder').length).toBe(2);
    expect(document.querySelector('.nl-live-stat-sub--official')?.textContent).toBe('再生すると増える');
    expect(document.querySelector('.nl-video-stat-progress')).toBeNull();
  });

  it('札の上の読み込みの状態と同じことを、下でもう一度言わない', () => {
    const sub = (/** @type {object} */ commentFeed) => {
      document.body.innerHTML = videoTopStatsHtml(buildYtVideoWatchCardModel({
        videoId: 'qDrbNNuRuHI', viewCount: 1, videoAuthors: authors, facts: { commentTotal: 3 }, commentFeed,
      }));
      return [document.querySelector('.nl-video-stat-load')?.textContent, document.querySelector('.nl-live-stat-sub--official')];
    };
    expect(sub({ loaded: 3, total: 3, loading: true })).toEqual(['読み込み中… 99%', null]);
    expect(sub({ loaded: 3, total: 3, done: true })).toEqual(['✓ 読み込み完了', null]);
    // 利用者が押さないと増えないときの案内は残す
    document.body.innerHTML = videoTopStatsHtml(buildYtVideoWatchCardModel({ videoId: 'qDrbNNuRuHI', isShorts: true, videoAuthors: [], commentFeed: {} }));
    expect(document.querySelector('.nl-live-stat-sub--official')?.textContent).toBe('💬を開くと増える');
  });

  it('横の欄のカードは、一番上の札に出ている再生数や投稿日をもう一度書かない', () => {
    const card = buildYtVideoWatchCardModel({
      videoId: 'qDrbNNuRuHI', viewCount: 18668, videoAuthors: authors, facts: { commentTotal: 78, publishDate: '2026-11-30T01:00:07-08:00' },
    });
    const { html } = planViewerBehaviorBoardPaint({ url: 'https://www.youtube.com/watch?v=qDrbNNuRuHI', ytCard: { videoId: 'qDrbNNuRuHI', card } });
    expect(html.split('18,668').length - 1).toBe(1);
    expect(html.split('2026/11/30').length - 1).toBe(1);
  });

  it('レポートのボタンは、一番上の札のコメント数で「0件」を見分ける', () => {
    for (const [commentTotal, title] of [[0, /0/], [78, /まだ横の欄に出ていません/]]) {
      const card = buildYtVideoWatchCardModel({ videoId: 'qDrbNNuRuHI', viewCount: 1, videoAuthors: [], facts: { commentTotal } });
      document.documentElement.setAttribute('data-nl-video-watch', '1');
      document.body.innerHTML = `<button id="exportMarketingQuickBtn"></button>${videoTopStatsHtml(card)}`;
      applyMarketingExportGate(document, { liveId: 'v', displayCount: 0, storageCount: 0 });
      const btn = /** @type {HTMLButtonElement} */ (document.getElementById('exportMarketingQuickBtn'));
      expect(btn.disabled).toBe(true);
      expect(btn.title).toMatch(/** @type {RegExp} */ (title));
      document.documentElement.removeAttribute('data-nl-video-watch');
    }
  });

  it('いまの話題と場の空気は、どのサービスの動画でも一番上の数字のすぐ下に1つだけ出る', () => {
    const people = Array.from({ length: 6 }, (_, i) => ({ channelId: `UC${String(i).padStart(22, 'b')}`, id: `u${i}`, name: `人${i}`, commentCount: 1 }));
    const videoComments = people.map((a, i) => ({ commentId: `c${i}`, channelId: a.channelId, id: a.id, name: a.name, text: 'ピアノの演奏が好きです' }));
    const cases = [
      ['https://www.youtube.com/watch?v=qDrbNNuRuHI', { ytCard: { videoId: 'qDrbNNuRuHI', card: buildYtVideoWatchCardModel({ videoId: 'qDrbNNuRuHI', viewCount: 5, videoAuthors: people, videoComments }) } }],
      ['https://www.twitch.tv/videos/1234567890', { vodCard: { videoId: 'twvod:1234567890', card: buildVodVideoWatchCardModel({ videoId: 'twvod:1234567890', platform: 'twitch', viewCount: 5, videoAuthors: people, videoComments }) } }],
    ];
    for (const [url, cards] of cases) {
      document.body.innerHTML = '';
      const plan = planViewerBehaviorBoardPaint({ url, .../** @type {object} */ (cards) });
      expect(plan.html, String(url)).not.toBe('');
      // 描き直しても位置と数が変わらない
      for (let i = 0; i < 2; i += 1) paintViewerBehaviorBoardEl({ document, ...plan, placement: 'flow' });
      const hosts = document.querySelectorAll('[data-atmosphere-host]');
      expect(hosts.length, String(url)).toBe(1);
      expect(hosts[0].previousElementSibling?.hasAttribute(VIDEO_TOP_STATS_ATTR), String(url)).toBe(true);
      expect(hosts[0].textContent).toContain('いまの話題');
      expect(hosts[0].textContent).toContain('場の空気');
    }
  });

  it('カードが無ければ何も出さない', () => {
    expect(videoTopStatsHtml(null)).toBe('');
    expect(videoTopStatsModel(undefined)).toBeNull();
  });

  it('横の欄で動画のカードを塗るときだけ一番上に付く(ライブの URL では塗らない)', () => {
    const card = buildYtVideoWatchCardModel({ videoId: 'qDrbNNuRuHI', viewCount: 18668, videoAuthors: authors });
    const wrap = { videoId: 'qDrbNNuRuHI', card };
    const onVideo = planViewerBehaviorBoardPaint({ url: 'https://www.youtube.com/watch?v=qDrbNNuRuHI', ytCard: wrap });
    expect(onVideo.html.startsWith(`<div class="nl-live-stat-cards" ${VIDEO_TOP_STATS_ATTR}="1"`)).toBe(true);
    const onLive = planViewerBehaviorBoardPaint({ url: 'https://live.nicovideo.jp/watch/lv123456789', ytCard: wrap });
    expect(onLive.html).toBe('');
  });

  it('ライブの数字の並びを書き換える処理は、動画の一番上の並びに触らない', () => {
    const card = buildYtVideoWatchCardModel({ videoId: 'qDrbNNuRuHI', viewCount: 5, videoAuthors: authors, facts: { commentTotal: 9 } });
    document.body.innerHTML =
      `<main id="nlPopupPrimary"><div id="nlsb-viewer-behavior-board">${videoTopStatsHtml(card)}</div>` +
      '<div id="liveStatCards"><div class="nl-live-stat-card" id="watchConcurrentCard"><div class="nl-live-stat-label">同時</div><div id="watchConcurrentEst">1</div></div>' +
      '<div class="nl-official-nico-stats__row"><div class="nl-official-nico-stats__chip"><span class="nl-official-nico-stats__label">経過</span><span id="officialStatNicoStreamAge">1分</span></div></div></div></main>';
    const before = document.querySelector(`[${VIDEO_TOP_STATS_ATTR}]`)?.outerHTML;
    applyPlatformMetricChrome(document, { platform: 'youtube', facts: { contentKind: 'live', viewCount: 100 } });
    expect(document.querySelector(`[${VIDEO_TOP_STATS_ATTR}]`)?.outerHTML).toBe(before);
    expect(document.querySelector('#liveStatCards .nl-official-nico-stats__row')?.getAttribute('aria-label')).toBe('この配信の数字');
  });

  it('一覧の最後まで読んだあとに「待っていると自動で増える」と矛盾させない(未読返信・公開件数との差・取得失敗)', () => {
    const withUnread = buildYtVideoWatchCardModel({
      videoId: 'qDrbNNuRuHI',
      viewCount: 100,
      videoAuthors: authors,
      videoComments: [{ commentId: 'c1', channelId: authors[0].channelId, name: '人0', text: 'a', replyCount: 13, loadedReplies: 0 }],
      facts: { commentTotal: 337 },
      commentFeed: { loaded: 313, total: 337, done: true },
    });
    document.body.innerHTML = videoTopStatsHtml(withUnread);
    const subUnread = document.querySelector('.nl-live-stat-sub--official')?.textContent || '';
    expect(subUnread).not.toContain('待っていると自動で増える');
    expect(subUnread).toContain('返信 13 件は取れませんでした');
    // 読み終わったのに途中までの棒が残ると、まだ読み込んでいるように見える(2026-12-30 りんく「自動読み込みがおわらないような」)
    expect(document.querySelector('.nl-video-stat-progress')).toBeNull();
    expect(document.querySelector('.nl-video-stat-load')?.textContent).toBe('読み終わりました');

    const withGap = buildYtVideoWatchCardModel({
      videoId: 'qDrbNNuRuHI',
      viewCount: 100,
      videoAuthors: authors,
      facts: { commentTotal: 337 },
      commentFeed: { loaded: 313, total: 337, done: true },
    });
    document.body.innerHTML = videoTopStatsHtml(withGap);
    const subGap = document.querySelector('.nl-live-stat-sub--official')?.textContent || '';
    expect(subGap).not.toContain('待っていると自動で増える');
    expect(subGap).toContain('残り 24 件はページに出ていません');

    const withErr = buildYtVideoWatchCardModel({
      videoId: 'qDrbNNuRuHI',
      viewCount: 100,
      videoAuthors: authors,
      facts: { commentTotal: 337 },
      commentFeed: { loaded: 80, total: 337, error: 'network' },
    });
    document.body.innerHTML = videoTopStatsHtml(withErr);
    expect(document.querySelector('.nl-live-stat-sub--official')?.textContent || '').toContain('続きの取得に失敗しました');
  });
});
