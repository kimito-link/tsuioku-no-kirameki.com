// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { anonymousIdenticonDataUrl, identiconKeysByUrl } from './anonymousIdenticon.js';
import { avatarFallbackFaceForUrl } from './avatarFallbackFromUrl.js';
import { faceOnErrorAttr, faceOnErrorScriptHtml } from './faceOnError.js';
import { clearFaceNamesForTest, letterFaceSvg, letterOfName, noteFaceName, noteFaceNamesFromProfiles } from './letterFace.js';
import { panelNumberForPerson } from './personFaceKey.js';

const id = panelNumberForPerson('login:mochi_neko');
const svgOf = (/** @type {string} */ url) => decodeURIComponent(url.slice(url.indexOf(',') + 1));
beforeEach(clearFaceNamesForTest);

describe('letterFace', () => {
  it('名前の頭の1文字を大文字で返す', () => {
    expect(letterOfName('mochi_neko', id)).toBe('M');
    expect(letterOfName('さくらもち', id)).toBe('さ');
    expect(letterOfName('@kaito', id)).toBe('K');
    expect(letterOfName('@kaito', '@kaito')).toBe('K');
  });

  it('記号で始まる名前は最初の文字、記号や絵文字だけの名前は壊れない1文字', () => {
    expect(letterOfName('★ゆき', id)).toBe('ゆ');
    expect(letterOfName('👨‍👩‍👧👨‍👩‍👧', id)).toBe('👨‍👩‍👧');
  });

  it('本人が付けた名前が無い人は、今までの顔の絵のまま', () => {
    const face = anonymousIdenticonDataUrl('12345678');
    for (const name of ['', '匿名', '匿名12', 'ゲスト', 'user 0539Z74OJ13', 'u/12345678', '（未取得）', '12345678']) {
      noteFaceName('12345678', name);
      expect(anonymousIdenticonDataUrl('12345678'), name).toBe(face);
    }
    noteFaceName('a:abcdefgh1234', 'なまえ');
    expect(svgOf(anonymousIdenticonDataUrl('a:abcdefgh1234'))).not.toContain('<text');
  });

  it('横の欄の番号とレポートのサービスの ID で、同じ人は同じ丸。人が違えば色が分かれる', () => {
    noteFaceName('login:mochi_neko', 'mochi_neko');
    const face = anonymousIdenticonDataUrl(id);
    expect(svgOf(face)).toContain('>M</text>');
    expect(anonymousIdenticonDataUrl('login:mochi_neko')).toBe(face);
    const fills = Array.from({ length: 40 }, (_, i) => {
      noteFaceName(`login:m${i}`, `m${i}`);
      return /fill="(#\w+)"/.exec(svgOf(anonymousIdenticonDataUrl(`login:m${i}`)))?.[1];
    });
    expect(new Set(fills).size).toBeGreaterThan(8);
  });

  it('あとから別の名前が来ても、丸の文字は変わらない', () => {
    noteFaceNamesFromProfiles({ [id]: { nickname: 'mochi_neko' } });
    noteFaceName(id, 'もちねこ');
    expect(svgOf(anonymousIdenticonDataUrl(id))).toContain('>M</text>');
  });

  it('小さい顔の絵に替える一覧には入らない', () => {
    noteFaceName(id, 'mochi_neko');
    expect(identiconKeysByUrl().has(anonymousIdenticonDataUrl(id))).toBe(false);
  });

  it('アイコンが読めなかったときも同じ丸。書き出したレポートの中でも同じ絵になる', () => {
    noteFaceName('login:mochi_neko', '"<mochi');
    noteFaceName('12345678', 'たけのこ');
    for (const [src, key] of [['https://example.com/a.png', 'login:mochi_neko'], ['https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/12345678.jpg', '12345678']]) {
      const face = avatarFallbackFaceForUrl(src, key);
      expect(svgOf(face)).toContain('<text');
      document.body.innerHTML = `<img src="${src}" ${faceOnErrorAttr(src, key)}>`;
      const img = /** @type {HTMLImageElement} */ (document.querySelector('img'));
      const code = faceOnErrorScriptHtml().replace(/<\/?script>/g, '');
      /** @type {(e: { target: Element }) => void} */
      let onError = () => {};
      new Function('document', code)({ addEventListener: (/** @type {string} */ _t, /** @type {any} */ cb) => { onError = cb; } });
      onError({ target: img });
      expect(img.getAttribute('src')).toBe(face);
    }
  });

  it('文字は絵の中で命令にならない', () => {
    expect(letterFaceSvg('<', 0)).toContain('>&lt;</text>');
  });

  it('どの色でも白い文字が読める', () => {
    for (let seed = 0; seed < 12; seed += 1) {
      const c = String(/fill="(#\w+)"/.exec(letterFaceSvg('M', seed))?.[1]);
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(c.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05), c).toBeGreaterThanOrEqual(4.5);
    }
  });
});
