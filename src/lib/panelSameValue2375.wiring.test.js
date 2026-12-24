// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { setPropIfChanged, setTextFromSourceIfChanged, setTextIfChanged } from './domWriteIfChanged.js';

/**
 * 0.1.2375: 横の欄(全サービス共通)が、コメントが流れる間の描き直しのたびに、配信タイトル・配信者の帯・記録カード・
 *   コメント欄・吹き出し・応援レーンの見出しなどを【同じ値のまま】書き直していた。
 *   計器(scripts/measure-panel-rewrites.mjs・Kick・CPU 4倍・0.5秒ごと2件): 5秒あたり約1,250回の書き換えのうち約870回が同じ値。
 *   同じなら書かない・違えば必ず書く、を固定する。
 */
const read = (rel) => readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
/** @param {string} src @param {string} head */
const fnBody = (src, head) => {
  const i = src.indexOf(head);
  expect(i, head).toBeGreaterThan(-1);
  return strip(src.slice(i, src.indexOf('\n}\n', i)));
};

/** @param {Node} root @param {() => void} fn */
const countMutations = async (root, fn) => {
  const recs = [];
  const mo = new MutationObserver((l) => recs.push(...l));
  mo.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
  fn();
  await Promise.resolve();
  recs.push(...mo.takeRecords());
  mo.disconnect();
  return recs.length;
};

describe('同じ値なら書かない部品(0.1.2375)', () => {
  it('setTextIfChanged: 数も文字にして比べる・null は空', async () => {
    const el = document.createElement('span');
    expect(setTextIfChanged(el, /** @type {any} */ (228))).toBe(true);
    expect(await countMutations(el, () => setTextIfChanged(el, /** @type {any} */ (228)))).toBe(0);
    expect(setTextIfChanged(el, /** @type {any} */ (null))).toBe(true);
    expect(el.childNodes.length).toBe(0);
    expect(await countMutations(el, () => setTextIfChanged(el, ''))).toBe(0);
  });
  it('setTextIfChanged: 文字が同じでも形が違えば(子要素あり)従来どおり書く', () => {
    const el = document.createElement('div');
    el.innerHTML = '<b>12</b>';
    expect(setTextIfChanged(el, '12')).toBe(true);
    expect(el.innerHTML).toBe('12');
  });
  it('setPropIfChanged: disabled を同じ値で入れ直さない・違えば書く', async () => {
    const b = document.createElement('button');
    expect(setPropIfChanged(b, 'disabled', true)).toBe(true);
    expect(await countMutations(b, () => setPropIfChanged(b, 'disabled', true))).toBe(0);
    expect(setPropIfChanged(b, 'disabled', false)).toBe(true);
    expect(b.hasAttribute('disabled')).toBe(false);
  });
  it('setTextFromSourceIfChanged: 書いた後の言い換えを書き戻さない・元の文が変われば書く・消されたら書き直す', async () => {
    const el = document.createElement('summary');
    expect(setTextFromSourceIfChanged(el, 'ギフト履歴（未取得）')).toBe(true);
    el.firstChild.data = 'ギフト履歴（まだ）'; // 言い換え
    expect(await countMutations(el, () => setTextFromSourceIfChanged(el, 'ギフト履歴（未取得）'))).toBe(0);
    expect(el.textContent).toBe('ギフト履歴（まだ）');
    expect(setTextFromSourceIfChanged(el, 'ギフト履歴（3件）')).toBe(true);
    expect(el.textContent).toBe('ギフト履歴（3件）');
    el.textContent = '';
    expect(setTextFromSourceIfChanged(el, 'ギフト履歴（3件）')).toBe(true);
  });
});

describe('横の欄の見回りで毎回通る所は部品経由(0.1.2375)', () => {
  const pe = read('src/extension/popup-entry.js');
  it('配信が無いあいだの配信タイトル・配信者・帯(clearWatchMetaCard)', () => {
    const b = fnBody(pe, 'function clearWatchMetaCard(');
    expect(b).toContain("setTextIfChanged(title, '-')");
    expect(b).toContain("setTextIfChanged(broadcaster, '-')");
    expect(b).toContain("setHiddenIfChanged($('casterBanner'), true)");
    expect(b).not.toMatch(/\b(title|broadcaster)\.textContent\s*=/);
    expect(b).not.toMatch(/\b(wrap|thumb|audience)\.hidden\s*=/);
  });
  it('イベントの帯を隠す・記録カード・コメント欄', () => {
    expect(fnBody(pe, 'function paintOfficialEventBannerCard(')).toContain('setHiddenIfChanged(card, true)');
    const count = fnBody(pe, 'function setCountDisplay(');
    expect(count).toContain('setTextWithLoading(countEl, text)');
    expect(count).not.toMatch(/officialEl\.hidden\s*=/);
    const compose = fnBody(pe, 'function paintCommentComposeUi(');
    expect(compose).toContain("setPropIfChanged(postBtn, 'disabled'");
    expect(compose).not.toMatch(/\.setAttribute\(\s*'aria-(busy|describedby)'/);
  });
  it('ニコ生以外で隠されている「ギフトランキング取得」の案内を出し直さない(取り合いの元)', () => {
    const b = fnBody(pe, 'async function refreshGiftRankingFetchPrompt(');
    expect(b).toMatch(/if \(prompt\.dataset\.nlPlatformHide !== '1'\) \{\s*setHiddenIfChanged\(prompt, false\)/);
  });
  it('応援レーンの隠す・出すは部品経由', () => {
    const dom = strip(read('src/extension/story/renderStoryUserLaneDom.js'));
    expect(dom).not.toMatch(/^\s*(?:if \(\w+\) )?\w+\.hidden = (true|false);$/m);
  });
  it('レーン見出しの印・匿名の顔の鍵は同じなら書かない', () => {
    const chrome = read('src/lib/platform/platformMetricChrome.js');
    expect(chrome).toContain('if (el.dataset && el.dataset.nlSetLabel !== text) el.dataset.nlSetLabel = text;');
    expect(read('src/lib/avatarPartsComposer.js')).toContain('if (img.dataset.nlAnonymousAvatarKey !== key) img.dataset.nlAnonymousAvatarKey = key;');
  });
});
