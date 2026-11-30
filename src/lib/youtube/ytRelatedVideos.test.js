// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { normalizeYtRelatedVideos, ytRelatedVideosFromDom, ytRelatedVideosHtml } from './ytRelatedVideos.js';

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
