/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fallback from './avatarFallbackFromUrl.js';
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { failInlineImg } from '../../tests/helpers/failInlineImg.js';
import { avatarFallbackFaceForUrl, noAvatarFace } from './avatarFallbackFromUrl.js';
import { faceOnErrorAttr, showFaceOnError } from './faceOnError.js';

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

describe('faceOnErrorAttr', () => {
  it('先頭に空白が無く、属性の値に生の引用符と < が出ず、DOM の error で正本の顔になる', () => {
    const attr = faceOnErrorAttr(NICO);
    expect(/^\s/.test(attr)).toBe(false);
    expect(attr.startsWith('onerror="')).toBe(true);
    expect(attr.endsWith('"')).toBe(true);
    const value = attr.slice('onerror="'.length, -1);
    expect(value.includes('"')).toBe(false);
    expect(value.includes('<')).toBe(false);
    const holder = document.createElement('div');
    holder.innerHTML = `<img alt="" src="${NICO}" ${attr}>`;
    document.body.appendChild(holder);
    const img = holder.querySelector('img');
    failInlineImg(img);
    expect(img.getAttribute('src')).toBe(avatarFallbackFaceForUrl(NICO));
  });

  it('埋め込みの絵(data:)は読み込みに失敗しないので、何も付けない(レポートを太らせない)', () => {
    expect(faceOnErrorAttr(noAvatarFace())).toBe('');
  });

  it('顔の data URL に引用符が入っていても JS の文字列が壊れない', () => {
    const face = "data:image/svg+xml,'<svg>'";
    vi.spyOn(fallback, 'avatarFallbackFaceForUrl').mockReturnValue(face);
    const attr = faceOnErrorAttr('https://example.invalid/quoted.jpg');
    const value = attr.slice('onerror="'.length, -1);
    expect(value.includes('"')).toBe(false);
    expect(value.includes('<')).toBe(false);
    const holder = document.createElement('div');
    holder.innerHTML = `<img alt="" src="https://example.invalid/quoted.jpg" ${attr}>`;
    document.body.appendChild(holder);
    const img = holder.querySelector('img');
    failInlineImg(img);
    expect(img.getAttribute('src')).toBe(face);
  });
});
