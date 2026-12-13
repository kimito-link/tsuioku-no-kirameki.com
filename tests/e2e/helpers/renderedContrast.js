// renderedContrast.js — 画面に実際に出ている文字を全部拾い、文字色と(受け継いだ)地の色を読む。
//   判定は src/lib/cssContrastRatchet.js の renderedTextContrast(正本)。ここは読むだけ。
//   地に画像・グラデーションがある所は色が決まらないので数えない(unknown)。
import { renderedTextContrast } from '../../../src/lib/cssContrastRatchet.js';

/**
 * @param {import('@playwright/test').Page | import('@playwright/test').Frame} target
 * @param {string} [rootSelector]
 */
export async function readRenderedText(target, rootSelector = 'body') {
  return target.evaluate((sel) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    /** @param {string} css */
    const rgba = (css) => {
      if (!css || css === 'transparent' || css === 'rgba(0, 0, 0, 0)') return [0, 0, 0, 0];
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = '#000';
      cx.fillStyle = css;
      cx.fillRect(0, 0, 1, 1);
      const d = cx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    /** @param {Element} el */
    const parentOf = (el) => el.parentElement || (/** @type {any} */ (el.getRootNode())).host || null;
    /** @param {Element} el */
    const pathOf = (el) => {
      const parts = [];
      for (let e = el; e && parts.length < 4; e = parentOf(e)) {
        const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
        parts.unshift(e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`);
      }
      return parts.join(' > ');
    };
    const out = [];
    /** @param {Node} root */
    const walk = (root) => {
      const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = it.currentNode; n; n = it.nextNode()) {
        if (n.nodeType === 1 && /** @type {Element} */ (n).shadowRoot) walk(/** @type {Element} */ (n).shadowRoot);
        if (n.nodeType !== 3) continue;
        const text = (n.textContent || '').trim();
        // 絵文字だけの文字は自分の色で描かれる=文字色と地で測れない
        if (!text || !text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D\s]/gu, '')) continue;
        const el = n.parentElement;
        if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(el.tagName)) continue;
        // 押せない(無効)部品の文字は WCAG の対象外
        if (el.closest(':disabled, [aria-disabled="true"]')) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        const box = r.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility !== 'visible' || cs.clipPath === 'inset(50%)') continue;
        let opacity = 1;
        const bgs = [];
        let unknown = false;
        let hidden = false;
        for (let e = el; e; e = parentOf(e)) {
          const s = getComputedStyle(e);
          if (s.display === 'none') { hidden = true; break; }
          opacity *= Number(s.opacity) || 0;
          // 1層 = 色の候補(単色は1つ・グラデーションは色の止まりそれぞれ)。画像の地は色が決まらない。
          //   要素の地 → その上に ::before/::after で敷いた地(会場の暗い板など)→ 子の順に重なる。内側から並べる
          /** @type {CSSStyleDeclaration[]} */
          const paints = [];
          for (const pseudo of ['::after', '::before']) {
            const ps = getComputedStyle(e, pseudo);
            if (ps.content !== 'none' && ps.content !== 'normal' && /absolute|fixed/.test(ps.position) && ps.display !== 'none') paints.push(ps);
          }
          paints.push(s);
          let opaque = false;
          for (const ps of paints) {
            const img = ps.backgroundImage || 'none';
            if (img !== 'none') {
              if (/url\(/.test(img)) { unknown = true; break; }
              const stops = img.match(/(?:rgba?|color|hsla?)\([^()]*\)|#[0-9a-f]{3,8}\b/gi) || [];
              if (stops.length) bgs.push(stops.map(rgba));
              if (stops.length && bgs[bgs.length - 1].every((c) => c[3] >= 1)) { opaque = true; break; }
            }
            const layer = [rgba(ps.backgroundColor)];
            bgs.push(layer);
            if (layer[0][3] >= 1) { opaque = true; break; }
          }
          if (unknown || opaque) break;
        }
        if (hidden || opacity < 0.05 || unknown) continue;
        out.push({
          path: pathOf(el),
          text: text.slice(0, 40),
          fg: rgba(cs.color),
          bgs,
          opacity,
          fontSize: Number.parseFloat(cs.fontSize),
          fontWeight: Number(cs.fontWeight) || 400,
          // 文字や数字の無い印(♡ ✓ ↻ など)は WCAG の「文字でない部品」= 3:1
          glyph: !/[\p{L}\p{N}]/u.test(text),
        });
      }
    };
    const root = document.querySelector(sel);
    if (root) walk(root);
    return out;
  }, rootSelector);
}

/**
 * 読みにくい文字だけ(同じ場所・同じ色の組は1つにまとめる)
 * @param {Awaited<ReturnType<typeof readRenderedText>>} items
 */
export function lowContrastText(items) {
  const seen = new Map();
  for (const it of items) {
    const v = renderedTextContrast(it);
    if (v.ok) continue;
    const key = `${it.path}|${it.fg.join(',')}`;
    if (!seen.has(key)) seen.set(key, { path: it.path, text: it.text, ratio: Number(v.ratio.toFixed(2)), need: v.need, color: `rgb(${it.fg.join(' ')})`, opacity: Number(it.opacity.toFixed(2)) });
  }
  return [...seen.values()];
}

/**
 * 人のタイルで ID の行と名前の行が同じ文字のもの(2重に見える)
 * @param {import('@playwright/test').Page | import('@playwright/test').Frame} target
 */
export async function duplicateTileNames(target) {
  return target.evaluate(() => {
    const norm = (/** @type {string} */ v) => v.normalize('NFKC').trim().replace(/^@/, '').toLowerCase();
    const out = [];
    const walk = (/** @type {ParentNode} */ root) => {
      for (const meta of root.querySelectorAll('.nl-story-userlane-meta')) {
        const id = meta.querySelector('.nl-story-userlane-meta__id')?.textContent || '';
        const name = meta.querySelector('.nl-story-userlane-meta__name')?.textContent || '';
        if (norm(id) && norm(id) === norm(name)) out.push(name);
      }
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
    };
    walk(document);
    return out;
  });
}
