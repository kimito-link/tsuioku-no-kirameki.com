// マーケHTML(疑似 lv)で配信のスナップショットが無いとき、記録の行のサービスで言葉を決める(fullcheck 2026-12-05)。
//   実機の再現: Twitch の配信を横の欄を開かずに記録 → 配信後に横の欄から「マーケ」→ スナップショット(nls_watch_snapshot_*)が無く、
//   書き出しが platform を 'youtube' に倒して「スーパーチャット・メンバー」「メンバー加入」で出ていた(全8サービス)。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { platformIdFromExportRows, marketingViewFor } from './marketingPlatformPlan.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';

const T0 = Date.parse('2026-12-04T11:00:00Z');
/** 保存層(yt_kirameki_db)の行の形。platform は記録係が書く(無い古い行は channelId の頭で決まる) */
const storedRows = (/** @type {string} */ head, /** @type {string} */ platform, extra = /** @type {any[]} */ ([])) => [
  ...Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, channelId: `${head}${100 + (i % 6)}`, name: `fan${i % 6}`, text: 'こんばんは', kind: 'text', recordedAt: T0 + i * 20_000, ...(platform ? { platform } : {}) })),
  ...extra.map((r, i) => ({ id: `s${i}`, channelId: `${head}${100 + i}`, name: `fan${i}`, recordedAt: T0 + (5 + i) * 60_000, ...(platform ? { platform } : {}), ...r })),
];

describe('platformIdFromExportRows', () => {
  const cases = /** @type {const} */ ([
    ['twitch', 'tw:'], ['kick', 'kk:'], ['whowatch', 'ww:'], ['showroom', 'sr:'],
    ['mixch', 'mx:'], ['tiktok', 'tt:'], ['twitcasting', 'tc:'], ['abema', 'ab:'],
  ]);
  for (const [id, head] of cases) {
    it(`${id}: 記録の行(platform あり/なし)からサービスが分かる`, async () => {
      expect(platformIdFromExportRows(await exportCommentsFromStoredRows(storedRows(head, id), 'lv981429131583'))).toBe(id);
      expect(platformIdFromExportRows(await exportCommentsFromStoredRows(storedRows(head, ''), 'lv981429131583'))).toBe(id);
    });
  }
  it('YouTube の行・空・知らない値は ""(呼び出し側は今までどおり youtube)', async () => {
    expect(platformIdFromExportRows(await exportCommentsFromStoredRows(storedRows('UC', ''), 'lv953757428437'))).toBe('');
    expect(platformIdFromExportRows([])).toBe('');
    expect(platformIdFromExportRows(null)).toBe('');
    expect(platformIdFromExportRows([{ ytPlatform: 'evil' }, { ytPlatform: 'niconico' }])).toBe('');
  });
  it('いちばん多いサービスを選ぶ', () => {
    expect(platformIdFromExportRows([{ ytPlatform: 'kick' }, { ytPlatform: 'twitch' }, { ytPlatform: 'twitch' }])).toBe('twitch');
  });
});

describe('スナップショットが無い Twitch のマーケHTML', () => {
  it('Bits・サブスクの言葉で出る(YouTube のスーパーチャット・メンバーにならない)', async () => {
    const lv = 'lv981429131583';
    const comments = await exportCommentsFromStoredRows(storedRows('tw:', 'twitch', [
      { kind: 'superchat', amount: 100, currency: 'BITS', text: 'Cheer100 がんばれ' },
      { kind: 'membership', subTier: 'Tier 1', subEvent: 'sub', text: 'サブスク(Tier 1)' },
      { kind: 'membership_gift', giftCount: 3, text: 'ギフトサブを3件贈りました' },
    ]), lv);
    // 書き出し(marketing-export-entry.js)と同じ決め方: snapshot が無い → 行から → 無ければ youtube
    const platformHint = platformIdFromExportRows(comments) || 'youtube';
    const view = marketingViewFor(platformHint);
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), { platform: view?.id, commentsForAnalytics: comments, programStartAtMs: T0 });
    expect(html).toContain('"platform":"twitch"');
    expect(html).toContain('Bits');
    expect(html).not.toContain('メンバー加入');
    expect(html).not.toContain('スーパーチャット・メンバー');
  });

  it('書き出しの入口は、スナップショットが無い疑似 lv で行のサービスを使う', () => {
    const src = readFileSync(new URL('../../extension/marketing-export-entry.js', import.meta.url), 'utf8');
    expect(src).toMatch(/snapshot\?\.platform \|\| \(isYtPseudoLvShape\(lid\) \? platformIdFromExportRows\(comments\) \|\| 'youtube'/);
  });

  it('関所の案内も、疑似 lv をニコ生に倒さない(ABEMA にギフトの章を案内しない)', async () => {
    const src = readFileSync(new URL('../../extension/marketing-export-entry.js', import.meta.url), 'utf8');
    const fn = src.slice(src.indexOf('async function paintLockPitch'), src.indexOf('function showLockStage'));
    const pseudo = fn.indexOf('isYtPseudoLvShape(lid)');
    expect(pseudo).toBeGreaterThan(0);
    expect(fn.indexOf("platformId = 'niconico'")).toBeGreaterThan(pseudo);
    expect(fn).toContain('platformIdFromExportRows(await readStoredExportComments(lid))');
    const { supporterLockPitch } = await import('../supporterUpsell.js');
    const abemaRows = await exportCommentsFromStoredRows(storedRows('ab:', 'abema'), 'lv900321356265');
    const pitch = supporterLockPitch(platformIdFromExportRows(abemaRows) || 'youtube');
    expect(pitch.items.join('\n')).not.toContain('ギフト');
  });
});
