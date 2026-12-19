/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { videoAuthorLineHtml } from './videoReplyAuthor.js';

// 2026-12-19(りんく「サムネだしてちゃんと会場モードみたいにそのアカウントにとべるようにして」):
//   返信した人の顔も、名前と同じその人のアカウントへ飛べる
describe('返信した人の顔からアカウントへ', () => {
  it('顔と名前が同じチャンネルの住所を指す', () => {
    const el = document.createElement('div');
    el.innerHTML = videoAuthorLineHtml({ name: 'ザラキ', handle: '@zaraki-n4h', channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa', avatarUrl: 'https://yt3.ggpht.com/x=s88' });
    const faceLink = el.querySelector('a.nl-reply-author__face-link');
    expect(faceLink?.getAttribute('href')).toBe('https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa');
    expect(faceLink?.querySelector('img.nl-reply-author__face')).not.toBeNull();
    expect(el.querySelector('a.nl-reply-author__name')?.getAttribute('href')).toBe(faceLink?.getAttribute('href'));
  });

  it('住所が分からない人は顔だけを出し、リンクにしない', () => {
    const el = document.createElement('div');
    el.innerHTML = videoAuthorLineHtml({ name: 'だれか', avatarUrl: 'https://yt3.ggpht.com/x=s88' });
    expect(el.querySelector('a')).toBeNull();
    expect(el.querySelector('img.nl-reply-author__face')).not.toBeNull();
  });
});
