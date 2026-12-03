#!/usr/bin/env node
/**
 * ポップアップ・横の欄・会場・紹介LPの文言に、更新履歴と同じ禁止語
 * （有料・LINE・紹介コード）が新しく入っていないか見る。
 *
 * いま既にある文言は scripts/forbidden-wording-allowlist.json に残す。
 * TODO: 既存違反は UI 文言を変えずに allowlist している。文言を直すときは該当行を消す。
 *
 * マーケ分析レポートは有料の語だけ対象外（LINE と紹介は見る）。
 *
 *   node scripts/check-forbidden-wording.mjs
 *   node scripts/check-forbidden-wording.mjs --selftest
 *   node scripts/check-forbidden-wording.mjs --write-allowlist
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  FORBIDDEN_WORDING_SURFACES,
  UI_FORBIDDEN_WORDING,
  extractUiStringsFromHtml,
  unexpectedForbiddenWording,
  forbiddenHitsInText
} from '../src/lib/forbiddenWordingScan.js';

const require = createRequire(import.meta.url);
const espree = require('espree');

/**
 * 文字列リテラルだけを取る。コメントや識別子（INLINE の LINE など）は見ない。
 * @param {string} src
 * @returns {string[]}
 */
export function extractJsStringLiterals(src) {
  const ast = espree.parse(src, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    tokens: true,
    comment: false,
    ecmaFeatures: { globalReturn: false }
  });
  /** @type {string[]} */
  const out = [];
  for (const token of ast.tokens) {
    if (token.type === 'String' || token.type === 'Template') {
      const raw = String(token.value ?? '');
      const text = token.type === 'String' ? raw.slice(1, -1) : raw;
      if (text) out.push(text);
    }
  }
  return out;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ALLOW_PATH = resolve(ROOT, 'scripts/forbidden-wording-allowlist.json');

function readAllow() {
  const raw = JSON.parse(readFileSync(ALLOW_PATH, 'utf8'));
  return Array.isArray(raw.entries) ? raw.entries : [];
}

export function loadSurfaces(root = ROOT) {
  return FORBIDDEN_WORDING_SURFACES.map((surface) => {
    const text = readFileSync(resolve(root, surface.file), 'utf8');
    if (surface.kind === 'html') {
      return { ...surface, kind: 'plain', text: extractUiStringsFromHtml(text).join('\n') };
    }
    return { ...surface, kind: 'plain', text: extractJsStringLiterals(text).join('\n') };
  });
}

function selftest() {
  const hit = forbiddenHitsInText('これは有料です', UI_FORBIDDEN_WORDING);
  const miss = forbiddenHitsInText('無料で使えます', UI_FORBIDDEN_WORDING);
  const line = forbiddenHitsInText('LINEで共有', UI_FORBIDDEN_WORDING);
  const referral = forbiddenHitsInText('紹介コードを入力', UI_FORBIDDEN_WORDING);
  const marketing = unexpectedForbiddenWording(
    [{ file: 'extension/marketing-export.html', kind: 'html', marketingReport: true, text: '<p>有料のレポート</p>' }],
    []
  );
  const fresh = unexpectedForbiddenWording(
    [{ file: 'extension/popup.html', kind: 'html', marketingReport: false, text: '<p>有料プラン</p>' }],
    []
  );
  const ok = hit.length === 1 && miss.length === 0 && line.length === 1 && referral.length === 1 && marketing.length === 0 && fresh.length === 1;
  console.log(ok ? 'forbidden-wording selftest OK' : 'forbidden-wording selftest FAILED');
  process.exit(ok ? 0 : 1);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (!isMain) {
  /* vitest から関数だけ使う */
} else if (process.argv.includes('--selftest')) selftest();
else {

const files = loadSurfaces();
if (process.argv.includes('--write-allowlist')) {
  const hits = unexpectedForbiddenWording(files, []);
  const entries = hits.map((h) => ({ ...h, todo: '既存の文言。UIは変えない' }));
  writeFileSync(
    ALLOW_PATH,
    `${JSON.stringify({ todo: '既存の違反。UI文言は変えない。直したら該当行を消す。', entries }, null, 2)}\n`
  );
  console.log(`allowlist ${entries.length} 件を書きました`);
  process.exit(0);
}

const fresh = unexpectedForbiddenWording(files, readAllow());
if (fresh.length) {
  console.error(`禁止文言が allowlist に無いものが ${fresh.length} 件あります。UI は変えず、意図したものだけ allowlist に足してください。`);
  for (const row of fresh.slice(0, 40)) {
    console.error(`  ${row.file} [${row.label}] ${row.excerpt}`);
  }
  process.exit(1);
}
console.log(`forbidden-wording OK（allowlist ${readAllow().length} 件・新規なし）`);
}
