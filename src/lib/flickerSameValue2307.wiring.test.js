// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { setHiddenIfChanged, setTextIfChanged } from './domWriteIfChanged.js';
import { bindCasterThumbElement } from '../extension/popup/broadcasterCasterThumb.js';

/**
 * v0.1.2307: 会場と横の欄が、中身が同じなのに数秒おきに書き直していた(2026-11-30 実測: 90秒で題・サムネ・配信者の帯が各約400回、
 *   会場の件数の行とボタンが約5秒おき)。同じなら書かない・違えば必ず書く、を固定する。
 */
const read = (rel) => readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

/** @param {Node} root */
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

describe('setTextIfChanged / setHiddenIfChanged', () => {
  it('同じ文字・同じ hidden なら書かない、違えば書く', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    expect(setTextIfChanged(el, 'a')).toBe(true);
    expect(setHiddenIfChanged(el, true)).toBe(true);
    expect(await countMutations(el, () => { setTextIfChanged(el, 'a'); setHiddenIfChanged(el, true); })).toBe(0);
    expect(setTextIfChanged(el, 'b')).toBe(true);
    expect(el.textContent).toBe('b');
    expect(setHiddenIfChanged(el, false)).toBe(true);
    expect(el.hidden).toBe(false);
    expect(setTextIfChanged(null, 'x')).toBe(false);
  });
});

describe('配信者のサムネは同じ元の画像なら src を入れ直さない', () => {
  it('2回目の同じ依頼では書かない・代わりの画像に切り替わった後も元へ戻さない', async () => {
    const img = document.createElement('img');
    document.body.appendChild(img);
    const target = { pageUrl: 'https://www.youtube.com/@a', name: 'a', iconUrl: 'https://yt3.ggpht.com/a.jpg' };
    bindCasterThumbElement(img, target);
    const first = img.getAttribute('src');
    expect(first).toBeTruthy();
    expect(await countMutations(img, () => bindCasterThumbElement(img, target))).toBe(0);
    img.setAttribute('src', 'fallback.png');
    bindCasterThumbElement(img, target);
    expect(img.getAttribute('src')).toBe('fallback.png');
    bindCasterThumbElement(img, { ...target, iconUrl: 'https://yt3.ggpht.com/b.jpg' });
    expect(img.getAttribute('src')).not.toBe('fallback.png');
  });
});

describe('配線: 横の欄の動画カードと会場の件数の行は同値スキップを通る', () => {
  const popup = strip(read('src/extension/popup-entry.js'));
  const a = popup.indexOf('function renderWatchMetaCard(');
  const card = popup.slice(a, popup.indexOf('const audienceVm', a));
  it('題・配信者・サムネ・配信者の帯を生の代入で書いていない', () => {
    expect(card).not.toMatch(/title\.textContent\s*=/);
    expect(card).not.toMatch(/broadcaster\.textContent\s*=/);
    expect(card).not.toMatch(/thumb\.src\s*=/);
    expect(card).not.toMatch(/casterNameEl\.textContent\s*=/);
    expect(card).not.toMatch(/\.href\s*=/);
    expect(card).toContain('setTextIfChanged(title, titleText)');
    expect(card).toContain("setAttrIfChanged(thumb, 'src', thumbnail)");
    expect(card).toContain('tags.dataset.nlTagSig');
  });
  it('読み上げボタンの title は言い換え前の値で比べる', () => {
    const b = popup.indexOf('function syncVoiceCommentButton(');
    const body = popup.slice(b, popup.indexOf('\n}\n', b));
    expect(body).not.toMatch(/\.title\s*=/);
    expect((body.match(/setAttrFromSourceIfChanged\(/g) || []).length).toBe(2);
  });
  it('会場の件数の行は sig が同じなら作り直さない', () => {
    const v = strip(read('src/extension/venueVideoGrid.js'));
    const f = v.slice(v.indexOf('const paintFeedBar'), v.indexOf('const showMoreSeats'));
    expect(f).toContain('if (sig === videoGridFeedSig) return;');
    expect(f).not.toMatch(/videoGridMore\.textContent\s*=/);
    expect(f).toContain('setTextIfChanged(videoGridMore');
    const t = v.slice(v.indexOf('const syncVenueTitle'), v.indexOf('const setVideoGridOn'));
    expect(t).not.toMatch(/el\.textContent\s*=/);
  });
});

describe('配線: YouTube のコメントが増えたら版ガード付きで1回だけ送る', () => {
  it('commentFeed.version() が前回送った版より大きいときだけ sendMeta', () => {
    const c = strip(read('extension-youtube/src/content-chat-entry.js'));
    expect(c).toMatch(/if \(commentFeed\.accept\(d\)\) \{[\s\S]{0,600}?const v = commentFeed\.version\(\);\s*if \(v > feedVersionSent\) \{\s*feedVersionSent = v;\s*sendMeta\(\);/); // v0.1.2310: 間に保存へ渡す行が入る
    expect(c).toContain('setInterval(sendMeta, 5000)');
  });
});
