import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { readVodWatchDom, twitchVodOffsetText, twitchVodNormalizedFromSeed } from './vodCommentsFromDom.js';

function docOf(html) {
  const win = new Window();
  win.document.documentElement.innerHTML = `<head></head><body>${html}</body>`;
  return win.document;
}

const page = { platform: 'twitch', videoId: '2947823834' };
const seedRows = [
  { commentId: 'c1', login: 'redmartian_gg', displayName: 'redmartian_gg', offsetSec: 14, text: 'sekiKansya sekiKansya' },
  { commentId: 'c2', login: 'metamon56', displayName: 'メタモン', offsetSec: 37, text: 'こんばんは' },
  { commentId: 'c3', login: 'metamon56', displayName: 'メタモン', offsetSec: 3725, text: 'Cheer100 おつ' },
];

describe('Twitch 録画: 開いた直後の 1 ページと再生チャットの DOM を合わせる(0.1.2365)', () => {
  it('再生位置の書き方は再生チャットの行の頭と同じ', () => {
    expect(twitchVodOffsetText(14)).toBe('0:14');
    expect(twitchVodOffsetText(637)).toBe('10:37');
    expect(twitchVodOffsetText(3725)).toBe('1:02:05');
  });

  it('再生チャットがまだ 0 行でも、種だけで会場の人と本文ができる', () => {
    const read = readVodWatchDom(docOf('<div></div>'), page, { twSeedRows: seedRows });
    expect(read.authors.map((a) => a.id).sort()).toEqual(['tw:metamon56', 'tw:redmartian_gg']);
    const m = read.authors.find((a) => a.id === 'tw:metamon56');
    expect(m?.commentCount).toBe(2);
    expect(m?.name).toBe('メタモン');
    expect(m?.giftCount).toBe(1);
    expect(read.commentsFound).toBe(true);
  });

  it('後から同じコメントが描かれても 1 件のまま(数が倍にならない)・新しい行は足す', () => {
    const html = `
      <div class="vod-message">
        <div class="vod-message__header"><p>0:37</p></div>
        <span class="chat-author__display-name" data-a-user="metamon56">メタモン</span>
        <div class="video-chat__message"><span class="text-fragment">こんばんは</span></div>
      </div>
      <div class="vod-message">
        <div class="vod-message__header"><p>0:38</p></div>
        <span class="chat-author__display-name" data-a-user="tkyan">tkyan</span>
        <div class="video-chat__message"><span class="text-fragment">はじめまして</span></div>
      </div>`;
    const read = readVodWatchDom(docOf(html), page, { twSeedRows: seedRows });
    const m = read.authors.find((a) => a.id === 'tw:metamon56');
    expect(m?.commentCount).toBe(2);
    expect(read.authors.find((a) => a.id === 'tw:tkyan')?.commentCount).toBe(1);
    expect(read.authors).toHaveLength(3);
  });

  it('種の行の id は DOM の行と同じ作り方(保存の箱でも 1 件にまとまる)', () => {
    const html = `<div class="vod-message"><div class="vod-message__header"><p>0:37</p></div>
      <span class="chat-author__display-name" data-a-user="metamon56">メタモン</span>
      <div class="video-chat__message"><span class="text-fragment">こんばんは</span></div></div>`;
    const domOnly = readVodWatchDom(docOf(html), page);
    const fromSeed = twitchVodNormalizedFromSeed([seedRows[1]]);
    expect(domOnly.authors[0]?.comments?.[0]?.id).toBe(`tw:metamon56#c${fromSeed[0].id}`);
  });

  it('種が無ければ今までどおり DOM だけ', () => {
    expect(readVodWatchDom(docOf('<div></div>'), page).authors).toEqual([]);
  });
});
