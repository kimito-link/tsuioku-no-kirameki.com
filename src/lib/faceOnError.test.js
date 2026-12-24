/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { avatarFallbackFaceForUrl, noAvatarFace } from './avatarFallbackFromUrl.js';
import { faceBackgroundStyleAttr, faceOnErrorAttr, faceOnErrorScriptHtml, showFaceOnError, watchMarkedFaces } from './faceOnError.js';
import { personFaceKey } from './personFaceKey.js';

const NICO = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/12/12345.jpg';
const NICO_B = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/34/67890.jpg';
const BLANK = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/defaults/blank.jpg';

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * @param {string} src
 * @param {boolean} alreadyFailed
 * @returns {HTMLImageElement}
 */
function imgWith(src, alreadyFailed) {
  const img = document.createElement('img');
  img.src = src;
  Object.defineProperty(img, 'complete', { configurable: true, get: () => alreadyFailed });
  if (alreadyFailed) Object.defineProperty(img, 'naturalWidth', { configurable: true, get: () => 0 });
  return img;
}

describe('showFaceOnError', () => {
  it('error で正本の顔に差し替わる', () => {
    const img = imgWith(NICO, false);
    showFaceOnError(img);
    expect(String(img.src)).toContain('12345.jpg');
    img.dispatchEvent(new Event('error'));
    expect(img.src).toBe(avatarFallbackFaceForUrl(NICO));
  });

  it('差し替えた後の error で src が変わらない', () => {
    const img = imgWith(NICO, false);
    showFaceOnError(img);
    img.dispatchEvent(new Event('error'));
    const face = img.src;
    expect(face.startsWith('data:')).toBe(true);
    img.dispatchEvent(new Event('error'));
    expect(img.src).toBe(face);
  });

  it('付けた時点で失敗していた img も差し替わる', () => {
    const img = imgWith(NICO, true);
    showFaceOnError(img);
    expect(img.src).toBe(avatarFallbackFaceForUrl(NICO));
  });

  it('<template> の中でまだ読み込んでいない img は、本人の顔のまま残す', () => {
    const img = imgWith(NICO, true);
    Object.defineProperty(img, 'ownerDocument', { configurable: true, get: () => ({ defaultView: null }) });
    showFaceOnError(img);
    expect(String(img.src)).toContain('12345.jpg');
  });

  it('src を別の人に替えたあとの失敗では、その人の顔になる', () => {
    const img = imgWith(NICO, false);
    showFaceOnError(img);
    img.dispatchEvent(new Event('error'));
    img.src = NICO_B;
    img.dispatchEvent(new Event('error'));
    expect(img.src).toBe(avatarFallbackFaceForUrl(NICO_B));
  });

  it('ニコの uid の URL は anonymousIdenticonDataUrl(uid, 64) と同じ顔', () => {
    const img = imgWith(NICO, false);
    showFaceOnError(img);
    img.dispatchEvent(new Event('error'));
    expect(img.src).toBe(anonymousIdenticonDataUrl('12345', 64));
  });

  it('灰色の既定アイコンの URL は noAvatarFace()', () => {
    const img = imgWith(BLANK, false);
    showFaceOnError(img);
    img.dispatchEvent(new Event('error'));
    expect(img.src).toBe(noAvatarFace());
  });
});

describe('書き出す HTML の顔(faceOnErrorAttr と faceOnErrorScriptHtml)', () => {
  /** HTML の中の script を動かし、img の読み込みに失敗させる(happy-dom は書いた script を実行しない) */
  function failInReport(src, attr) {
    new Function(faceOnErrorScriptHtml().replace(/^<script>|<\/script>$/g, ''))();
    const holder = document.createElement('div');
    holder.innerHTML = `<img alt="" src="${src}" ${attr}>`;
    document.body.appendChild(holder);
    const img = holder.querySelector('img');
    img.dispatchEvent(new Event('error'));
    return img.getAttribute('src');
  }

  it.each([NICO, BLANK, 'https://yt4.ggpht.com/abc=s64', "https://example.invalid/a'b.jpg?x=1"])('%s は画面と同じゆっくり顔になる', (src) => {
    expect(failInReport(src, faceOnErrorAttr(src))).toBe(avatarFallbackFaceForUrl(src));
  });

  it.each(['UCabcdefghijklmnopqrstuv', 'tw:3000', '8793814177'])('%s の人は、URL が違っても画面の番号と同じ顔になる(ID は書かない)', (id) => {
    const src = 'https://yt4.ggpht.com/abc=s64';
    const attr = faceOnErrorAttr(src, id);
    expect(attr).not.toContain(id);
    const face = anonymousIdenticonDataUrl(personFaceKey(id), 64);
    expect(failInReport(src, attr)).toBe(face);
    expect(avatarFallbackFaceForUrl('https://yt4.ggpht.com/abc=s40', id)).toBe(face);
    const img = imgWith(src, true);
    showFaceOnError(img, id);
    expect(img.src).toBe(face);
  });

  it('画面では、あとから足した行の読めない顔も1つの見張りで替わる', () => {
    watchMarkedFaces(document);
    const holder = document.createElement('div');
    document.body.appendChild(holder);
    holder.innerHTML = `<img alt="" src="https://yt4.ggpht.com/abc=s64" ${faceOnErrorAttr('https://yt4.ggpht.com/abc=s64', 'tw:3000')}>`;
    holder.firstElementChild.dispatchEvent(new Event('error'));
    expect(holder.firstElementChild.getAttribute('src')).toBe(anonymousIdenticonDataUrl(personFaceKey('tw:3000'), 64));
  });

  it('印の無い絵(配信のサムネやギフト)は替えない', () => {
    expect(failInReport('https://example.invalid/gift.png', '')).toBe('https://example.invalid/gift.png');
  });

  it('埋め込みの絵(data:)は読み込みに失敗しないので、印を付けない', () => {
    expect(faceOnErrorAttr(noAvatarFace())).toBe('');
  });

  it('埋め込むスクリプトは途中で閉じず、大きさは12KB まで(顔を1枚ずつ持たせない)', () => {
    const html = faceOnErrorScriptHtml();
    expect(html.match(/<\/script/g)).toHaveLength(1);
    expect(html).not.toContain('<!--');
    expect(html.length).toBeLessThan(12_000);
  });

  it('スクリプトの使えない HTML では、本人の画像の下にゆっくり顔を敷く', () => {
    const holder = document.createElement('div');
    holder.innerHTML = `<span ${faceBackgroundStyleAttr(NICO)}></span>`;
    expect(holder.querySelector('span').getAttribute('style')).toBe(`background-image:url("${NICO}"),url("${avatarFallbackFaceForUrl(NICO)}")`);
  });
});
