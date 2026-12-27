import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  YOUTUBE_VIDEO_ID_RE,
  isYoutubeVideoId,
  looksLikeNonYoutubeMediaKey,
  youtubeHqThumbnailUrl,
} from './youtubeThumbnailUrl.js';
import { ytSummaryToNicoSnapshot } from '../../../extension-youtube/src/ytNicoShim.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const YT_VIDEO = 'kKl0E22tU78';
const YT_LIVE = 'jfKfPfyJRdk';
const YT_SHORTS = 'abcdefghijk';
const YT_URL = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

describe('youtubeHqThumbnailUrl: YouTube のときだけ公式サムネを作る (0.1.2293)', () => {
  it('YouTube の通常動画・ライブ・ショート（11 文字 ID）はこれまでどおりの住所を返す', () => {
    expect(YOUTUBE_VIDEO_ID_RE.test(YT_VIDEO)).toBe(true);
    expect(isYoutubeVideoId(YT_VIDEO)).toBe(true);
    expect(youtubeHqThumbnailUrl(YT_VIDEO)).toBe(YT_URL(YT_VIDEO));
    expect(youtubeHqThumbnailUrl(YT_LIVE, { platform: 'youtube' })).toBe(YT_URL(YT_LIVE));
    expect(youtubeHqThumbnailUrl(YT_SHORTS, { platform: 'youtube' })).toBe(YT_URL(YT_SHORTS));
    expect(youtubeHqThumbnailUrl(` ${YT_VIDEO} `)).toBe(YT_URL(YT_VIDEO));
  });

  it('ツイキャスの録画・Twitch / Kick の録画・他サービスの鍵では空（i.ytimg.com を作らない）', () => {
    const cases = [
      'tcmov:example_user/1234567890',
      '12345678901', // 11 桁でも platform がツイキャスなら拒否
      'twvod:123456789',
      'kkvod:channel/abcde-fghij',
      'sm9',
      'sm123456789',
      'lv345195632',
      'lv123456789',
      'sr.room.123456',
      'tw.login.12345',
      'kk.login.00000',
      'ytlive:@weathernews',
      'abep:episode-1',
      'ttvid:user_name/12345678901',
      'srpl:1234567/abcd',
      'mxarc:12/clip1',
      'mxoff:official1',
      'mxmov:HNnBL3fV',
      'wwarc:1234567890',
      '',
      '   ',
      'short',
      'this-id-is-too-long-for-yt',
    ];
    for (const id of cases) {
      const platform = id.startsWith('tcmov:') || id === '12345678901' ? 'twitcasting'
        : id.startsWith('twvod:') || id.startsWith('tw.') ? 'twitch'
        : id.startsWith('kkvod:') || id.startsWith('kk.') ? 'kick'
        : /^(sm|so|nm|lv)/.test(id) ? 'niconico'
        : '';
      const url = youtubeHqThumbnailUrl(id, platform ? { platform } : undefined);
      expect(url, id).toBe('');
      expect(url, id).not.toMatch(/ytimg|img\.youtube/);
    }
    // 11 桁の生 ID でも、サービスが YouTube 以外と分かっていれば作らない
    expect(youtubeHqThumbnailUrl('12345678901', { platform: 'twitcasting' })).toBe('');
    expect(youtubeHqThumbnailUrl(YT_VIDEO, { platform: 'twitcasting' })).toBe('');
    expect(youtubeHqThumbnailUrl(YT_VIDEO, { platform: 'niconico' })).toBe('');
    expect(youtubeHqThumbnailUrl(YT_VIDEO, { platform: 'bilibili' })).toBe('');
    expect(youtubeHqThumbnailUrl(YT_VIDEO, { platform: '17live' })).toBe('');
    expect(youtubeHqThumbnailUrl(YT_VIDEO, { platform: 'pococha' })).toBe('');
    // 数字だけの 11 文字は、サービス未指定でも YouTube サムネを作らない（録画 ID の取り違え防止）
    expect(youtubeHqThumbnailUrl('12345678901')).toBe('');
    expect(isYoutubeVideoId('12345678901')).toBe(false);
    expect(youtubeHqThumbnailUrl('12345678901', { platform: 'youtube' })).toBe('https://i.ytimg.com/vi/12345678901/hqdefault.jpg');
  });

  it('11 文字でもニコ生 lv・ニコ動 sm/so/nm の形なら YouTube ID とみなさない', () => {
    expect(looksLikeNonYoutubeMediaKey('lv345195632')).toBe(true);
    expect(looksLikeNonYoutubeMediaKey('sm123456789')).toBe(true);
    expect(isYoutubeVideoId('lv345195632')).toBe(false);
    expect(isYoutubeVideoId('sm123456789')).toBe(false);
    expect(youtubeHqThumbnailUrl('lv345195632')).toBe('');
    expect(youtubeHqThumbnailUrl('sm123456789')).toBe('');
    // 横の欄が platform を youtube と誤って付けても、ニコの鍵の形なら作らない
    expect(youtubeHqThumbnailUrl('lv345195632', { platform: 'youtube' })).toBe('');
    expect(youtubeHqThumbnailUrl('sm123456789', { platform: 'youtube' })).toBe('');
    // サービスが YouTube と明示されている本物の 11 文字は出す
    expect(youtubeHqThumbnailUrl(YT_VIDEO, { platform: 'youtube' })).toBe(YT_URL(YT_VIDEO));
  });
});

