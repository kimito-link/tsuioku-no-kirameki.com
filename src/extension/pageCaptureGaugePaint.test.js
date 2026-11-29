// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { KEY_NICO_VIDEO_WATCH_CARD, KEY_YT_VIDEO_WATCH_CARD, KEY_VIEWER_BEHAVIOR_BOARD } from '../lib/storageKeys.js';
import { KEY_VENUE_SEATS_DIAG } from '../lib/venueSeatsDiagKey.js';
import { renderPageCaptureGauge } from './pageCaptureGaugePaint.js';

function mount() {
  document.body.innerHTML = '';
  const el = document.createElement('div');
  el.id = 'pageCaptureGauge';
  const legend = document.createElement('section');
  legend.id = 'emotionHeatLegend';
  legend.hidden = true;
  document.body.append(el, legend);
  return el;
}

describe('renderPageCaptureGauge カードの取り違え', () => {
  it('別サービスの YouTube カードは使わず、非同期のあともう一度確かめる', async () => {
    const el = mount();
    const yt = {
      videoId: 'CKcv9q8A30A',
      card: { kind: 'video', videoId: 'CKcv9q8A30A', behavior: { platform: 'youtube', contentKind: 'video', rows: [] } },
      pageSignals: { faces: 11, texts: 12, gifts: 0, authorIds: [] },
    };
    let resolveGet;
    const get = vi.fn(() => new Promise((r) => { resolveGet = r; }));
    globalThis.chrome = { storage: { local: { get } } };
    renderPageCaptureGauge({ snapshot: { platform: 'twitch', contentKind: 'live', liveId: 'tw.now' }, liveId: 'tw.now' });
    // 途中で別の描画が来たら、古い get の結果は捨てる
    renderPageCaptureGauge({ snapshot: { platform: 'twitch', contentKind: 'live', liveId: 'tw.now' }, liveId: 'tw.now' });
    resolveGet({
      [KEY_YT_VIDEO_WATCH_CARD]: yt,
      [KEY_NICO_VIDEO_WATCH_CARD]: null,
      [KEY_VENUE_SEATS_DIAG]: { liveId: 'tw.old', seatsShown: 99, participantCount: 99, contentKind: 'live' },
      [KEY_VIEWER_BEHAVIOR_BOARD]: null,
    });
    await Promise.resolve();
    await Promise.resolve();
    const text = el.textContent || '';
    expect(text).not.toContain('YouTube・通常動画');
    expect(text).toContain('Twitch・ライブ');
    expect(text).not.toContain('99人');
  });
});

describe('renderPageCaptureGauge 気持ちの凡例', () => {
  it('通常動画のときだけ横の欄の凡例を出し、ライブでは隠す', async () => {
    const el = mount();
    const legend = document.getElementById('emotionHeatLegend');
    globalThis.chrome = { storage: { local: { get: vi.fn(async () => ({})) } } };
    renderPageCaptureGauge({ snapshot: { platform: 'youtube', contentKind: 'video' } });
    expect(legend.hidden).toBe(false);
    expect(legend.innerHTML).toContain('気持ちの色');
    expect(legend.innerHTML).toContain('linear-gradient');
    renderPageCaptureGauge({ snapshot: { platform: 'youtube', contentKind: 'live' } });
    expect(legend.hidden).toBe(true);
    expect(el.textContent).toContain('YouTube・ライブ');
  });

  it('Twitch の録画でも、YouTube の通常動画と同じく横の欄の凡例を出す', () => {
    mount();
    const legend = document.getElementById('emotionHeatLegend');
    globalThis.chrome = { storage: { local: { get: vi.fn(async () => ({})) } } };
    renderPageCaptureGauge({ platform: 'youtube', liveId: 'twvod:2940252213', snapshot: { platform: 'youtube' } });
    expect(legend.hidden).toBe(false);
    expect(legend.innerHTML).toContain('気持ちの色');
    expect(legend.innerHTML).toContain('linear-gradient');
  });
});

describe('withNicoVideoSubject(v0.1.2280)', () => {
  it('id の無い集計は、前面がニコ動の動画ならそのページを対象にする。ほかのサービス・id のある集計は変えない', async () => {
    const { withNicoVideoSubject } = await import('./pageCaptureGaugePaint.js');
    expect(withNicoVideoSubject({ snapshot: {} }, () => ({ service: 'niconico', key: 'sm9' }))).toMatchObject({ platform: 'niconico', contentKind: 'video', videoId: 'sm9' });
    expect(withNicoVideoSubject({ snapshot: {} }, () => ({ service: 'twitch', key: 'v1' }))).toEqual({ snapshot: {} });
    const live = { liveId: 'lv1', snapshot: {} };
    expect(withNicoVideoSubject(live, () => ({ service: 'niconico', key: 'sm9' }))).toBe(live);
    expect(withNicoVideoSubject({}, () => null)).toEqual({});
  });
});

it('タイムシフトを経由しても同じライブの計器が再表示される', async () => {
  const el = mount();
  globalThis.chrome = { storage: { local: { get: async () => ({}) } } };
  const live = { liveId: 'lv123', snapshot: { liveId: 'lv123', platform: 'niconico', contentKind: 'live' } };
  renderPageCaptureGauge(live); await Promise.resolve(); await Promise.resolve();
  const oldSig = el.getAttribute('data-sig'); expect(el.hidden).toBe(false);
  renderPageCaptureGauge({ liveId: 'lv123', snapshot: { liveId: 'lv123', nicoTimeshift: { liveId: 'lv123', status: 'ENDED', source: 'embedded.program.status' } } });
  expect(el.hidden).toBe(true);
  renderPageCaptureGauge(live); await Promise.resolve(); await Promise.resolve();
  expect(el.getAttribute('data-sig')).toBe(oldSig);
  expect(el.hidden).toBe(false);
});
