import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { POP_SPLIT_CSS, VENUE_PANEL_OPEN_CSS, isOtherLive } from './panelPresence.js';
import { VIDEO_WATCH_ROOT_ATTR } from '../extension/viewerBehaviorBoardPaint.js';

const POP_HTML = readFileSync(new URL('../../extension/popup.html', import.meta.url), 'utf8');
const hiddenIds = [...POP_SPLIT_CSS.split('display: none !important')[0].matchAll(/#([A-Za-z]+)/g)].map((m) => m[1]);

describe('会場と POP の分担', () => {
  it('別の配信と分かったときだけ、分担をやめる', () => {
    expect(isOtherLive('lv1', 'lv2')).toBe(true);
    expect(isOtherLive('LV1', 'lv1')).toBe(false);
    expect(isOtherLive('', 'lv1')).toBe(false);
    expect(isOtherLive('lv1', undefined)).toBe(false);
  });

  it('POP でしまう部品は、どれも POP の画面に実在する', () => {
    expect(hiddenIds.length).toBeGreaterThan(4);
    for (const id of hiddenIds) expect(POP_HTML, id).toContain(`id="${id}"`);
  });

  it('会場に無いもの(マーケHTML・書き出しの進み具合・公式の順位・数字・応援マス)は POP でしまわない', () => {
    for (const id of ['exportMarketingQuickBtn', 'nlExportWaitPanel', 'postStatus', 'topGiftRankStrip', 'northStarLanes', 'liveStatCards', 'storyGrowthCollapsible']) {
      expect(POP_HTML).toContain(`id="${id}"`);
      expect(hiddenIds).not.toContain(id);
    }
  });

  it('会場では数字・空気・公式の順位をしまい、応援者トップと席は残す', () => {
    const hidden = VENUE_PANEL_OPEN_CSS.split('display: none')[0];
    for (const c of ['.nlsb-stat-strip', '.nlsb-atm', '.nlsb-topbar-official']) expect(hidden).toContain(c);
    expect(hidden).not.toMatch(/\.nlsb-(topbar-list|topbar|seats|compose)[\s,{]/);
  });

  it('動画ページの印の名前が、横の欄と同じ', () => {
    expect(POP_SPLIT_CSS).toContain(`[${VIDEO_WATCH_ROOT_ATTR}="1"]`);
  });
});
