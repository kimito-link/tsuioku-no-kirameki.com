// v0.1.2303 配線: コメントを全部読む仕組みが、決めた場所だけで動いていること(council/yt-all-comments-PLAN.md)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

describe('v0.1.2303 コメントを全部読む: 配線', () => {
  it('ページの世界: 既存の fetch/XHR フックで /next を横読み・合図で続きを読む・移ったら止める', () => {
    const src = read('src/lib/youtube/ytPageViewerReader.js');
    expect(src).toContain('createYtCommentFeedPage(');
    expect(src).toMatch(/commentFeed && isNextUrl\(url\)/);
    expect(src).toContain('commentFeed.onNextResponse(JSON.parse(String(this.responseText');
    expect(src).toContain('document.addEventListener(YT_COMMENT_FEED_LOAD_EVENT');
    expect(src).toMatch(/yt-navigate-finish[\s\S]{0,80}commentFeed\?\.onNavigate\(\)/);
    // 自分の続きの要求は元の fetch で送る(自分のフックで二重に読まない)
    expect(src).toContain('fetchFn: (url, init) => origFetch.call(window, url, init)');
  });

  it('続きの要求は同じサイトの cookie を付ける・2 秒あける・429 で止める', () => {
    const src = read('src/lib/youtube/ytCommentFeedPage.js');
    expect(src).toContain("credentials: 'same-origin'");
    expect(src).not.toContain("credentials: 'omit'");
    expect(src).toContain('YT_COMMENT_FEED_GAP_MS = 2000');
    expect(src).toMatch(/status === 429/);
    // 開いただけでは送らない: 送るのは step() だけで、step は合図(onSignal)からしか始まらない
    expect(src.match(/\bstep\(\);/g)?.length).toBe(1);
  });

  it('content: いまの動画の知らせだけためる・同じ読み取りは中身を省く・裏方が控えを失ったら送り直す', () => {
    const src = read('extension-youtube/src/content-chat-entry.js');
    expect(src).toContain('if (d.videoId !== resolveCurrentVideoId()) return;');
    expect(src).toContain('const listsSame = !!scan && scan === lastSentScan && feedVersion === lastSentFeedVersion && sameSends < 12;');
    expect(src).toContain('if (res && res.needLists === true) lastSentScan = null;');
  });

  it('裏方: 控えを使い、無ければ needLists を返す・同じ中身の札は書かない', () => {
    const src = read('extension-youtube/src/background-entry.js');
    expect(src).toContain("payload.videoListsSame === true && !lists");
    expect(src).toContain('return { ok: true, videoId, needLists: true };');
    expect(src).toContain('if (lastVideoCardSig === sig) return;');
  });

  it('会場: YouTube の視聴ページだけに「全部読む」をつなぐ(ほかのサービスには渡さない)', () => {
    const src = read('extension-youtube/src/venue-inline-entry.js');
    expect(src).toContain('const ytCommentFeed = IS_TWITCH_PAGE ? null : createYtVenueCommentFeed(');
    expect(src).toContain('...(ytCommentFeed ? { videoCommentFeed: ytCommentFeed } : {}),');
    const bar = read('src/extension/venueBar.js');
    expect(bar).toContain('commentFeed: options.videoCommentFeed');
  });
});
