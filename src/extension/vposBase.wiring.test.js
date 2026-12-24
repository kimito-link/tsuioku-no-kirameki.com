import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// vpos(1/100 秒)を実時刻に直す経路を全部、同じ基準(vposBaseTime → 無ければ配信開始)にそろえた配線テスト。
//   片方だけ替えると同じ番組の中で開場〜開始の差(公式番組で10分)だけ時刻がずれるので、まとめて固定する。
//   純関数は src/lib/vposBase.test.js。

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, p), 'utf8');
const content = read('content-entry.js');
const sw = read('backfill-sw-entry.js');
const bg = fs.readFileSync(path.join(here, '..', '..', 'extension', 'background.js'), 'utf8');

/** @param {string} src @param {string} head */
function block(src, head) {
  const start = src.indexOf(head);
  expect(start).toBeGreaterThan(0);
  const end = src.indexOf('\n}\n', start);
  return src.slice(start, end);
}

describe('content-entry: vpos の基準は currentVposBaseMs() の1か所', () => {
  it('currentVposBaseMs は埋め込みデータの vposBaseTime を先に、無ければ配信開始', () => {
    const b = block(content, 'function currentVposBaseMs(');
    expect(b).toMatch(/pickEmbeddedVposBaseAt\(/);
    expect(b).toMatch(/maybeFillProgramBeginFromEmbeddedData\(\)/);
    expect(b).toMatch(/resolveVposBaseMs\(vposBaseAtMs, programBeginAtMs\)/);
  });
  it('残っている前の番組の埋め込みデータは時刻の基準に使わない', () => {
    for (const head of ['function currentVposBaseMs(', 'function maybeFillProgramBeginFromEmbeddedData(']) {
      const b = block(content, head);
      expect(b).toMatch(/embeddedPropsForRecording\(\)/);
      expect(b).not.toMatch(/extractEmbeddedDataProps\(/);
    }
  });
  it('番組が替わったら vposBaseAtMs も消す（programBeginAtMs と同じ所）', () => {
    const resets = content.match(/programBeginAtMs = null;\n\s*vposBaseAtMs = null;/g) || [];
    expect(resets.length).toBe((content.match(/^\s+programBeginAtMs = null;/gm) || []).length);
    expect(resets.length).toBeGreaterThan(0);
  });
  it('プレイヤーの NDGR（flushNdgrChatRowsBatch）', () => {
    const b = block(content, 'async function flushNdgrChatRowsBatch(');
    expect(b).toMatch(/stampNdgrRowsCapturedAt\(merged, \{[^}]*programStartMs: currentVposBaseMs\(\)/);
  });
  it('content の backfill（時刻と再シードの両方に同じ startMs）', () => {
    expect(content).toMatch(/const _pbMs = programBeginAtMsOverride \?\? currentVposBaseMs\(\);/);
  });
  it('ライブの forward', () => {
    expect(content).toMatch(/const startMs = currentVposBaseMs\(\);\n/);
  });
  it('SW の backfill へ vposBaseAtMs を渡す（起動メッセージとハートビート）', () => {
    expect(content).toMatch(/type: 'nls_backfill_sw_start',[\s\S]{0,200}vposBaseAtMs: currentVposBaseMs\(\),/);
    expect(content).toMatch(/buildBackfillHeartbeat\(\{[\s\S]{0,120}programBeginAtMs,\n\s*vposBaseAtMs: currentVposBaseMs\(\),/);
  });
  it('vpos を beginTime 直の programBeginAtMs で直す箇所が残っていない', () => {
    expect(content).not.toMatch(/programStartMs: programBeginAtMs/);
    expect(content).not.toMatch(/deriveBackfillCapturedAt\(\{[^}]*programStartMs: programBeginAtMs/);
  });
});

describe('SW の backfill: vposBaseAtMs を先に使う', () => {
  it('runCrawl は resolveVposBaseMs で基準を決め、再シードと時刻の両方に使う', () => {
    const b = block(sw, 'async function runCrawl(');
    expect(b).toMatch(/const vposBaseMs = resolveVposBaseMs\(vposBaseAtMs, programBeginAtMs\);/);
    expect(b).toMatch(/programStartSec:\s*vposBaseMs != null \? Math\.floor\(vposBaseMs \/ 1000\) : null/);
    expect(b).toMatch(/programStartMs: vposBaseMs/);
    expect(b).not.toMatch(/programStartMs: programBeginAtMs/);
  });
  it('起動メッセージ・再試行・裏方の起動が vposBaseAtMs を運ぶ', () => {
    expect(sw).toMatch(/vposBaseAtMs: msg\.vposBaseAtMs,/);
    const retry = block(sw, 'async function runCrawl(');
    expect(retry).toMatch(/scheduleSwRetry\(\{[\s\S]*vposBaseAtMs,/);
    expect(bg).toMatch(/vposBaseAtMs:\s*hb\.vposBaseAtMs != null/);
  });
});
