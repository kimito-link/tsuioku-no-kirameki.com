/**
 * 横の欄の言葉と数字の見出しを決める screenPlatformBase(ytNicoShim.js)が、録画の鍵も platformOfRecordKey で引くこと。
 *   配信キーしか見ない platformOfStreamKey に戻すと、Twitch の録画が YouTube 扱いになり「同時視聴者数」が出る(2026-12-09 PC 実測)。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const shim = readFileSync(resolve(__dirname, '../../../extension-youtube/src/ytNicoShim.js'), 'utf8');

/** @param {string} name */
function functionBody(name) {
  const start = shim.indexOf(`function ${name}(`);
  expect(start).toBeGreaterThan(-1);
  const open = shim.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < shim.length; i++) {
    if (shim[i] === '{') depth++;
    else if (shim[i] === '}') {
      depth--;
      if (depth === 0) return shim.slice(open, i + 1);
    }
  }
  throw new Error(`${name} の終わりが見つからない`);
}

describe('横の欄のサービス(screenPlatformBase)', () => {
  it('記録の鍵からサービスを引くのは platformOfRecordKey(録画の鍵も分かる)', () => {
    const body = functionBody('screenPlatformBase');
    expect(body).toContain('platformOfRecordKey(vid)');
    expect(body).toContain('platformOfRecordKey(newestVideoIdOf(knownSummaries))');
    expect(body).not.toMatch(/platformOfStreamKey\(/);
  });
});

describe('分析レポートと文の中の名前(ytNicoShim.js)も録画の鍵をそのサービスで読む', () => {
  it('分析レポートの言葉(marketingWordingPick)は platformOfRecordKey', () => {
    const body = functionBody('marketingWordingPick');
    expect(body).toContain('platformOfKey: (key) => platformOfRecordKey(key)');
    expect(body).not.toMatch(/platformOfStreamKey\(/);
  });
  it('文の中の配信の名前(streamLabelForText)は platformOfRecordKey(鍵をそのまま文に出さない)', () => {
    const body = functionBody('streamLabelForText');
    expect(body).toContain('platformOfRecordKey(key)');
    expect(body).not.toMatch(/platformOfStreamKey\(/);
  });
  it('分析レポートが同じ配信者を探すときのサービス(setYtLvMetaResolver)は platformOfRecordKey', () => {
    const start = shim.indexOf('setYtLvMetaResolver((lv) => {');
    expect(start).toBeGreaterThan(-1);
    const block = shim.slice(start, shim.indexOf('});', start));
    expect(block).toContain('platformOfRecordKey(key)');
    expect(block).not.toMatch(/platformOfStreamKey\(/);
  });
});
