/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ポップアップ・横の欄・会場・紹介ページの文言が、更新履歴と同じ禁止語に当たるか
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】画面文言の禁止語（有料・LINE・紹介）の検出はこのファイルのみ
 *
 * 禁止語の正規表現は whatsNewNotice.js の CHANGELOG_NOTE_FORBIDDEN をそのまま使う。
 * マーケ分析レポート（マーケ HTML）は有料の語だけ対象外。LINE と紹介はレポートでも対象。
 */

import { CHANGELOG_NOTE_FORBIDDEN } from './whatsNewNotice.js';

/** 更新履歴の禁止語のうち、画面文言ゲートが使う3つ。 */
export const UI_FORBIDDEN_WORDING = Object.freeze(
  CHANGELOG_NOTE_FORBIDDEN.filter((rule) =>
    rule.label === '「有料」' || rule.label === 'LINE' || rule.label === '紹介・リファラル'
  )
);

/** 有料の語を許す面（マーケ分析レポート）。 */
export const PAID_WORDING_LABEL = '「有料」';

/**
 * ポップアップ・横の欄・会場・紹介LP・マーケレポート（有料だけ例外）。
 * kind: html は見える文字と title / aria-label / alt / placeholder。js は文字列リテラル。
 * @type {readonly { file: string, kind: 'html' | 'js', marketingReport: boolean }[]}
 */
export const FORBIDDEN_WORDING_SURFACES = Object.freeze([
  Object.freeze({ file: 'extension/popup.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'extension/sidepanel.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'extension/yt-sidepanel.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'extension/venue.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'extension/yt-venue.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'src/extension/popup-entry.js', kind: 'js', marketingReport: false }),
  Object.freeze({ file: 'src/extension/venue-entry.js', kind: 'js', marketingReport: false }),
  Object.freeze({ file: 'src/extension/venueBar.js', kind: 'js', marketingReport: false }),
  Object.freeze({ file: 'src/lib/platform/platformMetrics.js', kind: 'js', marketingReport: false }),
  Object.freeze({ file: 'tsuioku-no-kirameki/index.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'tsuioku-no-kirameki/features.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'tsuioku-no-kirameki/guide.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'tsuioku-no-kirameki/report.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'tsuioku-no-kirameki/records.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'tsuioku-no-kirameki/story.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'tsuioku-no-kirameki/privacy.html', kind: 'html', marketingReport: false }),
  Object.freeze({ file: 'extension/marketing-export.html', kind: 'html', marketingReport: true }),
  Object.freeze({ file: 'extension/yt-marketing-export.html', kind: 'html', marketingReport: true }),
  Object.freeze({ file: 'src/extension/marketing-export-entry.js', kind: 'js', marketingReport: true })
]);

/**
 * @param {string} html
 * @returns {string[]}
 */
export function extractUiStringsFromHtml(html) {
  const noComments = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ');
  /** @type {string[]} */
  const attrs = [];
  const attrRe = /\b(?:title|aria-label|alt|placeholder)\s*=\s*"([^"]*)"/gi;
  for (const m of noComments.matchAll(attrRe)) attrs.push(m[1]);
  const attrReSq = /\b(?:title|aria-label|alt|placeholder)\s*=\s*'([^']*)'/gi;
  for (const m of noComments.matchAll(attrReSq)) attrs.push(m[1]);
  const bare = noComments
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return [bare, ...attrs].map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/**
 * コメントを除いた文字列リテラル（テンプレートの静的部分を含む）。
 * @param {string} src
 * @returns {string[]}
 */
export function extractUiStringsFromJs(src) {
  const s = String(src || '');
  /** @type {string[]} */
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') {
      i = s.indexOf('\n', i);
      if (i < 0) break;
      continue;
    }
    if (c === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      i = end < 0 ? s.length : end + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      const lit = readQuoted(s, i, c);
      out.push(lit.value);
      i = lit.end;
      continue;
    }
    if (c === '`') {
      const lit = readTemplate(s, i);
      out.push(...lit.parts);
      i = lit.end;
      continue;
    }
    i += 1;
  }
  return out.filter((x) => x.length > 0);
}

/**
 * @param {string} s
 * @param {number} start
 * @param {string} q
 */
function readQuoted(s, start, q) {
  let i = start + 1;
  let value = '';
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      value += s[i + 1] || '';
      i += 2;
      continue;
    }
    if (c === q) return { value, end: i + 1 };
    value += c;
    i += 1;
  }
  return { value, end: s.length };
}

/**
 * @param {string} s
 * @param {number} start
 */
function readTemplate(s, start) {
  let i = start + 1;
  /** @type {string[]} */
  const parts = [];
  let cur = '';
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      cur += s[i + 1] || '';
      i += 2;
      continue;
    }
    if (c === '`') {
      parts.push(cur);
      return { parts, end: i + 1 };
    }
    if (c === '$' && s[i + 1] === '{') {
      parts.push(cur);
      cur = '';
      i += 2;
      let depth = 1;
      while (i < s.length && depth > 0) {
        if (s[i] === '{') depth += 1;
        else if (s[i] === '}') depth -= 1;
        if (depth > 0) i += 1;
      }
      i += 1;
      continue;
    }
    cur += c;
    i += 1;
  }
  parts.push(cur);
  return { parts, end: s.length };
}

/**
 * @param {string} text
 * @param {readonly { re: RegExp, label: string }[]} rules
 * @returns {{ label: string, excerpt: string }[]}
 */
export function forbiddenHitsInText(text, rules) {
  const src = String(text || '');
  /** @type {{ label: string, excerpt: string }[]} */
  const hits = [];
  for (const rule of rules) {
    const re = new RegExp(rule.re.source, rule.re.flags.includes('g') ? rule.re.flags : `${rule.re.flags}g`);
    for (const m of src.matchAll(re)) {
      const at = m.index || 0;
      const excerpt = src.slice(Math.max(0, at - 24), at + m[0].length + 24).replace(/\s+/g, ' ').trim();
      hits.push({ label: rule.label, excerpt });
    }
  }
  return hits;
}

/**
 * @param {{ file: string, kind: 'html' | 'js' | 'plain', marketingReport?: boolean, text: string }[]} files
 * @param {readonly { file: string, label: string, excerpt: string }[]} [allow]
 * @returns {{ file: string, label: string, excerpt: string }[]}
 */
export function unexpectedForbiddenWording(files, allow) {
  const allowed = new Set((allow || []).map((a) => `${a.file}\n${a.label}\n${a.excerpt}`));
  /** @type {{ file: string, label: string, excerpt: string }[]} */
  const fresh = [];
  const seen = new Set();
  for (const file of files) {
    const chunks =
      file.kind === 'html'
        ? extractUiStringsFromHtml(file.text)
        : file.kind === 'plain'
          ? [file.text]
          : extractUiStringsFromJs(file.text);
    const rules = file.marketingReport
      ? UI_FORBIDDEN_WORDING.filter((rule) => rule.label !== PAID_WORDING_LABEL)
      : UI_FORBIDDEN_WORDING;
    for (const chunk of chunks) {
      for (const hit of forbiddenHitsInText(chunk, rules)) {
        const row = { file: file.file, label: hit.label, excerpt: hit.excerpt };
        const key = `${row.file}\n${row.label}\n${row.excerpt}`;
        if (seen.has(key) || allowed.has(key)) continue;
        seen.add(key);
        fresh.push(row);
      }
    }
  }
  return fresh;
}
