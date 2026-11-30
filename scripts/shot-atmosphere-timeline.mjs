/**
 * Playwright: マーケ分析レポートの「場の空気バランス＋時間帯ごとの空気の変化（山場ハイライト）」スクショ。
 * 書き込み先は、指定があればそれ、なければ /workspace/...、書けなければ os.tmpdir()（CI の EACCES 回避）。
 */
import { chromium } from 'playwright';
import { accessSync, constants, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ATMOSPHERE_REPORT_CSS, sectionAtmosphereBalanceHtml } from '../src/lib/atmosphereBalanceRender.js';

function writableDir(preferred) {
  const env = process.env.ATMOSPHERE_TIMELINE_SHOT_DIR;
  const candidates = [env, preferred, join(process.cwd(), 'screenshots-atmosphere-timeline'), join(tmpdir(), 'screenshots-atmosphere-timeline')].filter(Boolean);
  for (const dir of candidates) {
    try {
      mkdirSync(dir, { recursive: true });
      accessSync(dir, constants.W_OK);
      return dir;
    } catch {
      /* try next */
    }
  }
  throw new Error('no writable screenshot directory');
}

const OUT = writableDir('/workspace/screenshots-atmosphere-timeline');
mkdirSync(OUT, { recursive: true });

const minute = 60 * 1000;
/** @param {number} atMin @param {string} text @param {string} uid */
const at = (atMin, text, uid) => ({ text, userId: uid, name: uid, vposMs: atMin * minute });

const COMMENTS = [
  at(2, '応援してます、大好き！ありがとう', '花子'),
  at(4, 'いつもありがとう、素敵です', '次郎'),
  at(12, 'こんにちは、よろしくお願いします', '四郎'),
  at(14, '次の曲は何ですか？', '問いたろう'),
  at(16, '初めまして、今日から応援します', '新参'),
  at(21, 'www 笑った おもしろい', '笑1'),
  at(22, '草 ワロタ', '笑2'),
  at(23, 'www おもしろい', '笑3'),
  at(24, '笑った おもしろい', '笑4'),
  at(25, '草 ワロタ おもしろい', '笑5'),
  at(26, 'www 笑った', '笑6'),
  at(27, 'おもしろい、最高', '笑7'),
  at(31, 'こんにちは、引き続きよろしくお願いします', '五郎'),
  at(33, '応援してます', '花子2'),
  at(42, 'ありがとう、また来ます', '六郎'),
  at(48, '次はいつ配信ですか？', '聞き役'),
];

const omit = [
  { text: '応援してます、大好き！ありがとう', userId: 'u1', name: '花子' },
  { text: '次の曲は何ですか？', userId: 'u2', name: '次郎' },
  { text: 'www 笑った おもしろい', userId: 'u3', name: '三郎' },
  { text: 'こんにちは、よろしくお願いします', userId: 'u4', name: '四郎' },
];

function reportPage(comments, title) {
  const section = sectionAtmosphereBalanceHtml(comments);
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${title}</title>
<style>
  html,body{margin:0;background:#0f172a;color:#e2e8f0;font-family:"Hiragino Sans","Noto Sans JP",sans-serif;}
  .wrap{max-width:920px;margin:0 auto;padding:28px 24px 40px;}
  .eyebrow{margin:0 0 8px;color:#93c5fd;font-size:12px;letter-spacing:.08em;font-weight:700;}
  .page-title{margin:0 0 18px;font-size:22px;color:#f8fafc;}
  .mkt-section{background:#1e293b;border-radius:12px;padding:1.2rem 1.4rem;margin-bottom:1.2rem;border:1px solid #334155;}
  .mkt-section h2{margin:0 0 .8rem;font-size:1.1rem;line-height:1.35;color:#f8fafc;border-left:4px solid #3b82f6;padding-left:.6rem}
  .mkt-note{margin:.4rem 0;color:#cbd5e1;font-size:.92rem;line-height:1.6;}
  ${ATMOSPHERE_REPORT_CSS}
</style></head><body>
  <div class="wrap">
    <p class="eyebrow">君斗りんくの追憶のきらめき · マーケ分析レポート</p>
    <h1 class="page-title">${title}</h1>
    ${section}
  </div>
</body></html>`;
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 1200 } });

const reportPath = join(OUT, 'report-timeline.html');
writeFileSync(reportPath, reportPage(COMMENTS, 'この配信の振り返り（時間帯ごとの空気の変化）'));
await page.goto(pathToFileURL(reportPath).href, { waitUntil: 'load' });
await page.locator('#mkt-atmosphere-balance').waitFor({ state: 'visible', timeout: 5000 });
await page.locator('[data-atmosphere-timeline="1"]').waitFor({ state: 'visible', timeout: 5000 });
const peak = page.locator('.mkt-atm-tl__row.is-peak');
await peak.waitFor({ state: 'visible', timeout: 5000 });
const peakText = (await peak.innerText()).replace(/\s+/g, ' ');
const summary = (await page.locator('.mkt-atm-tl__sum').innerText()).replace(/\s+/g, ' ');
if (!peakText.includes('20:00〜30:00') || !peakText.includes('山場')) {
  console.error('peak row missing expected label', peakText);
  process.exit(1);
}
if (!summary.includes('一番盛り上がった時間帯（20:00〜30:00') || !summary.includes('笑い・盛り上がり')) {
  console.error('summary mismatch', summary);
  process.exit(1);
}
await page.screenshot({ path: join(OUT, '01-report-atmosphere-timeline.png'), fullPage: true });
await page.locator('#mkt-atmosphere-balance').screenshot({ path: join(OUT, '01-report-atmosphere-timeline-section.png') });
await page.locator('[data-atmosphere-timeline="1"]').screenshot({ path: join(OUT, '02-timeline-peak.png') });

const omitPath = join(OUT, 'report-omit.html');
writeFileSync(omitPath, reportPage(omit, '時刻が足りないときは省略'));
await page.setViewportSize({ width: 1100, height: 800 });
await page.goto(pathToFileURL(omitPath).href, { waitUntil: 'load' });
const hasTl = await page.locator('[data-atmosphere-timeline="1"]').count();
if (hasTl !== 0) {
  console.error('timeline should be omitted when times are missing');
  process.exit(1);
}
await page.locator('#mkt-atmosphere-balance').screenshot({ path: join(OUT, '03-report-timeline-omitted.png') });

writeFileSync(join(OUT, 'labels.json'), JSON.stringify({ peakText, summary, omittedTimeline: hasTl === 0, out: OUT }, null, 2));
await browser.close();
console.log('shots written to', OUT);
console.log({ peakText, summary, omittedTimeline: hasTl === 0 });
