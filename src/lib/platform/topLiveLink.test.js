// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { isTopWithLive, topLiveInView } from './topLiveLink.js';

/** @param {string} url @param {string} html */
function page(url, html) {
  /** @type {any} */ (window).happyDOM.setURL(url);
  document.body.innerHTML = html;
}
/** data-r="x,y,w,h" を画面での位置にする @param {ParentNode} [root] */
function place(root = document) {
  for (const el of root.querySelectorAll('video, iframe')) {
    const [x, y, w, h] = String(el.getAttribute('data-r')).split(',').map(Number);
    el.getBoundingClientRect = () => /** @type {DOMRect} */ ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
  }
}
const found = () => {
  place();
  return topLiveInView(document)?.href ?? null;
};

describe('トップでいま流れている配信', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it.each([
    ['https://kick.com/', true],
    ['https://www.twitch.tv/?ref=a', true],
    ['https://mixch.tv/', true],
    ['https://whowatch.tv/', true],
    ['https://live.nicovideo.jp/', true],
    ['https://kick.com/browse', false],
    ['https://kick.com/testkick', false],
    ['https://abema.tv/', false],
    ['https://www.youtube.com/', false],
    ['', false],
  ])('%s → %s', (url, want) => expect(isTopWithLive(url)).toBe(want));

  it('Kick: 映像を包むリンクの配信。小さい見本や画面の外の映像は選ばない', () => {
    page('https://kick.com/', `
      <a href="/small"><video data-r="0,0,120,60"></video></a>
      <a href="/below"><video data-r="0,5000,900,500"></video></a>
      <a href="/hero"><div><video data-r="0,100,640,400"></video></div></a>`);
    expect(found()).toBe('https://kick.com/hero');
  });

  it('Twitch: 包むリンクが無ければ、映像の横の説明欄の配信', () => {
    page('https://www.twitch.tv/', `<main>
      <section><div><div><video data-r="0,100,800,450"></video></div></div><div><a href="/hero">顔</a><a href="/hero">名前</a><a href="/directory/category/just-chatting">雑談</a></div></section>
      <section><a href="/other">ほか</a></section></main>`);
    expect(found()).toBe('https://www.twitch.tv/hero');
  });

  it('配信のリンクが2人以上並ぶ段まで上がったら、決めずに null', () => {
    page('https://www.twitch.tv/', '<main><div><video data-r="0,100,800,450"></video></div><a href="/a1234">a</a><a href="/b1234">b</a></main>');
    expect(found()).toBeNull();
  });

  it('ミクチャ: 映像を包むリンク', () => {
    page('https://mixch.tv/', '<a href="/u/18935346/live"><video data-r="0,0,400,700"></video></a>');
    expect(found()).toBe('https://mixch.tv/u/18935346/live');
  });

  it('ふわっち: 映像の部品(shadow DOM)の外のリンク', () => {
    page('https://whowatch.tv/', '<a class="video-link" href="/viewer/78872786"><live-player></live-player></a>');
    const root = /** @type {Element} */ (document.querySelector('live-player')).attachShadow({ mode: 'open' });
    root.innerHTML = '<div><video data-r="0,0,640,360"></video></div>';
    place(root);
    expect(found()).toBe('https://whowatch.tv/viewer/78872786');
  });

  it('ニコ生: 埋め込みの枠の放送番号', () => {
    page('https://live.nicovideo.jp/', '<iframe src="https://ext.live.nicovideo.jp/watch/lv351971752?x=1" data-r="0,0,640,360"></iframe><iframe src="https://ads.example/watch" data-r="0,0,900,700"></iframe>');
    expect(found()).toBe('https://live.nicovideo.jp/watch/lv351971752');
    page('https://live.nicovideo.jp/', '<iframe src="https://ext.live.nicovideo.jp/watch/ch2648319" data-r="0,0,640,360"></iframe>');
    expect(found()).toBe('https://live.nicovideo.jp/watch/ch2648319');
  });
});
