// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { countYtRelatedLiveVideos, normalizeYtRelatedVideos, ytRelatedVideosFromDom, ytRelatedVideosHtml } from './ytRelatedVideos.js';

describe('ytRelatedVideos(v0.1.2308)', () => {
  it('形をそろえる: YouTube の住所だけ・重複と題なしは捨てる・サムネは ytimg だけ', () => {
    const out = normalizeYtRelatedVideos([
      { url: '/watch?v=AAAAAAAAAAA&t=1', title: ' 題 ', channel: 'ch', channelUrl: '/@ch', viewsText: '1万 回視聴', whenText: '1 日前', thumb: 'https://i9.ytimg.com/s_p/x.jpg' },
      { url: '/watch?v=AAAAAAAAAAA', title: 'dup' },
      { url: 'https://evil.example/watch?v=BBBBBBBBBBB', title: 'x' },
      { url: '/watch?v=CCCCCCCCCCC', title: '' },
      { url: '/watch?v=DDDDDDDDDDD', title: 'live', isLive: true, thumb: 'javascript:alert(1)', channelUrl: 'https://evil.example/@x' },
    ]);
    expect(out.map((r) => r.videoId)).toEqual(['AAAAAAAAAAA', 'DDDDDDDDDDD']);
    expect(out[0]).toMatchObject({ url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', title: '題', channelUrl: 'https://www.youtube.com/@ch', thumb: 'https://i9.ytimg.com/s_p/x.jpg' });
    expect(out[1]).toMatchObject({ isLive: true, thumb: '', channelUrl: '' });
  });
  it('DOM(新しいレイアウト)から読み、横の欄の HTML を作る', () => {
    document.body.innerHTML = `<ytd-watch-next-secondary-results-renderer>
      <yt-lockup-view-model><a href="/watch?v=EEEEEEEEEEE"><img src="https://i9.ytimg.com/s_p/e.jpg"></a>
        <h3 title="おすすめの動画">おすすめの動画</h3>
        <div class="yt-content-metadata-view-model__metadata-row"><a href="/@someone">someone</a></div>
        <div class="yt-content-metadata-view-model__metadata-row">12万 回視聴 • 3 日前</div>
      </yt-lockup-view-model></ytd-watch-next-secondary-results-renderer>`;
    const list = ytRelatedVideosFromDom(document);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ videoId: 'EEEEEEEEEEE', title: 'おすすめの動画', channel: 'someone', channelUrl: 'https://www.youtube.com/@someone', viewsText: '12万 回視聴', whenText: '3 日前', isLive: false });
    const html = ytRelatedVideosHtml(list);
    expect(html).toContain('関連動画 1 本');
    expect(html).toContain('href="https://www.youtube.com/watch?v=EEEEEEEEEEE"');
    expect(ytRelatedVideosHtml([])).toBe('');
  });
});

import { ytCommentCountFromInitialData } from './ytVideoWatchMeta.js';
describe('ytCommentCountFromInitialData(v0.1.2308)', () => {
  it('コメント欄の見出しの件数を読む・形が違えば null', () => {
    const data = { engagementPanels: [{ engagementPanelSectionListRenderer: { panelIdentifier: 'engagement-panel-comments-section', header: { engagementPanelTitleHeaderRenderer: { contextualInfo: { runs: [{ text: '7,496' }] } } } } }] };
    expect(ytCommentCountFromInitialData(data)).toBe(7496);
    expect(ytCommentCountFromInitialData({})).toBeNull();
    expect(ytCommentCountFromInitialData({ engagementPanels: [{ engagementPanelSectionListRenderer: { panelIdentifier: 'other' } }] })).toBeNull();
  });
});

describe('ytRelatedVideosFromDom: 題・チャンネル名の「LIVE」でライブ中にしない', () => {
  it('題に LIVE とあるだけの動画(再生数と「◯年前」)はライブ中に数えない。本当のライブ(視聴中)は数える', () => {
    document.body.innerHTML = `<ytd-watch-next-secondary-results-renderer>
      <yt-lockup-view-model><a href="/watch?v=FFFFFFFFFFF"><h3 title="【LIVE】東京ドーム公演 ダイジェスト">【LIVE】東京ドーム公演 ダイジェスト</h3></a>
        <div class="yt-content-metadata-view-model__metadata-row">idol ch</div>
        <div class="yt-content-metadata-view-model__metadata-row">120万 回視聴 • 2 年前</div>
      </yt-lockup-view-model>
      <ytd-compact-video-renderer><a href="/watch?v=GGGGGGGGGGG"><h3><span id="video-title" title="Coldplay - Yellow (LIVE at Wembley)">Coldplay - Yellow (LIVE at Wembley)</span></h3></a>
        <ytd-channel-name><div id="text">Coldplay</div></ytd-channel-name>
        <div id="metadata-line"><span>12M views</span><span>5 years ago</span></div>
      </ytd-compact-video-renderer>
      <yt-lockup-view-model><a href="/watch?v=HHHHHHHHHHH"><h3 title="Streamed music marathon">Streamed music marathon</h3></a>
        <div class="yt-content-metadata-view-model__metadata-row">radio ch</div>
        <div class="yt-content-metadata-view-model__metadata-row">1.2K watching</div>
      </yt-lockup-view-model>
    </ytd-watch-next-secondary-results-renderer>`;
    const list = ytRelatedVideosFromDom(document);
    expect(list.map((r) => [r.videoId, r.isLive])).toEqual([
      ['FFFFFFFFFFF', false],
      ['GGGGGGGGGGG', false],
      ['HHHHHHHHHHH', true],
    ]);
    expect(countYtRelatedLiveVideos(list)).toBe(1);
    expect(ytRelatedVideosHtml(list).match(/ライブ中/g) || []).toHaveLength(1);
  });
});