describe('ytSummaryToNicoSnapshot: 横の欄のサムネも同じガード (0.1.2293)', () => {
  it('YouTube の動画・ライブは i.ytimg.com の公式サムネを出す', () => {
    const video = ytSummaryToNicoSnapshot({ contentKind: 'video', isLive: false }, YT_VIDEO, '', {});
    const live = ytSummaryToNicoSnapshot({ contentKind: 'live', isLive: true }, YT_LIVE, '', {});
    expect(video.thumbnailUrl).toBe(YT_URL(YT_VIDEO));
    expect(live.thumbnailUrl).toBe(YT_URL(YT_LIVE));
  });

  it('ツイキャス録画・ニコ動・Twitch / Kick 録画・他サービスでは YouTube サムネを作らない', () => {
    const keys = [
      'tcmov:movie_owner/1234567890',
      'sm9',
      'lv345195632',
      'twvod:987654321',
      'kkvod:caster/abcde-vod01',
      'ytlive:@pending-channel',
    ];
    for (const key of keys) {
      const snap = ytSummaryToNicoSnapshot({ contentKind: 'video', isLive: false }, key, '', {});
      expect(String(snap.thumbnailUrl || ''), key).not.toMatch(/i\.ytimg\.com|img\.youtube\.com/);
    }
    const twLive = ytSummaryToNicoSnapshot({ contentKind: 'live', isLive: true }, 'tw.examplelogin.12345', '', {});
    expect(String(twLive.thumbnailUrl || '')).not.toMatch(/i\.ytimg\.com|img\.youtube\.com/);
    // Twitch ライブは公式のプレビュー住所（YouTube ではない）
    expect(String(twLive.thumbnailUrl || '')).toMatch(/jtvnw\.net|static-cdn/);
  });
});

describe('ソースの正本: ヘルパー以外で YouTube サムネ住所を組み立てない', () => {
  it('src と extension-youtube/src の手書きソースは youtubeHqThumbnailUrl 経由だけ', () => {
    const roots = [
      join(ROOT, 'src'),
      join(ROOT, 'extension-youtube', 'src'),
    ];
    const hits = [];
    const walk = (dir) => {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, ent.name);
        if (ent.isDirectory()) {
          if (ent.name === 'node_modules' || ent.name === 'dist' || ent.name === 'fixtures') continue;
          walk(p);
          continue;
        }
        if (!/\.(js|mjs|cjs|ts)$/.test(ent.name)) continue;
        if (p.endsWith('youtubeThumbnailUrl.js') || p.endsWith('youtubeThumbnailUrl.test.js')) continue;
        const text = readFileSync(p, 'utf8');
        if (/i\.ytimg\.com\/vi\/|img\.youtube\.com\/vi\//.test(text)) hits.push(p.slice(ROOT.length + 1));
      }
    };
    // ESM テストでも fs を使う
    walk(roots[0]);
    walk(roots[1]);
    expect(hits, hits.join('\n')).toEqual([]);
  });
});
