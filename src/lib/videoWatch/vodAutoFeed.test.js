import { describe, expect, it } from 'vitest';
import { createVodAutoFeedGuard } from './vodAutoFeed.js';

describe('createVodAutoFeedGuard (全VODプラットフォームの自動読み込み制御)', () => {
  it('続きがあり読み込み中でない動画は true を返す', () => {
    const g = createVodAutoFeedGuard();
    expect(g.shouldAutoStep({ videoId: 'twvod:123', readerState: { loaded: 20, hasMore: true, loading: false, done: false } })).toBe(true);
    expect(g.shouldAutoStep({ videoId: 'kkvod:abc', readerState: { loaded: 0 } })).toBe(true);
  });

  it('loading / done / full / error / hasMore:false のときは false を返す', () => {
    const g = createVodAutoFeedGuard();
    expect(g.shouldAutoStep({ videoId: 'v1', readerState: { loading: true, hasMore: true } })).toBe(false);
    expect(g.shouldAutoStep({ videoId: 'v1', readerState: { done: true } })).toBe(false);
    expect(g.shouldAutoStep({ videoId: 'v1', readerState: { full: true } })).toBe(false);
    expect(g.shouldAutoStep({ videoId: 'v1', readerState: { error: '429' } })).toBe(false);
    expect(g.shouldAutoStep({ videoId: 'v1', readerState: { hasMore: false } })).toBe(false);
  });

  it('ユーザーが stop した動画は再開しないが、手動再開または別動画なら true を返す', () => {
    const g = createVodAutoFeedGuard();
    g.onUserStop('v1');
    expect(g.shouldAutoStep({ videoId: 'v1', readerState: { hasMore: true } })).toBe(false);
    expect(g.shouldAutoStep({ videoId: 'v2', readerState: { hasMore: true } })).toBe(true);
    g.onUserResume('v1');
    expect(g.shouldAutoStep({ videoId: 'v1', readerState: { hasMore: true } })).toBe(true);
  });
});
