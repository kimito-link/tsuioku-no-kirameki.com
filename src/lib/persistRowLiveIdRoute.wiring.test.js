import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 保存待ちの行を【拾った配信】の記録へ書く配線(persistRowLiveIdRoute.js)。
 *   以前はコアレッサの間引き待ち・時間切れの再投入の行を、書く瞬間の liveId へ書いていたので、
 *   再読み込みなしで別の配信へ移った直後に前の配信のコメントが次の配信の記録へ混ざっていた。
 */
const read = (rel) => readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

function body(src, header) {
  const start = src.indexOf(header);
  expect(start, header).toBeGreaterThan(-1);
  const next = src.slice(start + header.length).search(/\n(?:async )?function /);
  return next > 0 ? src.slice(start, start + header.length + next) : src.slice(start);
}

describe('★保存待ちの行は拾った配信で分けて書く', () => {
  const src = strip(read('src/extension/content-entry.js'));

  it('persistCommentRows はコアレッサへ入れる前に、行へ今の配信の印を付ける', () => {
    const fn = body(src, 'function persistCommentRows(');
    const tagAt = fn.indexOf('persistRowLiveIdTags.tag(filtered, liveId)');
    expect(tagAt).toBeGreaterThan(-1);
    expect(tagAt).toBeLessThan(fn.indexOf('persistCoalescer.enqueue('));
  });

  it('persistCommentRowsImpl は入口で行へ印を付ける(時間切れの再投入が移った先の配信へ書かれない)', () => {
    expect(body(src, 'async function persistCommentRowsImpl(')).toContain('persistRowLiveIdTags.tag(rows, liveId)');
  });

  it('コアレッサの flush は flushBatchByCapturedLiveId を通す(flushBatchViaTail を直接呼ばない)', () => {
    const coalescer = src.slice(src.indexOf('const persistCoalescer = createPersistCoalescer('));
    const flushPart = coalescer.slice(0, coalescer.indexOf('persistCommentRowsChain = guarded'));
    expect(flushPart).toContain('flushBatchByCapturedLiveId(batch)');
    expect(flushPart).not.toContain('flushBatchViaTail(batch)');
  });

  it('flushBatchByCapturedLiveId は他の配信の行を取り置きへ、書いている間に替わった分も取り置く', () => {
    const fn = body(src, 'async function flushBatchByCapturedLiveId(');
    expect(fn).toContain('partitionRowsByCapturedLiveId(batch, lid, persistRowLiveIdTags.lidOf)');
    expect(fn).toContain('parkPersistRowsForLive(own, rows)');
    expect(fn).toContain('parkPersistRowsForLive(lid, current)');
  });

  it('取り置きは SW の取り置きと同じキー(畳み込みは maybeFoldSwBackfillStaging)で、書けなければ持ち直す', () => {
    const fn = body(src, 'async function parkPersistRowsForLive(');
    expect(fn).toContain('swBackfillStagedKey(lid)');
    expect(fn).toContain('retainPersistRowsUntilWritten(rows)');
  });

  it('再投入の打ち切り(retryCount >= 2)でも行を捨てない', () => {
    expect(body(src, 'function requeuePersistAfterStorageStall(')).toMatch(/retryCount >= 2\) return retainPersistRowsUntilWritten\(rows\)/);
    expect(body(src, 'async function persistCommentRowsImpl(')).toMatch(/else if \(!opts\?\.__noRequeue\) \{\s*retainPersistRowsUntilWritten\(rows\)/);
  });

  it('★さかのぼりの行は、始めた配信の印を付けてから溜める。途中で配信が替わったら止める', () => {
    const fn = body(src, 'async function runNdgrBackfillOnce(');
    const tag = fn.indexOf('persistRowLiveIdTags.tag(rows, liveIdOverride)');
    expect(tag).toBeGreaterThan(-1);
    expect(tag).toBeLessThan(fn.indexOf('pendingBackfillRows.push(...rows)'));
    expect(fn).toContain('liveId !== liveIdOverride) ac.abort()');
  });

  it('★コメント欄をたどる取り込みは、途中で配信が替わったら保存しない。中断だけなら拾えた分を保存する', () => {
    const fn = body(src, 'async function runDeepHarvest(');
    const at = (/** @type {string} */ t) => fn.indexOf(t);
    expect(at('liveId !== harvestLiveId')).toBeGreaterThan(-1);
    expect(at('liveId !== harvestLiveId')).toBeLessThan(at('await persistCommentRows(rows'));
    expect(at('await persistCommentRows(rows')).toBeLessThan(at('if (aborted)'));
  });
});
