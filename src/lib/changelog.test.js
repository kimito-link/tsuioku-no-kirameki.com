/**
 * EXTENSION_CHANGELOG のテスト。
 *
 * 0.1.12 (D): popup の「更新履歴」表示用データ。version 単調・日付形式・
 *   構造の不変条件をユニットテストで保護し、バージョンバンプの度に
 *   壊れない（誤って古いほうを先頭にしてしまう、版番号を空欄にする等）
 *   ことを保証する。
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  EXTENSION_CHANGELOG,
  getLatestChangelogEntry,
  compareSemver
} from './changelog.js';
import { EXTENSION_CHANGELOG_ARCHIVE } from './changelog-archive.js';
import { PLATFORM_METRIC_IDS } from './platform/platformMetrics.js';
import { WHATS_NEW_ALL_PLATFORMS } from './whatsNewNotice.js';

const manifestVersion = JSON.parse(
  readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../../extension/manifest.json'),
    'utf8'
  )
).version;

describe('EXTENSION_CHANGELOG', () => {
  it('frozen array を返す', () => {
    expect(Array.isArray(EXTENSION_CHANGELOG)).toBe(true);
    expect(Object.isFrozen(EXTENSION_CHANGELOG)).toBe(true);
    for (const entry of EXTENSION_CHANGELOG) {
      expect(Object.isFrozen(entry)).toBe(true);
      expect(Object.isFrozen(entry.items)).toBe(true);
    }
  });

  it('各エントリは {version, date, summary, items} を持つ', () => {
    for (const entry of EXTENSION_CHANGELOG) {
      expect(typeof entry.version).toBe('string');
      expect(entry.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(typeof entry.date).toBe('string');
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof entry.summary).toBe('string');
      expect(entry.summary.length).toBeGreaterThan(0);
      expect(Array.isArray(entry.items)).toBe(true);
      expect(entry.items.length).toBeGreaterThan(0);
      for (const it of entry.items) {
        expect(typeof it).toBe('string');
        expect(it.length).toBeGreaterThan(0);
      }
    }
  });

  it('最新（先頭）が最大バージョン（semver 比較で単調降順）', () => {
    for (let i = 0; i < EXTENSION_CHANGELOG.length - 1; i++) {
      const cur = EXTENSION_CHANGELOG[i].version;
      const next = EXTENSION_CHANGELOG[i + 1].version;
      expect(compareSemver(cur, next)).toBeGreaterThan(0);
    }
  });

  it('version が重複しない', () => {
    const versions = EXTENSION_CHANGELOG.map((e) => e.version);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('現在の manifest.json バージョンが先頭にある', () => {
    expect(EXTENSION_CHANGELOG[0].version).toBe(manifestVersion);
  });

  /** @param {unknown} list @returns {string} 違反の理由（空なら OK） */
  const platformsViolation = (list) => {
    if (!Array.isArray(list)) return '配列でない';
    if (list.length === 0) return '空（全サービス共通なら付けない）';
    if (new Set(list).size !== list.length) return '重なりがある';
    // v0.1.2290: 「全サービス向け」の印は1つだけで使う(サービスの ID と並べると、どちらの意味か分からない)
    if (list.includes(WHATS_NEW_ALL_PLATFORMS)) return list.length === 1 ? '' : '全サービス向けの印をほかの ID と並べている';
    const unknown = list.filter((id) => !PLATFORM_METRIC_IDS.includes(id));
    return unknown.length ? `知らない ID: ${unknown.join(', ')}` : '';
  };

  it('platforms（任意）は既知のサービス ID だけを、重ならずに1つ以上並べる（0.1.2286）', () => {
    for (const entry of [...EXTENSION_CHANGELOG, ...EXTENSION_CHANGELOG_ARCHIVE]) {
      if (!('platforms' in entry)) continue;
      expect(platformsViolation(/** @type {any} */ (entry).platforms), entry.version).toBe('');
    }
  });

  it('platforms の検査は空配列・知らない ID・重なりを赤にする（検査が効く）', () => {
    expect(platformsViolation([])).not.toBe('');
    expect(platformsViolation(['nico'])).not.toBe('');
    expect(platformsViolation(['kick', 'kick'])).not.toBe('');
    expect(platformsViolation(['niconico'])).toBe('');
    expect(platformsViolation([WHATS_NEW_ALL_PLATFORMS])).toBe('');
    expect(platformsViolation([WHATS_NEW_ALL_PLATFORMS, 'kick'])).not.toBe('');
  });

  it('summary は短い（35 字以内、popup の summary 行で省略しないため）', () => {
    for (const entry of EXTENSION_CHANGELOG) {
      expect(entry.summary.length).toBeLessThanOrEqual(35);
    }
  });

  it('項目は技術用語ではなく利用者が読める表現（HTML タグなし）', () => {
    for (const entry of EXTENSION_CHANGELOG) {
      for (const it of entry.items) {
        // テキストノードでそのまま出すので HTML は入れない
        expect(it).not.toMatch(/<\/?[a-z]/i);
      }
    }
  });
});

describe('getLatestChangelogEntry', () => {
  it('CHANGELOG の先頭を返す', () => {
    const e = getLatestChangelogEntry();
    expect(e).toBe(EXTENSION_CHANGELOG[0]);
  });
});

describe('compareSemver', () => {
  it('0.1.12 > 0.1.11', () => {
    expect(compareSemver('0.1.12', '0.1.11')).toBeGreaterThan(0);
  });

  it('0.1.11 < 0.1.12', () => {
    expect(compareSemver('0.1.11', '0.1.12')).toBeLessThan(0);
  });

  it('0.2.0 > 0.1.99', () => {
    expect(compareSemver('0.2.0', '0.1.99')).toBeGreaterThan(0);
  });

  it('1.0.0 > 0.99.99', () => {
    expect(compareSemver('1.0.0', '0.99.99')).toBeGreaterThan(0);
  });

  it('同値は 0', () => {
    expect(compareSemver('0.1.12', '0.1.12')).toBe(0);
  });

  it('数値として比較（文字列比較ではなく）', () => {
    expect(compareSemver('0.1.10', '0.1.9')).toBeGreaterThan(0); // 文字列だと '10' < '9'
  });
});
