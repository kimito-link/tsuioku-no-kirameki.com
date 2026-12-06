// AI っぽいコードの機械で見つけられる部分。正本は docs/policies/NO-AI-SLOP.md。
// 行に `slop-ok: 理由` があれば数えない(試験環境の分岐など、理由を書いて残すもの)。

const TIMING_DECL = /(?:transition|animation)[\w-]*\s*[:=]\s*['"`]?([^;}'"`\n]*)/gi;

const IMPLICIT_ROLE = {
  button: 'button', nav: 'navigation', main: 'main', header: 'banner', footer: 'contentinfo',
  ul: 'list', ol: 'list', li: 'listitem', a: 'link', dialog: 'dialog', form: 'form'
};

/** 秒・ミリ秒を ms に直して、体感で区別できない細かさか */
function isFineDuration(token) {
  const m = /^(\d*\.?\d+)(ms|s)$/.exec(token);
  if (!m) return false;
  const ms = Math.round(Number(m[1]) * (m[2] === 's' ? 1000 : 1));
  if (ms === 0) return false;
  return ms < 100 ? ms % 10 !== 0 : ms % 50 !== 0;
}

/** @type {{ id: string, label: string, test: (line: string) => number }[]} */
export const SLOP_RULES = [
  {
    id: 'color-comma',
    label: 'rgba(0, 0, 0, 0.5) のカンマ区切り → rgb(0 0 0 / 50%)',
    test: (line) => (line.match(/\b(?:rgba?|hsla?)\(\s*[\d.]+%?\s*,/g) || []).length
  },
  {
    id: 'media-minmax',
    label: '(max-width: 600px) → (width <= 600px) のレンジ構文',
    test: (line) => (line.match(/\((?:max|min)-(?:width|height)\s*:/g) || []).length
  },
  {
    id: 'fine-duration',
    label: '0.31s・310ms のような細かすぎる時間 → 0.3s',
    test: (line) => {
      let n = 0;
      for (const decl of line.matchAll(TIMING_DECL)) {
        for (const tok of decl[1].match(/\d*\.?\d+m?s\b/g) || []) if (isFineDuration(tok)) n += 1;
      }
      return n;
    }
  },
  {
    id: 'fine-scale',
    label: 'scale(1.078) のような細かすぎる倍率 → 1.1',
    test: (line) => (line.match(/scale[XYZ3d]*\(\s*-?\d*\.\d{3,}/g) || []).length
  },
  {
    id: 'div-dialog',
    label: 'role="dialog" の自作モーダル → <dialog>',
    test: (line) => (line.match(/(?<![[\w-])(?:role=["']dialog["']|aria-modal=)/g) || []).length
  },
  {
    id: 'redundant-role',
    label: '<button role="button"> など要素と同じ role の重ね',
    test: (line) =>
      [...line.matchAll(/<(\w+)\b[^>]*?\srole=["'](\w+)["']/g)].filter(([, el, role]) => IMPLICIT_ROLE[el] === role).length
  },
  {
    id: 'nav-label-repeat',
    label: '<nav aria-label="メインナビゲーション"> のように役割名を名前に重ねる',
    test: (line) => (line.match(/<nav\b[^>]*aria-label=["'][^"']*(?:ナビ|メニュー|nav|menu)/gi) || []).length
  },
  {
    id: 'supported-fallback',
    label: '主要ブラウザ対応済みの機能の有無で分岐する',
    test: (line) =>
      (line.match(/typeof\s+(?:ResizeObserver|IntersectionObserver|MutationObserver|AbortController|structuredClone|queueMicrotask|Promise|fetch|URLSearchParams|TextEncoder)\s*[!=]==?|['"](?:ResizeObserver|IntersectionObserver|MutationObserver|AbortController|fetch)['"]\s+in\s+(?:window|globalThis|self)/g) || []).length
  }
];

/** @param {string} text */
export function countSlop(text) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const line of text.split('\n')) {
    if (line.includes('slop-ok:')) continue;
    for (const rule of SLOP_RULES) {
      const n = rule.test(line);
      if (n) out[rule.id] = (out[rule.id] || 0) + n;
    }
  }
  return out;
}
