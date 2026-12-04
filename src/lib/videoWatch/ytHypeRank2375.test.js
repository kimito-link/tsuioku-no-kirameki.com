// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  parseHypeRankText, readYouTubeHypeRank, hypeRankFromRootAttr, youtubeHypeRankChip, parseHypePointsText,
} from './videoOfficialMetrics.js';
import { normalizeVideoFacts } from './videoFacts.js';
import { videoTopStatsModel, videoTopStatsHtml } from './videoTopStats.js';
import { videoVenueItems, panelExtraChips } from '../platform/platformMetrics.js';
import { mergeYtStreamSummary } from '../youtube/ytStreamStorePolicy.js';
import { slimSummaryForStorage, summaryFactsSignature } from '../youtube/ytSplitPersist.js';
import { startYtPageViewerReader } from '../youtube/ytPageViewerReader.js';

/** ytInitialData のタイトル上の帯 @param {string} text */
const dataWithSuperTitle = (text) => ({
  contents: { twoColumnWatchNextResults: { results: { results: { contents: [
    { videoPrimaryInfoRenderer: { superTitleLink: { runs: [{ text }] } } },
  ] } } } },
});

describe('YouTube の公式ハイプ ランク(v0.1.2375)', () => {
  it('文言から順位だけを取る。ポイントの数・空は null', () => {
    expect(parseHypeRankText('ハイプ ランク 第 1 位')).toBe(1);
    expect(parseHypeRankText('ハイプランク第12位')).toBe(12);
    expect(parseHypeRankText('Hype rank #3')).toBe(3);
    expect(parseHypeRankText('4,200 ハイプポイント')).toBeNull();
    expect(parseHypeRankText('')).toBeNull();
    expect(parseHypeRankText('ハイプランク第0位')).toBeNull();
    // ポイントの読み口は今までどおり(順位は数にしない)
    expect(parseHypePointsText('4,200 ハイプポイント')).toBe(4200);
    expect(parseHypePointsText('ハイプ ランク 第 1 位')).toBeNull();
  });

  it('ytInitialData の superTitleLink を先に見て、無ければタイトル上の DOM 2 か所だけ。body の文字は読まない', () => {
    expect(readYouTubeHypeRank(null, dataWithSuperTitle('ハイプ ランク 第 4 位'))).toBe(4);
    const doc = document.implementation.createHTMLDocument('');
    doc.body.innerHTML = '<div>ハイプ ランク 第 9 位</div>';
    expect(readYouTubeHypeRank(doc, null)).toBeNull();
    doc.body.innerHTML = '<ytd-video-primary-info-renderer><yt-formatted-string class="super-title"><a>ハイプランク第2位</a></yt-formatted-string></ytd-video-primary-info-renderer>';
    expect(readYouTubeHypeRank(doc, null)).toBe(2);
    expect(readYouTubeHypeRank(doc, dataWithSuperTitle('ハイプ ランク 第 1 位'))).toBe(1);
    doc.body.innerHTML = '<ytd-watch-metadata><ytd-watch-info-text><div id="info-container"><yt-formatted-string id="info"><a>ハイプ ランク 第 7 位</a></yt-formatted-string></div></ytd-watch-info-text></ytd-watch-metadata>';
    expect(readYouTubeHypeRank(doc, null)).toBe(7);
  });

  it('属性は書いた動画の id と今の動画が同じときだけ読む', () => {
    const root = document.createElement('html');
    root.setAttribute('data-nl-yt-hype-rank', '3');
    root.setAttribute('data-nl-yt-hype-rank-video-id', 'AAAAAAAAAAA');
    expect(hypeRankFromRootAttr(root, 'AAAAAAAAAAA')).toBe(3);
    expect(hypeRankFromRootAttr(root, 'BBBBBBBBBBB')).toBeNull();
    root.setAttribute('data-nl-yt-hype-rank', '0');
    expect(hypeRankFromRootAttr(root, 'AAAAAAAAAAA')).toBeNull();
  });

  it('チップの形: ラベル「ハイプ」・値「第N位」・説明つき。順位が無ければ null', () => {
    expect(youtubeHypeRankChip(5)).toEqual({ key: 'hypeRank', label: 'ハイプ', text: '第5位', unit: '', title: 'ページに出ている公式のハイプ ランクです' });
    expect(youtubeHypeRankChip(null)).toBeNull();
    expect(youtubeHypeRankChip(0)).toBeNull();
  });

  it('会場の帯: 順位があれば順位のチップだけ(ポイントのチップは出さない)。無ければ今までどおりポイント', () => {
    const base = { platform: 'youtube', contentKind: 'video', viewCount: 100, hypeCount: 4200 };
    const ranked = videoVenueItems({ ...base, hypeRank: 1 });
    expect(ranked.find((i) => i.key === 'hypeRank')).toMatchObject({ label: 'ハイプ', text: '第1位' });
    expect(ranked.some((i) => i.key === 'hype')).toBe(false);
    const plain = videoVenueItems(base);
    expect(plain.some((i) => i.key === 'hypeRank')).toBe(false);
    expect(plain.some((i) => i.key === 'hype')).toBe(true);
  });

  it('横の欄の上の数字: 順位があれば「ハイプ 第N位」、無ければポイント', () => {
    const card = (facts) => ({ videoId: 'AAAAAAAAAAA', platform: 'youtube', facts: normalizeVideoFacts(facts) });
    const ranked = videoTopStatsModel(card({ hype: 4200, hypeRank: 12 }));
    expect(ranked?.chips.find((c) => c.key === 'hypeRank')).toMatchObject({ label: 'ハイプ', value: '第12位' });
    expect(ranked?.chips.some((c) => c.key === 'hype')).toBe(false);
    expect(videoTopStatsHtml(card({ hypeRank: 12 }))).toContain('title="ページに出ている公式のハイプ ランクです"');
    const plain = videoTopStatsModel(card({ hype: 4200 }));
    expect(plain?.chips.some((c) => c.key === 'hypeRank')).toBe(false);
    expect(plain?.chips.find((c) => c.key === 'hype')).toMatchObject({ value: 4200 });
  });

  it('YouTube の横の欄のチップ: 順位があるときだけ', () => {
    expect(panelExtraChips('youtube', { contentKind: 'video', hypeRank: 2 }).find((c) => c.key === 'hypeRank')).toMatchObject({ text: '第2位' });
    expect(panelExtraChips('youtube', { contentKind: 'video' }).some((c) => c.key === 'hypeRank')).toBe(false);
    expect(panelExtraChips('twitch', { contentKind: 'video', hypeRank: 2 }).some((c) => c.key === 'hypeRank')).toBe(false);
  });

  it('まとめ(保存・間引きの印)が順位を運ぶ', () => {
    const merged = mergeYtStreamSummary({ videoId: 'AAAAAAAAAAA' }, { videoId: 'AAAAAAAAAAA', slotHypeRank: 3 }, 1);
    expect(merged.slotHypeRank).toBe(3);
    expect(mergeYtStreamSummary(merged, { videoId: 'AAAAAAAAAAA' }, 2).slotHypeRank).toBe(3);
    const slim = slimSummaryForStorage({ videoId: 'AAAAAAAAAAA', slotHypeRank: 3 });
    expect(slim?.slotHypeRank).toBe(3);
    expect(summaryFactsSignature(slim)).not.toBe(summaryFactsSignature({ ...slim, slotHypeRank: 4 }));
  });

  it('ページの世界が動画の id つきで属性を書き、別の動画へ移ったら消す', async () => {
    const root = document.documentElement;
    const player = (videoId) => ({ videoDetails: { videoId, isLive: false, isLiveContent: false } });
    const page = (videoId, rank) => ({ currentVideoEndpoint: { watchEndpoint: { videoId } }, ...(rank ? dataWithSuperTitle(rank) : {}) });
    const move = async (id, response) => {
      history.pushState(null, '', `/watch?v=${id}`);
      window.dispatchEvent(new CustomEvent('yt-navigate-finish', { detail: { response } }));
      await new Promise((resolve) => setTimeout(resolve, 5));
    };
    history.replaceState(null, '', '/watch?v=AAAAAAAAAAA');
    startYtPageViewerReader();
    await move('BBBBBBBBBBB', { response: page('BBBBBBBBBBB', 'ハイプ ランク 第 1 位'), playerResponse: player('BBBBBBBBBBB') });
    expect(root.getAttribute('data-nl-yt-hype-rank')).toBe('1');
    expect(root.getAttribute('data-nl-yt-hype-rank-video-id')).toBe('BBBBBBBBBBB');
    await move('CCCCCCCCCCC', { response: page('CCCCCCCCCCC', ''), playerResponse: player('CCCCCCCCCCC') });
    expect(root.hasAttribute('data-nl-yt-hype-rank')).toBe(false);
    expect(root.hasAttribute('data-nl-yt-hype-rank-video-id')).toBe(false);
  });
});
