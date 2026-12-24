import { describe, expect, it } from 'vitest';
import { programWatchUrlFromUserWatch } from './nicoUserWatchUrl.js';

const props = { program: { nicoliveProgramId: 'lv123' } };

describe('programWatchUrlFromUserWatch', () => {
  it('配信者ごとの URL を番組の URL へ引き直し、検索部とハッシュを残す', () => {
    expect(programWatchUrlFromUserWatch('https://live.nicovideo.jp/watch/user/143?ref=a#t', props))
      .toBe('https://live.nicovideo.jp/watch/lv123?ref=a#t');
    expect(programWatchUrlFromUserWatch('https://live.nicovideo.jp/watch/user/143/', props))
      .toBe('https://live.nicovideo.jp/watch/lv123');
  });

  it.each([
    'https://live.nicovideo.jp/watch/lv999',
    'https://live.nicovideo.jp/watch/ch143',
    'https://live.nicovideo.jp/watch/user/abc',
    'https://www.nicovideo.jp/watch/user/143',
    'about:blank',
    ''
  ])('%s は変えない', (href) => {
    expect(programWatchUrlFromUserWatch(href, props)).toBe('');
  });

  it.each([null, {}, { program: null }, { program: { nicoliveProgramId: '' } }, { program: { nicoliveProgramId: 'x/../lv1' } }])(
    '番組 ID が取れないときは変えない (%j)',
    (p) => expect(programWatchUrlFromUserWatch('https://live.nicovideo.jp/watch/user/143', p)).toBe('')
  );
});
