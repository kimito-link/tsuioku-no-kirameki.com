import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 「配信開始から何分」を vpos から出す画面に、vpos の基準(vposBaseTime)と配信開始(beginTime)が届く配線。
//   どちらかが欠けると今までどおり(vpos をそのまま経過)に戻り、公式番組だけ10分長く見える。
//   純関数は src/lib/vposElapsed.test.js。

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (/** @type {string} */ p) => fs.readFileSync(path.join(here, p), 'utf8');
const content = read('content-entry.js');
const mkt = read('marketing-export-entry.js');
const charts = read('../lib/marketingChartsHtml.js');
const render = read('../lib/atmosphereBalanceRender.js');

describe('vpos の経過を配信開始から数える配線', () => {
  it('content: 視聴スナップショットに vposBaseAtMs（埋め込みデータの vposBaseTime）を載せる', () => {
    expect(content).toMatch(/\n\s+vposBaseAtMs: \(embeddedProps \? pickEmbeddedVposBaseAt\(embeddedProps\) : null\) \?\? /);
  });
  it('マーケ分析: 集計（vpos の三分割）に基準と配信開始を渡す', () => {
    expect(mkt).toMatch(/aggregateMarketingReport\(comments, lid, \{[^}]*vposBaseAtMs: reportVposBaseAtMs, programBeginAtMs: reportProgramStartAtMs/);
  });
  it('マーケ分析: レポートの HTML（場の空気の時間帯）にも同じ基準を渡す', () => {
    expect(mkt).toMatch(/programStartAtMs: reportProgramStartAtMs,\n\s+vposBaseAtMs: reportVposBaseAtMs,/);
    expect(charts).toMatch(/sectionAtmosphereBalanceSteps\(commentsForSeries, \{[^}]*vposBaseAtMs: opts\.vposBaseAtMs,\s*programBeginAtMs: opts\.programStartAtMs/);
    // 記録を行にそろえるのは章で1回(基準つき)。時間帯はそのそろえた行を使う。
    expect(render).toMatch(/const normalized = normalizeAtmosphereComments\(source, \{ vposBaseAtMs: opts\.vposBaseAtMs, programBeginAtMs: opts\.programBeginAtMs \}\);/);
    expect(render).toMatch(/computeAtmosphereTimeline\(source, null, normalized\)/);
  });
});
