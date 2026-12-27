// @vitest-environment happy-dom
// 2026-12-28 に本物の YouTube から取った札の形(svg と長い属性だけ省いた)。
import { beforeEach, describe, expect, it } from 'vitest';
import { readYtRelatedChipSnapshot } from './ytRelatedChipSnapshot.js';
import { countYtRelatedLiveVideos, ytRelatedVideosFromDom } from './ytRelatedVideos.js';

const T = 'ytAttributedStringHost ytContentMetadataViewModelMetadataText';
const part = (/** @type {string} */ shown, label = '') => `<span class="${T}"${label ? ` aria-label="${label}"` : ''} role="text">${shown}</span>`;
const row = (/** @type {string[]} */ ...parts) => `<div class="ytContentMetadataViewModelMetadataRow" role="group">${parts.join('<span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> </span>')}</div>`;
const badge = (/** @type {string} */ kind, /** @type {string} */ shown) => `<badge-shape class="ytBadgeShapeHost ytBadgeShapeThumbnail${kind} ytBadgeShapeThumbnailBadge"><div class="ytBadgeShapeText">${shown}</div></badge-shape>`;
const card = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ badges, /** @type {string[]} */ ...rows) =>
  `<yt-lockup-view-model><a href="/watch?v=${id}">${badges}</a><h3 title="${title}"><a href="/watch?v=${id}">${title}</a></h3><yt-content-metadata-view-model>${rows.join('')}</yt-content-metadata-view-model></yt-lockup-view-model>`;

beforeEach(() => {
  document.body.innerHTML = `<div id="secondary"><ytd-watch-next-secondary-results-renderer>${[
    card('AAAAAAAAAAA', '🔴 LIVE! - RELOAD RANKED', badge('Live', 'ライブ'), row(part('HaloBT')), row(part('559 人が視聴中', '559 人が視聴中'))),
    card('BBBBBBBBBBB', '放送直後の裏解説', badge('Default', '45:56') + badge('Special', '新着'), row(part('関暁夫')), row(part('15万', '15万回視聴'), part('6 時間前 に配信済み', '6 時間前 に配信済み'))),
    card('CCCCCCCCCCC', '日本勢がやばすぎた', badge('Default', '32:55'), row(part('ゆ湯')), row(part('1.5万', '1.5万回視聴'), part('13 時間前', '13 時間前'))),
    card('DDDDDDDDDDD', 'I Hunted INFINITES', badge('Default', '18:07'), row(part('Overstrand')), row(part('19K', '19 thousand views'), part('6h ago', '6 hours ago'))),
    card('EEEEEEEEEEE', '【ライブ映像】REGAIN AGAIN', badge('Default', '7:40'), row(part('イキヅライブ! LOVELIVE! 公式チャンネル')), row(part('573K', '573 thousand views'), part('10mo ago', '10 months ago'))),
  ].join('')}</ytd-watch-next-secondary-results-renderer></div>`;
});

describe('いまの YouTube の関連動画の札', () => {
  it('チャンネル名・再生数・時期を読み、ライブ中は本物のライブだけ', () => {
    const list = ytRelatedVideosFromDom(document);
    expect(list.map((r) => [r.channel, r.viewsText, r.whenText, r.isLive])).toEqual([
      ['HaloBT', '559 人が視聴中', '', true],
      ['関暁夫', '15万回視聴', '6 時間前 に配信済み', false],
      ['ゆ湯', '1.5万回視聴', '13 時間前', false],
      ['Overstrand', '19K views', '6h ago', false],
      ['イキヅライブ! LOVELIVE! 公式チャンネル', '573K views', '10mo ago', false],
    ]);
    expect(countYtRelatedLiveVideos(list)).toBe(1);
  });

  it('レポートの控えも、題・チャンネル名・長さを読む', () => {
    const snap = readYtRelatedChipSnapshot(document, { operatorChannelName: 'ゆ湯' });
    expect(snap?.videos.map((v) => [v.title, v.channel, v.duration, v.isOwn])).toEqual([
      ['🔴 LIVE! - RELOAD RANKED', 'HaloBT', '', false],
      ['放送直後の裏解説', '関暁夫', '45:56', false],
      ['日本勢がやばすぎた', 'ゆ湯', '32:55', true],
      ['I Hunted INFINITES', 'Overstrand', '18:07', false],
      ['【ライブ映像】REGAIN AGAIN', 'イキヅライブ! LOVELIVE! 公式チャンネル', '7:40', false],
    ]);
  });
});
