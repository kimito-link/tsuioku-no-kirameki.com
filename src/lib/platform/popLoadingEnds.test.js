// @vitest-environment happy-dom
// 待っても来ない数を「読み込み中」のまま止めない。2026-12-31 に Instagram と ABEMA の実ページで 60 秒待っても消えなかった。
import { describe, expect, it } from 'vitest';
import { panelMetricFacts } from '../../../extension-youtube/src/ytNicoShim.js';
import { applyPlatformMetricChrome } from './platformMetricChrome.js';
import { panelExtraChips } from './platformMetrics.js';

const VIDEO_KEYS = {
  twitch: 'twvod:2345678901',
  kick: 'kkvod:someone/0a1b2c3d-1111-2222-3333-444455556666',
  twitcasting: 'tcmov:someone/812345678',
  abema: 'abep:89-98_s30_p268',
  tiktok: 'ttvid:someone/7412345678901234567',
  showroom: 'srpl:sample_room/m90251',
  mixch: 'mxmov:AbCdEf12',
  whowatch: 'wwarc:12345678',
  instagram: 'igpost:DhiqznWOt0j',
};

const paint = (platform, facts) => {
  document.documentElement.removeAttribute('data-nl-video-page');
  document.body.innerHTML = '<div id="liveStatCards"><div id="watchConcurrentCard"><span class="nl-live-stat-label"></span><span id="watchConcurrentEst">読み込み中</span><span id="watchConcurrentSub"></span></div></div>';
  applyPlatformMetricChrome(document, { platform, facts });
  return document.querySelector('#watchConcurrentEst').textContent;
};

describe('POP の「読み込み中」は必ず終わる', () => {
  it.each(Object.entries(VIDEO_KEYS))('%s の動画は、まとめがまだ無くても同時の人数を待たない', (platform, key) => {
    const facts = panelMetricFacts(key, {});
    expect(facts.contentKind).toBe('video');
    expect(paint(platform, facts)).not.toContain('読み込み中');
  });

  it('YouTube の動画と終わった配信も同じ', () => {
    for (const contentKind of ['video', 'live_replay']) {
      expect(paint('youtube', panelMetricFacts('abcdefghijk', { abcdefghijk: { contentKind, isLive: false } }))).not.toContain('読み込み中');
    }
  });

  it('ライブは数が来るまで今までどおり「読み込み中」', () => {
    for (const [platform, key] of [['twitch', 'tw.someone.123456'], ['youtube', 'abcdefghijk']]) {
      const facts = panelMetricFacts(key, {});
      expect(facts.contentKind).toBeUndefined();
      expect(paint(platform, facts)).toBe('読み込み中');
    }
  });

  it('まとめが来る前でも、このPCで数えた応援は渡す', () => {
    const support = { ready: true, superchatCount: 2 };
    expect(panelMetricFacts('tw.someone.123456', {}, support).support).toBe(support);
  });

  it('ABEMA の動画はコメント数が無いページなので、待つチップを出さない。ライブは今までどおり待つ', () => {
    const chip = (facts) => panelExtraChips('abema', facts).find((c) => c.key === 'comments');
    for (const contentKind of ['video', 'live_replay']) {
      expect(chip({ contentKind, commentCount: null })).toBeUndefined();
      expect(chip({ contentKind, commentCount: 45 }).text).toBe('45');
    }
    expect(chip({ contentKind: 'live', commentCount: null }).text).toBe('読み込み中');
    expect(chip({ commentCount: null }).text).toBe('読み込み中');
  });
});
