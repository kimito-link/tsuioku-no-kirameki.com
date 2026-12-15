#!/usr/bin/env node
/**
 * ポップアップ・横の欄・会場の CSS で、同じ規則に文字色と背景がある組の WCAG AA。
 * 既知の不合格は scripts/css-contrast-baseline.json。新しい組か件数増だけを赤にする。
 *
 *   node scripts/check-css-contrast.mjs
 *   node scripts/check-css-contrast.mjs --selftest
 *   node scripts/check-css-contrast.mjs --write-baseline
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONTRAST_CSS_FILES,
  cssFromHtml,
  failingContrastKeys,
  hoverBackgroundThemeTextKeys,
  judgeContrastRatchet,
  contrastRatio,
  parseCssColor
} from '../src/lib/cssContrastRatchet.js';
import { FRAME_PRESETS } from '../src/lib/popupFramePresets.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** 各枠テーマの文字色（ライト・ダーク・ミッドナイト・サンセット） */
const THEME_TEXT = [...new Set(Object.values(FRAME_PRESETS).map((p) => p.vars['--nl-text']).filter(Boolean))];
const BASE_PATH = resolve(ROOT, 'scripts/css-contrast-baseline.json');

function currentKeys() {
  /** @type {string[]} */
  const keys = [];
  for (const file of CONTRAST_CSS_FILES) {
    const html = readFileSync(resolve(ROOT, file), 'utf8');
    const css = cssFromHtml(html);
    keys.push(...failingContrastKeys(css, file));
    // yt-* は popup.html などから build が作る写し。元で測れば足り、PR では写しを更新できないので外す
    if (!file.startsWith('extension/yt-')) keys.push(...hoverBackgroundThemeTextKeys(css, file, THEME_TEXT));
  }
  keys.sort();
  return keys;
}

function selftest() {
  const bad = failingContrastKeys('p{color:#888;background:#fff;font-size:14px}', 'x.css');
  const good = failingContrastKeys('p{color:#111;background:#fff}', 'x.css');
  // ホバーで背景だけ明るくし、文字はテーマ任せ → ダーク枠で消える組を拾えるか
  const hoverBad = hoverBackgroundThemeTextKeys('li{background:var(--s)} li:hover{background:#eef6ff}', 'x.css', ['#1f2937', '#e5e7eb']);
  const hoverGood = hoverBackgroundThemeTextKeys('li:hover{background:color-mix(in srgb, var(--a) 10%, var(--s))} b{color:#000} b:hover{background:#eee}', 'x.css', ['#e5e7eb']);
  const judged = judgeContrastRatchet(['a|1'], ['a|1', 'b|1']);
  const worse = judgeContrastRatchet(['a|1', 'c|1'], ['a|1']);
  const black = parseCssColor('#000');
  const white = parseCssColor('#fff');
  const ratio = black && white ? contrastRatio(black, white) : 0;
  const ok = bad.length === 1 && good.length === 0 && hoverBad.length === 1 && hoverGood.length === 0 && judged.ok && !worse.ok && ratio > 20;
  console.log(ok ? 'css-contrast selftest OK' : 'css-contrast selftest FAILED');
  if (!ok) console.error({ bad, good, hoverBad, hoverGood, judged, worse, ratio });
  process.exit(ok ? 0 : 1);
}

if (process.argv.includes('--selftest')) selftest();

const current = currentKeys();
if (process.argv.includes('--write-baseline')) {
  writeFileSync(BASE_PATH, `${JSON.stringify({ keys: current }, null, 2)}\n`);
  console.log(`baseline ${current.length} 件を書きました`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(BASE_PATH, 'utf8'));
const judged = judgeContrastRatchet(current, Array.isArray(baseline.keys) ? baseline.keys : []);
if (!judged.ok) {
  console.error(`コントラストの不合格が baseline より増えています（今 ${judged.currentTotal} / baseline ${judged.baselineTotal}）`);
  for (const row of judged.novel.slice(0, 40)) {
    console.error(`  +${row.current - row.baseline} ${row.key}`);
  }
  process.exit(1);
}
console.log(`css-contrast OK（baseline ${judged.baselineTotal} / 今 ${judged.currentTotal}）`);
