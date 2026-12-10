import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildVenueStatStripModel } from './venueStatStrip.js';
import { buildPanelLiveSummary, panelSummaryStorageKey } from './panelLiveSummary.js';
import { selectDisplayRecordedCount } from './displayRecordedCount.js';

// 2026-12-05 実配信確認: 終わった配信(横の欄は別の配信を見ている)の会場で、数字の帯の「記録」が「—」のままだった。
//   他サービスは記録件数の正本(nls_panel_summary_<lv>)を誰も書かず、横の欄の鏡は別の配信のものだったため。
//   会場の窓では ytNicoShim が IndexedDB の件数でこのキーに答える。
const NOW = 1_800_000_000_000;
const LV = 'lv900000000123';
const byKey = (m) => Object.fromEntries(m.items.map((i) => [i.key, i]));

describe('終わった配信の会場の「記録」', () => {
  for (const platform of ['showroom', 'mixch', 'whowatch', 'abema', 'youtube', 'twitch']) {
    it(`${platform}: 鏡が別の配信でも、正本の件数で記録を出す`, () => {
      const otherMirror = { liveId: 'lv900000000999', capturedAt: NOW - 1000, recordsText: '55', platform };
      const before = buildVenueStatStripModel(otherMirror, { liveId: LV, nowMs: NOW, recordedCount: null, platform });
      expect(byKey(before).records.text).toBe('—');
      const panel = buildPanelLiveSummary({ liveId: LV, recordedCount: 249, nowMs: NOW });
      const after = buildVenueStatStripModel(otherMirror, { liveId: LV, nowMs: NOW, recordedCount: selectDisplayRecordedCount(panel), platform });
      expect(byKey(after).records.text).toBe('249');
      expect(byKey(after).records.isPlaceholder).toBe(false);
    });
  }

  it('shim は会場の窓だけで nls_panel_summary_ に IndexedDB の件数で答える(横の欄の数字は変えない)', () => {
    const src = readFileSync(new URL('../../extension-youtube/src/ytNicoShim.js', import.meta.url), 'utf8');
    expect(panelSummaryStorageKey('')).toBe('nls_panel_summary_');
    expect(src).toMatch(/IS_VENUE_CONTEXT && !YT_SHIM_IN_PAGE && k\.startsWith\(PANEL_SUMMARY_PREFIX\)/);
    expect(src).toMatch(/buildPanelLiveSummary\(\{ liveId: lv, recordedCount: n \}\)/);
    // 書かれた正本があればそちらを優先(上書きしない)
    expect(src).toMatch(/if \(!vid \|\| isProbe \|\| bag\[k\]\) continue;/);
  });
});
