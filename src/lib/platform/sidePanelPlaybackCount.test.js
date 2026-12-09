/** @vitest-environment happy-dom */
/**
 * 動画・録画の横の欄に、再生回数を同時視聴者数として出さない。
 * 公式の再生回数があるときだけ「再生回数」と「回」。無いときは出さない。ライブの同時の数は変えない。
 */
import { describe, expect, it } from 'vitest';
import { buildWatchMetaCardAudienceViewModel } from '../buildWatchMetaCardAudienceViewModel.js';
import { applyPlatformMetricChrome, buildForeignCapabilityCss } from './platformMetricChrome.js';
import { PLATFORM_CAPABILITIES, PLATFORM_METRIC_IDS, sidePanelKontaCount } from './platformMetrics.js';

const PLAY = 1_844_887_619;
const LIVE_VIEWERS = 120;
const NOW = 1_700_000_000_000;

const VIDEO_RULE = 'html.nl-cap-foreign[data-nl-video-page="1"] #watchConcurrentCard .nl-live-stat-label::after{content:"再生回数"';

function cardHtml() {
  document.body.innerHTML = `
    <div class="nl-live-stat-card" id="watchConcurrentCard">
      <div class="nl-live-stat-label">推定同時接続</div>
      <div id="watchConcurrentEst">読み込み中</div>
      <div id="watchConcurrentSub">人</div>
    </div>
    <div class="nl-official-nico-stats__row">
      <div class="nl-official-nico-stats__chip"><span id="officialStatNicoStreamAge">—</span></div>
    </div>`;
  return document;
}

function vm(platform, facts, officialViewerCount) {
  return buildWatchMetaCardAudienceViewModel(
    {
      liveId: 'watch1',
      platform,
      viewerCountFromDom: null,
      recentActiveUsers: 0,
      officialViewerCount,
      officialViewersOnly: true,
      platformFacts: { ...facts, platform },
    },
    { nowMs: NOW, prevForReactions: { viewerCount: null, concurrentEstimated: null } }
  );
}

describe('横の欄の再生回数（正本）', () => {
  it.each(PLATFORM_METRIC_IDS)('%s: 動画の再生回数は同時の見出しにしない', (id) => {
    const cap = PLATFORM_CAPABILITIES[id];
    const got = sidePanelKontaCount(id, { contentKind: 'video', viewCount: PLAY }, null);
    expect(got).toMatchObject({ kind: 'playback', label: '再生回数', unit: '回', value: PLAY, text: '1,844,887,619' });
    expect(got.label).not.toBe(cap.concurrentLabel);
  });

  it.each(PLATFORM_METRIC_IDS)('%s: 録画も同じ。再生回数が無ければ出さない', (id) => {
    expect(sidePanelKontaCount(id, { contentKind: 'live_replay', viewCount: 98765 }, 345)).toMatchObject({
      kind: 'playback', label: '再生回数', unit: '回', value: 98765,
    });
    const empty = sidePanelKontaCount(id, { contentKind: 'video' }, 345);
    expect(empty).toMatchObject({ kind: 'empty', value: null, text: '' });
    expect(empty.label).toBe('再生回数');
  });

  it.each(PLATFORM_METRIC_IDS)('%s: ライブは同時の数のまま。再生回数では埋めない', (id) => {
    const cap = PLATFORM_CAPABILITIES[id];
    const facts = { contentKind: 'live', viewCount: PLAY, viewers: LIVE_VIEWERS };
    const got = id === 'abema'
      ? sidePanelKontaCount(id, facts, null)
      : sidePanelKontaCount(id, facts, LIVE_VIEWERS);
    if (id === 'abema') {
      expect(got).toMatchObject({ kind: 'live', label: '視聴数', value: PLAY });
    } else {
      expect(got).toMatchObject({ kind: 'live', label: cap.concurrentLabel, value: LIVE_VIEWERS });
      expect(got.value).not.toBe(PLAY);
      expect(got.unit).not.toBe('回');
    }
  });
});

