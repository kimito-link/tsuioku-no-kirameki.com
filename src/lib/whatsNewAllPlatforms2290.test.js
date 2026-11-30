/**
 * v0.1.2290: 一言にサービス名が出ても中身は全サービス向けの版は platforms: ['all'] で「ほかのサービス向け」にしない。
 *   実例: 0.1.2289「動画レポートとニコ動入口・お茶爆を出す」が本文の「ニコ動」だけで判定され、
 *   Twitch・ツイキャス・YouTube の画面で「ほかのサービス向けの直しです」になっていた。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXTENSION_CHANGELOG } from './changelog.js';
import { EXTENSION_CHANGELOG_ARCHIVE } from './changelog-archive.js';
import { PLATFORM_METRIC_IDS } from './platform/platformMetrics.js';
import { WHATS_NEW_ALL_PLATFORMS, WHATS_NEW_GENERIC_SUMMARY, whatsNewIsOtherService, whatsNewSummaryForSite } from './whatsNewNotice.js';

/** @param {string} v */
// 古い版は split-changelog.mjs で archive へ押し出されるので、両方から探す(v0.1.2308)
const entryOf = (v) => /** @type {any} */ ([...EXTENSION_CHANGELOG, ...EXTENSION_CHANGELOG_ARCHIVE].find((e) => e.version === v));

describe('全サービス向けの印(all)', () => {
  it('本文にサービス名があっても、どのサービスの画面でも別サービス向けにしない', () => {
    for (const site of PLATFORM_METRIC_IDS) {
      expect(whatsNewIsOtherService('ニコ動の入口を足す', site, [WHATS_NEW_ALL_PLATFORMS]), site).toBe(false);
      expect(whatsNewSummaryForSite('ニコ動の入口を足す', site, [WHATS_NEW_ALL_PLATFORMS])).toBe('ニコ動の入口を足す');
    }
  });
  it('印が無ければ今までどおり本文で決める(ニコ動だけの一言は Twitch では別サービス向け)', () => {
    expect(whatsNewIsOtherService('ニコ動の入口を足す', 'twitch')).toBe(true);
    expect(whatsNewSummaryForSite('ニコ動の入口を足す', 'twitch')).toBe(WHATS_NEW_GENERIC_SUMMARY);
  });
  it('0.1.2289 は全サービス向け(Twitch・ツイキャス・YouTube でも元の一言)', () => {
    const e = entryOf('0.1.2289');
    expect(e.platforms).toEqual([WHATS_NEW_ALL_PLATFORMS]);
    for (const site of ['twitch', 'twitcasting', 'youtube', 'niconico', 'kick']) {
      expect(whatsNewIsOtherService(e.summary, site, e.platforms), site).toBe(false);
    }
  });
  it('0.1.2288(ニコ生のタイムシフト)はニコ生向け(ほかのサービスでは控えめに)', () => {
    const e = entryOf('0.1.2288');
    expect(e.platforms).toEqual(['niconico']);
    expect(whatsNewIsOtherService(e.summary, 'niconico', e.platforms)).toBe(false);
    expect(whatsNewIsOtherService(e.summary, 'youtube', e.platforms)).toBe(true);
  });
  it('別サービス向けの一言は、色だけでなく左の点線の印でも分ける(斜体にしない)', () => {
    const css = readFileSync(join(process.cwd(), 'extension/popup.html'), 'utf8');
    const i = css.indexOf('.nl-changelog-entry__summary.is-other-service {');
    const block = css.slice(i, css.indexOf('}', i));
    expect(block).toContain('border-left: 2px dashed');
    expect(block).not.toContain('italic');
  });
});
