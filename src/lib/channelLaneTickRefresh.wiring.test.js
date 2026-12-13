import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANE_TICK_LID_SOURCES, resolveLaneTickLiveId } from './laneTickProbe.js';

/**
 * チャンネル放送（/watch/ch…）でも、パネルの独立描画 tick が止まらないこと。
 * lv だけを通していた頃は ch タブで lid 解決が 3 段とも外れ（lid-miss）、
 * 北極星/応援レーンと上段の数字カード（記録/同接/来場）が更新されなかった。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

/** @param {string} src @param {string} head */
function blockOf(src, head) {
  const i = src.indexOf(head);
  expect(i).toBeGreaterThan(0);
  return src.slice(i, src.indexOf('\n}', i));
}

describe('resolveLaneTickLiveId: tick が描く配信 ID', () => {
  it('自タブ watch URL が ch でも解決する', () => {
    expect(
      resolveLaneTickLiveId({ inlineOwnWatchUrl: 'https://live.nicovideo.jp/watch/ch2646440' })
    ).toEqual({ lid: 'ch2646440', lidSource: LANE_TICK_LID_SOURCES.INLINE });
  });

  it('snapshot / 最後に描いた ID が ch でも解決する', () => {
    expect(resolveLaneTickLiveId({ snapshotLiveId: ' CH1 ' })).toEqual({
      lid: 'ch1',
      lidSource: LANE_TICK_LID_SOURCES.SNAPSHOT
    });
    expect(resolveLaneTickLiveId({ lastPaintedLiveId: 'ch9' })).toEqual({
      lid: 'ch9',
      lidSource: LANE_TICK_LID_SOURCES.LAST_PAINTED
    });
  });

  it('lv は従来どおり、自タブ URL を最優先にする', () => {
    expect(
      resolveLaneTickLiveId({
        inlineOwnWatchUrl: 'https://live.nicovideo.jp/watch/lv350229229',
        snapshotLiveId: 'lv1',
        lastPaintedLiveId: 'lv2'
      })
    ).toEqual({ lid: 'lv350229229', lidSource: LANE_TICK_LID_SOURCES.INLINE });
    expect(resolveLaneTickLiveId({ inlineOwnWatchUrl: '', snapshotLiveId: 'lv1' }).lid).toBe('lv1');
  });

  it('ID が無い・形が違うときは空', () => {
    expect(resolveLaneTickLiveId({})).toEqual({ lid: '', lidSource: '' });
    expect(resolveLaneTickLiveId({ snapshotLiveId: 'co123', lastPaintedLiveId: 'sm9' }).lid).toBe('');
  });
});

describe('配線: ch でもレーンと数字カードが更新される', () => {
  const popup = read('src/extension/popup-entry.js');

  it('tick は resolveLaneTickLiveId で lid を解決する（lv 限定の match を使わない）', () => {
    expect(popup).toContain('resolveLaneTickLiveId({');
    expect(popup).not.toContain('const ownM = String(INLINE_OWN_WATCH_URL');
  });

  it('tick が呼ぶ描画関数も ch を通す', () => {
    for (const head of [
      "async function applyLaneMirrorForMainPopupFallback(resolvedLid = '') {",
      'async function renderStoryUserLaneFromLightCommentsForCurrentLive(lid) {',
      "async function applyLightweightPanelSummaryCards(resolvedLid = '') {"
    ]) {
      const block = blockOf(popup, head);
      expect(block).toContain('isBroadcastId(');
      expect(block).not.toContain('/^lv');
    }
  });

  it('content は ch 放送でも panel_summary を組み立てる', () => {
    const content = read('src/extension/content-entry.js');
    const block = blockOf(content, 'function buildPanelSummaryPayloadForCurrentLive(nowMs = Date.now()) {');
    expect(block).toContain('if (!isBroadcastId(lid)) return null;');
  });
});
