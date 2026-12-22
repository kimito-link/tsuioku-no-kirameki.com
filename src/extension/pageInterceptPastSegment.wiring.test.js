import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// page-intercept-entry は MAIN world の IIFE で直接は組めないため、ソースを読んで配線を固定する。
const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'page-intercept-entry.js'), 'utf8');

describe('page-intercept-entry.js は過去ログの束を束として読む', () => {
  it('backward の応答は長さ区切りに切らず、届き終えてから全体を1つの束として読む', () => {
    expect(src).toMatch(/if \(pastParts\) pastParts\.push\(value\);\s*else tryProcessBinaryBuffer\(value, ldAcc\);/);
    expect(src).toContain('processPastNdgrSegment(concatUint8Arrays(pastParts));');
  });

  it('1件用の読み方より先に、束かどうかを確かめる', () => {
    const fn = src.slice(src.indexOf('function processLengthDelimitedNdgrFrame'));
    expect(fn.indexOf('isNdgrPackedSegment(frame)')).toBeGreaterThan(0);
    expect(fn.indexOf('isNdgrPackedSegment(frame)')).toBeLessThan(fn.indexOf('decodeChunkedMessage(frame)'));
  });

  it('当時の来場者数・コメント数を、今の公式の数として流さない', () => {
    expect(src).toContain('handleNdgrResult({ ...r, stats: null })');
  });
});
