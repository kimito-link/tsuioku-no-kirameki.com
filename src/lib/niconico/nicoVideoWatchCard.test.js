import { describe, it, expect } from 'vitest';
import { VIEWER_BEHAVIOR_TITLE } from '../viewerBehavior.js';
import { buildNicoVideoWatchCardModel, nicoVideoWatchCardInnerHtml } from './nicoVideoWatchCard.js';
import { compactVideoWatchCardForStorage, hydrateVideoWatchCardBehavior, VIDEO_CARD_STORED_PEOPLE_CAP } from '../videoWatch/videoWatchCardStorage.js';
import { videoArchiveFromCardWrap } from '../videoWatch/videoCommentArchive.js';

describe('buildNicoVideoWatchCardModel', () => {
  it('視聴者の行動を先に出し、再生数と記録を取り違えない', () => {
    const model = buildNicoVideoWatchCardModel({
      videoId: 'sm9',
      title: '題',
      viewCount: 23142299,
      ownerId: '4',
      recorded: { streamCount: 2, itemCount: 30 },
      videoAuthors: [
        { userId: '123', name: '花子', commentCount: 2 },
        { userId: '456', name: '動画だけ', commentCount: 1 },
      ],
      livePeople: { 123: { n: '花子', c: 8, t: 1, lv: 3, seenLive: true } },
      historyReady: true,
    });
    expect(model.viewCountText).toBe('23,142,299 回');
    expect(model.behavior.regularCount).toBe(1);
    expect(model.behavior.newCount).toBe(1);
    const html = nicoVideoWatchCardInnerHtml(model);
    expect(html.indexOf('nlsb-viewer-behavior')).toBeLessThan(html.indexOf('nlsb-video-watch-card__title'));
    expect(html.indexOf('data-live-lane-host')).toBeLessThan(html.indexOf('23,142,299 回'));
    expect(html).not.toContain(VIEWER_BEHAVIOR_TITLE);
    expect(html).toContain('data-live-lane-host');
    expect(model.behavior.rows.some((row) => row.name === '花子' && row.relationLabel === 'なじみ')).toBe(true);
    expect(html).not.toMatch(/有料|LINE|紹介/);
  });

  it('モデルが無ければ空', () => {
    expect(nicoVideoWatchCardInnerHtml(null)).toBe('');
  });

  it('読めたコメントが多いときは 80 人で切らず、記録とその控えを残す。保存の札だけ 80 人', () => {
    const videoAuthors = [];
    const videoComments = [];
    for (let i = 1; i <= 120; i += 1) {
      const userId = `u${i}`;
      videoAuthors.push({ userId, name: `人${i}`, commentCount: 1, postedAtMs: 1_700_000_000_000 + i });
      videoComments.push({
        commentId: `no${i}`,
        userId,
        channelId: userId,
        name: `人${i}`,
        text: `本文${i}`,
        at: 1_700_000_000_000 + i,
        postedAtMs: 1_700_000_000_000 + i,
      });
    }
    const model = buildNicoVideoWatchCardModel({
      videoId: 'sm9',
      viewCount: 10,
      videoAuthors,
      videoComments,
      nowMs: 1_700_000_100_000,
    });
    expect(model.behavior.rows.length).toBe(120);
    expect(model.readComments).toBe(120);
    expect(model.videoRows.length).toBe(120);
    const slim = compactVideoWatchCardForStorage(model);
    expect(slim.behavior.rows.length).toBe(VIDEO_CARD_STORED_PEOPLE_CAP);
    expect(slim.readComments).toBe(120);
    expect(slim.videoRows.length).toBe(120);
    const archived = videoArchiveFromCardWrap({ videoId: 'sm9', at: 1_700_000_100_000, card: slim });
    expect(archived && archived.rows.length).toBe(120);
    const hydrated = hydrateVideoWatchCardBehavior(slim, archived.rows);
    expect(hydrated.rows.length).toBe(120);
  });

  it('ニコニコ動画カードでも投稿者アイコンのサムネイルを出し、ownerId から公式URLを導出できる', () => {
    const derived = buildNicoVideoWatchCardModel({
      videoId: 'sm9',
      ownerId: '123456',
      ownerName: '投稿者A',
    });
    const html = nicoVideoWatchCardInnerHtml(derived);
    expect(html).toContain('nl-caster-banner__icon');
    expect(html).toContain('https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/12/123456.jpg');
    expect(html).toContain('投稿者A');
  });

  it('ニコニコ動画の公式フォロワー数を共有ヘッダーに表示する', () => {
    const html = nicoVideoWatchCardInnerHtml(buildNicoVideoWatchCardModel({
      videoId: 'sm9',
      ownerId: '123456',
      ownerName: '投稿者A',
      facts: { followers: 872 },
    }));
    expect(html).toContain('class="nl-caster-banner__count">フォロワー 872</span>');
  });
});