describe('横の欄の描画', () => {
  it('見える見出しの CSS は、動画の印があるとき再生回数（同時の ::after より後）', () => {
    const css = buildForeignCapabilityCss();
    expect(css).toContain(VIDEO_RULE);
    expect(css).not.toContain('data-nl-video-page="1"] #watchConcurrentCard .nl-live-stat-label::after{content:"再生回数";font-size:10.5px;font-weight:700;line-height:1.2;color:var(--nl-muted,#8b8494);!important');
    for (const id of PLATFORM_METRIC_IDS) {
      const cap = PLATFORM_CAPABILITIES[id];
      if (cap.native === true) continue;
      const liveRule = `html.nl-cap-${id} #watchConcurrentCard .nl-live-stat-label::after{content:"${cap.concurrentLabel}"`;
      expect(css.indexOf(VIDEO_RULE)).toBeGreaterThan(css.indexOf(liveRule));
    }
  });

  it.each(PLATFORM_METRIC_IDS.filter((id) => PLATFORM_CAPABILITIES[id].native !== true))('%s: 動画では再生回数と回。同時の見出しは出さない', (id) => {
    const root = cardHtml();
    applyPlatformMetricChrome(root, { platform: id, facts: { contentKind: 'video', viewCount: PLAY } });
    const card = root.querySelector('#watchConcurrentCard');
    expect(card?.hidden).toBe(false);
    expect(card?.querySelector('.nl-live-stat-label')?.textContent).toBe('再生回数');
    expect(root.querySelector('#watchConcurrentEst')?.textContent).toBe('1,844,887,619');
    expect(root.querySelector('#watchConcurrentSub')?.textContent).toBe('回');
    expect(root.documentElement.dataset.nlVideoPage).toBe('1');
    expect(root.querySelector('#nl-platform-capability-style')?.textContent).toContain(VIDEO_RULE);
    expect(root.body.textContent).not.toContain(PLATFORM_CAPABILITIES[id].concurrentLabel);
  });

  it.each(PLATFORM_METRIC_IDS.filter((id) => PLATFORM_CAPABILITIES[id].native !== true))('%s: 再生回数が無い動画はカードを出さない', (id) => {
    const root = cardHtml();
    applyPlatformMetricChrome(root, { platform: id, facts: { contentKind: 'video' } });
    expect(root.querySelector('#watchConcurrentCard')?.hidden).toBe(true);
    expect(root.querySelector('#watchConcurrentEst')?.textContent).not.toBe('読み込み中');
    expect(root.body.textContent).not.toContain(PLATFORM_CAPABILITIES[id].concurrentLabel);
  });

  it.each(PLATFORM_METRIC_IDS.filter((id) => PLATFORM_CAPABILITIES[id].native !== true && id !== 'abema'))('%s: ライブは同時の見出しと人数のまま', (id) => {
    const root = cardHtml();
    applyPlatformMetricChrome(root, {
      platform: id,
      facts: { contentKind: 'live', viewers: LIVE_VIEWERS, viewCount: PLAY },
    });
    const card = root.querySelector('#watchConcurrentCard');
    expect(card?.hidden).toBe(false);
    expect(card?.querySelector('.nl-live-stat-label')?.textContent).toBe(PLATFORM_CAPABILITIES[id].concurrentLabel);
    expect(root.querySelector('#watchConcurrentEst')?.textContent).not.toBe('1,844,887,619');
    expect(root.querySelector('#watchConcurrentSub')?.textContent).not.toBe('回');
    expect(root.documentElement.dataset.nlVideoPage).toBeUndefined();
  });

  it('ABEMA のライブは視聴数のまま。動画は再生回数', () => {
    const live = cardHtml();
    applyPlatformMetricChrome(live, { platform: 'abema', facts: { contentKind: 'live', viewCount: 16000 } });
    expect(live.querySelector('.nl-live-stat-label')?.textContent).toBe('視聴数');
    expect(live.documentElement.dataset.nlVideoPage).toBeUndefined();
    const video = cardHtml();
    applyPlatformMetricChrome(video, { platform: 'abema', facts: { contentKind: 'video', viewCount: 16000 } });
    expect(video.querySelector('.nl-live-stat-label')?.textContent).toBe('再生回数');
    expect(video.querySelector('#watchConcurrentEst')?.textContent).toBe('16,000');
    expect(video.querySelector('#watchConcurrentSub')?.textContent).toBe('回');
  });

  it('ニコニコの動画も再生回数。ライブの推定同時接続は変えない', () => {
    const video = cardHtml();
    applyPlatformMetricChrome(video, { platform: 'niconico', facts: { contentKind: 'video', viewCount: 12345 } });
    expect(video.querySelector('.nl-live-stat-label')?.textContent).toBe('再生回数');
    expect(video.querySelector('#watchConcurrentEst')?.textContent).toBe('12,345');
    expect(video.querySelector('#watchConcurrentSub')?.textContent).toBe('回');
    const missing = cardHtml();
    applyPlatformMetricChrome(missing, { platform: 'niconico', facts: { contentKind: 'video' } });
    expect(missing.querySelector('#watchConcurrentCard')?.hidden).toBe(true);
    const live = cardHtml();
    applyPlatformMetricChrome(live, { platform: 'niconico', facts: { contentKind: 'live', viewers: 80, viewCount: PLAY } });
    expect(live.querySelector('.nl-live-stat-label')?.textContent).toBe('推定同時接続');
    expect(live.querySelector('#watchConcurrentCard')?.hidden).toBe(false);
    expect(live.querySelector('#watchConcurrentEst')?.textContent).not.toBe('1,844,887,619');
  });
});

describe('横の欄の数（描画の手前）', () => {
  it('YouTube の動画は 1,844,887,619 回。人としては出さない', () => {
    const card = vm('youtube', { contentKind: 'video', viewCount: PLAY }, null).concurrent;
    expect(card.estText).toBe('1,844,887,619');
    expect(card.subText).toBe('回');
    expect(card.estTitle).toContain('再生回数');
    expect(`${card.estText}${card.subText}${card.estTitle}`).not.toContain('人');
  });

  it('再生回数が無い動画は、読み込み中も人数も出さない', () => {
    const card = vm('twitch', { contentKind: 'video' }, null).concurrent;
    expect(card.estText).toBe('');
    expect(card.subText).toBe('');
    expect(card.estText).not.toBe('読み込み中');
  });

  it('YouTube のライブは人数のまま。再生回数では埋めない', () => {
    const card = vm('youtube', { contentKind: 'live', viewCount: PLAY }, LIVE_VIEWERS).concurrent;
    expect(card.estText).toBe('120');
    expect(card.subText).toBe('人');
    expect(card.estText).not.toContain('1,844,887,619');
  });

  it('ABEMA のライブは視聴数。同時接続では埋めない', () => {
    const card = vm('abema', { contentKind: 'live', viewCount: 16000 }, 40).concurrent;
    expect(card.estText).toBe('16,000');
    expect(card.subText).toBe('');
  });
});
