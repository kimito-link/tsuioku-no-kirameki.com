import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * チャンネル放送(watch/ch…)でも、popup が配信ごとの鏡(応援者ランキング・投げ一覧・記録サマリ推移・室温)を
 * publish すること。入口が lv だけの正規表現だと ch では一度も書かれず、応援ライブビュー(WEB)の
 * これらの欄が空のままになる。判定は共通の isBroadcastId(src/lib/broadcastUrl.js)に揃える。
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const popup = readFileSync(path.join(repoRoot, 'src/extension/popup-entry.js'), 'utf8').replace(/\r\n/g, '\n');

/** @param {string} sig 関数宣言の先頭 */
function bodyOf(sig) {
  const i = popup.indexOf(sig);
  expect(i, sig).toBeGreaterThan(-1);
  const end = popup.indexOf('\n}\n', i);
  return popup.slice(i, end);
}

describe('★popup の配信ごとの鏡はチャンネル放送でも publish する', () => {
  const cases = [
    'function publishTopSupportersMirror(',
    'function publishGiftHistoryMirror(',
    'function publishSessionSummaryMirror(',
    'function publishRoomHeatMirror('
  ];
  for (const sig of cases) {
    it(`${sig.replace('function ', '').replace('(', '')} は isBroadcastId で判定し、lv だけの正規表現を使わない`, () => {
      const body = bodyOf(sig);
      expect(body).toMatch(/if \(!isBroadcastId\(lid\)/);
      expect(body).not.toMatch(/\^lv\\d/);
    });
  }
});
