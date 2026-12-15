/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】拡張 UI の CSS で、同じ規則に文字色と背景が両方あるときの WCAG AA コントラスト
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】ポップアップ・横の欄・会場の文字コントラストのラチェット判定はこのファイルのみ
 *
 * 既知の不合格は baseline のキーに残し、新しい組か件数の増加だけを赤にする。
 */

/** @type {readonly string[]} */
export const CONTRAST_CSS_FILES = Object.freeze([
  'extension/popup.html',
  'extension/sidepanel.html',
  'extension/venue.html',
  'extension/yt-sidepanel.html',
  'extension/yt-venue.html'
]);

const NAMED = Object.freeze({
  black: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  green: [0, 128, 0],
  blue: [0, 0, 255],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  orange: [255, 165, 0],
  yellow: [255, 255, 0],
  transparent: null
});

/**
 * @param {number} n
 */
function channel(n) {
  const s = n / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/**
 * @param {{ r: number, g: number, b: number }} c
 */
function relLum(c) {
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/**
 * @param {{ r: number, g: number, b: number, a: number }} fg
 * @param {{ r: number, g: number, b: number, a: number }} bg
 */
export function contrastRatio(fg, bg) {
  const back = bg.a >= 1 ? bg : composite(bg, { r: 255, g: 255, b: 255, a: 1 });
  const front = fg.a >= 1 ? fg : composite(fg, back);
  const a = relLum(front);
  const b = relLum(back);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * @param {{ r: number, g: number, b: number, a: number }} fg
 * @param {{ r: number, g: number, b: number, a: number }} bg
 */
function composite(fg, bg) {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1
  };
}

/**
 * @param {string} raw
 * @returns {{ r: number, g: number, b: number, a: number } | null}
 */
export function parseCssColor(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'inherit' || s === 'unset' || s === 'initial' || s === 'currentcolor') return null;
  if (Object.prototype.hasOwnProperty.call(NAMED, s)) {
    const n = NAMED[/** @type {keyof typeof NAMED} */ (s)];
    return n ? { r: n[0], g: n[1], b: n[2], a: 1 } : null;
  }
  const hex = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = Number.parseInt(h.slice(0, 6), 16);
    const a = h.length === 8 ? Number.parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
  }
  const rgb = /^rgba?\(\s*([0-9.]+%?)\s*[, ]\s*([0-9.]+%?)\s*[, ]\s*([0-9.]+%?)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/i.exec(s);
  if (!rgb) return null;
  const part = (/** @type {string} */ v) => (String(v).endsWith('%') ? (Number.parseFloat(v) / 100) * 255 : Number.parseFloat(v));
  const alpha = rgb[4] == null ? 1 : String(rgb[4]).endsWith('%') ? Number.parseFloat(rgb[4]) / 100 : Number.parseFloat(rgb[4]);
  if (![part(rgb[1]), part(rgb[2]), part(rgb[3]), alpha].every((n) => Number.isFinite(n))) return null;
  return { r: part(rgb[1]), g: part(rgb[2]), b: part(rgb[3]), a: alpha };
}

/**
 * @param {string} value
 * @param {Map<string, string>} vars
 * @param {number} [depth]
 * @returns {string}
 */
function resolveVars(value, vars, depth = 0) {
  if (depth > 6) return value;
  return value.replace(/var\(\s*(--[a-z0-9_-]+)\s*(?:,\s*([^)]+))?\)/gi, (_m, name, fallback) => {
    const got = vars.get(String(name).toLowerCase());
    const next = got != null && got !== '' ? got : String(fallback || '').trim();
    return resolveVars(next, vars, depth + 1);
  });
}

/**
 * @param {string} css
 * @returns {Map<string, string>}
 */
function customProps(css) {
  /** @type {Map<string, string>} */
  const vars = new Map();
  for (const block of css.matchAll(/(?::root|html)\s*\{([^{}]*)\}/gi)) {
    for (const decl of block[1].split(';')) {
      const m = /^\s*(--[a-z0-9_-]+)\s*:\s*([^;]+)$/i.exec(decl.trim());
      if (m) vars.set(m[1].toLowerCase(), m[2].trim());
    }
  }
  for (const [name, value] of vars) vars.set(name, resolveVars(value, vars));
  return vars;
}

/**
 * @param {string} body
 * @param {string} prop
 */
