/**
 * マーケ分析レポート（マーケHTML）の「画面に出る文字」の言い回しを揃える計器（0.1.2286）。
 *
 * 同じレポートの中で、同じものを別の言い方で書かない:
 *   ・「コメ」（略）は使わず「コメント」と書く（「コメビュ」「コメンター」は別の語なので対象外）
 *   ・本文のサービス名は「niconico」でなく「ニコニコ」（platformMetrics の MEDIA_KIT_SERVICE_NAME と同じ表記）
 *   ・製品名は manifest の拡張名「君斗りんくの追憶のきらめき」1つ
 *   ・顔の画像は、ニコ生は「サムネ」、ほかのサービスは「アイコン」（marketingViewFor の faceWord）
 *
 * 見るもの:
 *   (1) 実際に組み立てた HTML（__snapshots__ のファイル。marketingChartsHtml.snapshot.test.js が今の出力と1文字ずつ一致することを守っている）
 *   (2) 対象のソースのコメント行以外（まだ試験の入力で通っていない章の文字も拾うため）
 * 変数名・id・class・コメント（ソースの注釈）は対象外。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const read = (/** @type {string} */ p) => readFileSync(join(ROOT, p), 'utf8');

const SNAPSHOTS = {
  niconico: 'src/lib/__snapshots__/marketing-niconico.html',
  youtube: 'src/lib/__snapshots__/marketing-youtube-baseline.html',
  twitch: 'src/lib/__snapshots__/marketing-twitch-baseline.html',
  abema: 'src/lib/__snapshots__/marketing-abema-baseline.html',
};
const EXPORT_PAGES = ['extension/marketing-export.html', 'extension/yt-marketing-export.html'];
const SOURCES = [
  'src/lib/marketingChartsHtml.js',
  'src/lib/marketingOperatorReportHtml.js',
  'src/lib/platform/marketingPlatformChapters.js',
  'src/lib/marketingDynamicAdvice.js',
  'src/lib/viewerRetentionSectionHtml.js',
  'src/lib/platform/marketingVideoChapter.js',
  'src/lib/atmosphereBalance.js',
  'src/lib/atmosphereBalanceRender.js',
];

const ABBR_COMMENT = /コメ(?!ント|ビュ|ン)/g;
const PRODUCT_NAME = JSON.parse(read('extension/manifest.json')).name;

/**
 * HTML から画面に出る文字（本文と title / alt / placeholder / aria-label）だけを取り出す。
 * @param {string} html
 * @returns {string[]}
 */
function visibleTexts(html) {
  const body = html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const attrs = [...body.matchAll(/\b(?:title|alt|placeholder|aria-label)="([^"]*)"/g)].map((m) => m[1]);
  const texts = body.split(/<[^>]+>/).map((t) => t.trim()).filter(Boolean);
  const titleTag = html.match(/<title>([^<]*)<\/title>/);
  return [...texts, ...attrs, ...(titleTag ? [titleTag[1]] : [])];
}

/** ソースのうち、注釈（// と * で始まる行）を除いた行 @param {string} src */
function codeLines(src) {
  return src.split('\n').map((line, i) => ({ line, no: i + 1 })).filter(({ line }) => !/^\s*(\/\/|\*|\/\*)/.test(line));
}

/**
 * 理由つきの許可リスト（ここに無いものが出たら赤）。
 * @type {ReadonlyArray<{ re: RegExp, why: string }>}
 */
const ALLOW_NICONICO_LATIN = Object.freeze([]);

/** @param {string[]} texts @param {RegExp} re */
const hits = (texts, re) => texts.filter((t) => new RegExp(re.source, re.flags.replace('g', '')).test(t));

describe('マーケHTML の画面に出る文字の言い回し（0.1.2286）', () => {
  const pages = [
    ...Object.entries(SNAPSHOTS).map(([id, p]) => ({ id, path: p, texts: visibleTexts(read(p)) })),
    ...EXPORT_PAGES.map((p) => ({ id: 'export', path: p, texts: visibleTexts(read(p)) })),
  ];

  it('「コメ」の略を使わず「コメント」と書く（組み立てた HTML）', () => {
    for (const page of pages) expect(hits(page.texts, ABBR_COMMENT), page.path).toEqual([]);
  });

  it('「コメ」の略を使わず「コメント」と書く（ソースのコメント行以外）', () => {
    for (const p of SOURCES) {
      const bad = codeLines(read(p)).filter(({ line }) => new RegExp(ABBR_COMMENT.source).test(line));
      expect(bad.map(({ no, line }) => `${p}:${no} ${line.trim().slice(0, 80)}`)).toEqual([]);
    }
  });

  it('本文のサービス名は「niconico」でなく「ニコニコ」', () => {
    for (const page of pages) {
      const bad = hits(page.texts, /niconico/i).filter((t) => !ALLOW_NICONICO_LATIN.some((a) => a.re.test(t)));
      expect(bad, page.path).toEqual([]);
    }
  });

  it('製品名は manifest の拡張名1つ（「追憶のきらめき」だけの書き方をしない）', () => {
    expect(PRODUCT_NAME).toBe('君斗りんくの追憶のきらめき');
    for (const page of pages) {
      const bad = hits(page.texts, /追憶のきらめき/).filter((t) => !t.includes(PRODUCT_NAME));
      expect(bad, page.path).toEqual([]);
    }
  });

  it('ニコ生以外のサービスでは、顔の画像を「サムネ」と書かず「アイコン」と書く', () => {
    for (const page of pages.filter((pg) => pg.id !== 'niconico' && pg.id !== 'export')) {
      expect(hits(page.texts, /サムネ/), page.path).toEqual([]);
    }
  });

  it('計器が効く（略・旧表記を混ぜると赤になる）', () => {
    expect(hits(['過去累計コメ'], ABBR_COMMENT)).toHaveLength(1);
    expect(hits(['コメント数', 'コメビュ', 'コメンター'], ABBR_COMMENT)).toHaveLength(0);
    expect(visibleTexts('<p title="a">追憶のきらめき · 記録</p><script>var x="コメ"</script>')).toEqual(['追憶のきらめき · 記録', 'a']);
  });
});
