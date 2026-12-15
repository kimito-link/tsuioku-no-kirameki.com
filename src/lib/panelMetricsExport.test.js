import { describe, expect, it } from 'vitest';
import { buildPanelLiveSummary } from './panelLiveSummary.js';
import {
  buildPanelMetricsResponse,
  PANEL_METRICS_MESSAGE_TYPE,
  resolvePanelMetricsFromMessageResponse
} from './panelMetricsExport.js';

describe('panelMetricsExport', () => {
  it('PANEL_METRICS_MESSAGE_TYPE', () => {
    expect(PANEL_METRICS_MESSAGE_TYPE).toBe('NLS_EXPORT_PANEL_METRICS');
  });

  it('buildPanelMetricsResponse / resolvePanelMetricsFromMessageResponse', () => {
    const payload = buildPanelLiveSummary({
      liveId: 'lv42',
      recordedCount: 8806,
      officialCount: 8724,
      viewerCountFromDom: 100,
      concurrentEstimated: 12
    });
    const res = buildPanelMetricsResponse(payload);
    expect(res.ok).toBe(true);
    const metrics = resolvePanelMetricsFromMessageResponse(res, 'lv42');
    expect(metrics?.recordedCount).toBe(8806);
    expect(resolvePanelMetricsFromMessageResponse(res, 'lv99')).toBeNull();
  });
  it('チャンネル放送(watch/ch…)の速報も返す(lv だけに絞ると数字カードが storage の遅い経路でしか更新されない)', () => {
    const payload = buildPanelLiveSummary({ liveId: 'ch2646436', recordedCount: 120, officialCount: 118 });
    const res = buildPanelMetricsResponse(payload);
    expect(res).toEqual({ ok: true, metrics: payload });
    expect(resolvePanelMetricsFromMessageResponse(res, 'ch2646436')?.recordedCount).toBe(120);
    expect(resolvePanelMetricsFromMessageResponse(res, 'lv2646436')).toBeNull();
  });

  it('lv/ch 以外の ID は従来どおり metrics_invalid_live_id', () => {
    for (const liveId of ['', 'co123', 'ch', 'ch12a']) {
      const payload = buildPanelLiveSummary({ liveId, recordedCount: 1 });
      expect(buildPanelMetricsResponse(payload)).toEqual({ ok: false, error: 'metrics_invalid_live_id' });
    }
  });
});