function decl(body, prop) {
  const re = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i');
  const m = re.exec(`;${body}`);
  return m ? m[1].trim() : '';
}

/**
 * @param {string} background
 * @param {Map<string, string>} vars
 */
function backgroundColorOf(background, vars) {
  const resolved = resolveVars(background, vars).trim();
  if (!resolved || /gradient\(|url\(/i.test(resolved)) {
    const first = resolved.split(/\s+/)[0];
    return parseCssColor(first);
  }
  return parseCssColor(resolved.split(/\s+/)[0]);
}

/**
 * @param {string} body
 */
function aaThreshold(body) {
  const size = /font-size\s*:\s*([0-9.]+)(px|rem)/i.exec(body);
  const px = size ? (size[2].toLowerCase() === 'rem' ? Number(size[1]) * 16 : Number(size[1])) : 16;
  const weight = /font-weight\s*:\s*([^;]+)/i.exec(body);
  const bold = weight ? /bold|[6-9]00/.test(weight[1]) : false;
  if (px >= 24 || (bold && px >= 18.66)) return 3;
  return 4.5;
}

/**
 * style 要素の中身だけを連結する（インライン style 属性は画面の地色なので対にしない）。
 * @param {string} html
 * @returns {string}
 */
export function cssFromHtml(html) {
  const parts = [];
  for (const m of String(html || '').matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) parts.push(m[1]);
  return parts.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * @param {string} css
 * @param {string} file
 * @returns {string[]} 不合格の組キー（file|selector|color|background|ratio）
 */
export function failingContrastKeys(css, file) {
  const vars = customProps(css);
  /** @type {string[]} */
  const keys = [];
  const rules = css.matchAll(/([^{}@]+)\{([^{}]*)\}/g);
  for (const rule of rules) {
    const selector = rule[1].replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!selector || selector.startsWith('@')) continue;
    const body = rule[2];
    const colorRaw = decl(body, 'color');
    const bgRaw = decl(body, 'background-color') || decl(body, 'background');
    if (!colorRaw || !bgRaw) continue;
    const fg = parseCssColor(resolveVars(colorRaw, vars).split('!')[0].trim());
    const bg = backgroundColorOf(bgRaw.split('!')[0], vars);
    if (!fg || !bg) continue;
    const ratio = contrastRatio(fg, bg);
    const need = aaThreshold(body);
    if (ratio + 1e-6 >= need) continue;
    const color = resolveVars(colorRaw, vars).split('!')[0].trim();
    const background = (decl(body, 'background-color') || decl(body, 'background')).split('!')[0].trim();
    keys.push(`${file}|${selector}|${color}|${background}|${ratio.toFixed(2)}<${need}`);
  }
  keys.sort();
  return keys;
}

/**
 * :hover で背景だけを固定色に変え、文字色を書かない規則の検査。
 * 元の規則にも固定の文字色が無い（テーマの --nl-text を継承する）と、ダーク系の枠では
 * 「明るい背景＋明るい文字」になり、マウスを乗せた瞬間に文字が消える
 * （2026-12-15 `#userRoomList li.room-card:hover { background: #eef6ff }` の実損）。
 * 上の failingContrastKeys は同じ規則に文字色と背景が揃うときしか測れないので、その抜けを埋める。
 * @param {string} css
 * @param {string} file
 * @param {readonly string[]} themeTextColors 各テーマの --nl-text（固定色）
 * @returns {string[]} 不合格キー（file|hover-bg-theme-text|selector|text|background|ratio）
 */
export function hoverBackgroundThemeTextKeys(css, file, themeTextColors) {
  const rules = [...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((sel) => sel.replace(/\s+/g, ' ').trim()),
    body: m[2]
  }));
  /** @param {string} sel */
  const baseColor = (sel) => {
    let found = '';
    for (const r of rules) if (r.selectors.includes(sel)) found = decl(r.body, 'color') || found;
    return found;
  };
  /** @type {string[]} */
  const keys = [];
  for (const r of rules) {
    const bgRaw = (decl(r.body, 'background-color') || decl(r.body, 'background')).split('!')[0].trim();
    if (!bgRaw || decl(r.body, 'color') || /var\(|gradient\(|url\(|color-mix\(/i.test(bgRaw)) continue;
    const bg = parseCssColor(bgRaw.split(/\s+/)[0]);
    if (!bg || bg.a < 0.5) continue;
    for (const sel of r.selectors) {
      if (!sel.includes(':hover')) continue;
      const base = sel.replace(/:hover/g, '').trim();
      // BEM の修飾子（.x--link）は元の部品（.x）と同じ要素に付くので、その文字色も見る
      const own = baseColor(base) || baseColor(base.replace(/--[\w-]+$/, ''));
      // 元の規則が固定色・inherit・currentColor を持つなら、テーマに揺れない（別の検査の範囲）
      if (own && !/var\(/i.test(own)) continue;
      for (const text of themeTextColors) {
        const fg = parseCssColor(text);
        if (!fg) continue;
        const ratio = contrastRatio(fg, bg);
        if (ratio + 1e-6 >= 3) continue;
        keys.push(`${file}|hover-bg-theme-text|${sel.slice(0, 160)}|${text}|${bgRaw}|${ratio.toFixed(2)}<3`);
      }
    }
  }
  keys.sort();
  return keys;
}

/**
 * @param {readonly string[]} current
 * @param {readonly string[]} baseline
 * @returns {{ ok: boolean, novel: { key: string, current: number, baseline: number }[], currentTotal: number, baselineTotal: number }}
 */
export function judgeContrastRatchet(current, baseline) {
  /** @param {readonly string[]} list */
  const tally = (list) => {
    /** @type {Map<string, number>} */
    const m = new Map();
    for (const k of list) m.set(k, (m.get(k) || 0) + 1);
    return m;
  };
  const cur = tally(current);
  const base = tally(baseline);
  /** @type {{ key: string, current: number, baseline: number }[]} */
  const novel = [];
  for (const [key, n] of cur) {
    const b = base.get(key) || 0;
    if (n > b) novel.push({ key, current: n, baseline: b });
  }
  novel.sort((a, b) => a.key.localeCompare(b.key));
  return {
    ok: novel.length === 0 && current.length <= baseline.length,
    novel,
    currentTotal: current.length,
    baselineTotal: baseline.length
  };
}

/**
 * 2026-12-10(りんく「このみずらさは」「全体でみて」): 画面に実際に出ている文字1つの読みやすさ。
 * CSS の同じ規則だけを見る failingContrastKeys では、親から受け継いだ地(透明な吹き出しの下の暗い欄など)が見えない。
 * 実ブラウザで読んだ「文字色」「内側から順の地の色」をここで重ねて比べる(数え方の正本)。
 * @param {{ fg: number[], bgs: number[][][], opacity?: number, fontSize?: number, fontWeight?: number, glyph?: boolean }} item
 *   色は [r,g,b,a](0〜255・a は 0〜1)。bgs は文字の要素から外側への層。1層は色の候補の並び
 *   (単色は1つ・グラデーションは止まりの色それぞれ=いちばん読みにくい組で判定)。最後まで透けたら白の上
 * @returns {{ ratio: number, need: number, ok: boolean }}
 */
export function renderedTextContrast(item) {
  const toC = (/** @type {number[]} */ v) => ({ r: v[0], g: v[1], b: v[2], a: v[3] == null ? 1 : v[3] });
  /** @type {{ r: number, g: number, b: number, a: number }[]} */
  let backs = [{ r: 255, g: 255, b: 255, a: 1 }];
  for (const layer of [...(item.bgs || [])].reverse()) {
    /** @type {{ r: number, g: number, b: number, a: number }[]} */
    const next = [];
    for (const raw of layer) {
      const c = toC(raw);
      for (const b of backs) next.push(c.a <= 0 ? b : c.a >= 1 ? c : composite(c, b));
    }
    backs = next.slice(0, 16);
  }
  const f = toC(item.fg);
  const op = item.opacity == null ? 1 : item.opacity;
  const ratio = Math.min(...backs.map((b) => contrastRatio({ ...f, a: f.a * op }, b)));
  const size = Number(item.fontSize) || 16;
  const bold = (Number(item.fontWeight) || 400) >= 700;
  // WCAG: 大きい文字(24px 以上・太字は約 18.66px 以上)と文字でない印(glyph)は 3、それ以外は 4.5
  const need = item.glyph || size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
  return { ratio, need, ok: ratio + 1e-6 >= need };
}
