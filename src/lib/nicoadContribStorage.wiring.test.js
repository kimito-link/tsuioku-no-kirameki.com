import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nicoadContribStorageKey, NICOAD_CONTRIB_STORAGE_PREFIX } from './nicoadContributionRankingApi.js';

/**
 * ニコニ広告ランキングの控え(nicoadContribStorageKey = nls_nicoad_api_ranking_<lv>)の書き手と読み手を照合する。
 *
 * なぜ要るか: feature-map の storage 断線検査は、読み手が関数ではなく
 *   テンプレート文字列 `nls_nicoad_api_ranking_${lid}` でキーを作るため読み手を拾えず、
 *   このキーを STORAGE_DISCONNECT_BASELINE に入れて黙らせている。
 *   黙らせたぶん、書き手と読み手のどちらかが消えたとき・
 *   関数とテンプレート文字列の接頭辞がずれたときに気づけるよう、ここで断言する。
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8').replace(/\r\n/g, '\n');

const contentSrc = read('src/extension/content-entry.js');
const popupSrc = read('src/extension/popup-entry.js');
const timeshiftSrc = read('src/extension/nico-timeshift-surface.js');

describe('ニコニ広告ランキングの控えの書き手と読み手', () => {
  it('関数のキーと、読み手が使う文字列の接頭辞が同じ', () => {
    expect(NICOAD_CONTRIB_STORAGE_PREFIX).toBe('nls_nicoad_api_ranking_');
    expect(nicoadContribStorageKey('lv123')).toBe(`nls_nicoad_api_ranking_${'lv123'}`);
  });

  it('content-entry が書く', () => {
    expect(contentSrc).toMatch(/setGiftRankingStorageIfConsented\(\{\s*\[nicoadContribStorageKey\(lid\)\]:/);
  });

  it('ポップアップが同じキーを読む', () => {
    expect(popupSrc).toMatch(/const adKey = `nls_nicoad_api_ranking_\$\{lid\}`;/);
    expect(popupSrc).toMatch(/chrome\.storage\.local\.get\(\[gk, adKey, kokenKey\]\)/);
  });

  it('タイムシフトの面も同じ関数で読む', () => {
    expect(timeshiftSrc).toMatch(/const adKey = nicoadContribStorageKey\(id\);/);
    expect(timeshiftSrc).toMatch(/store\.get\(\[giftKey, adKey\]\)/);
  });
});
