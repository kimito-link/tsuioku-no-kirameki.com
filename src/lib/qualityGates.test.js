import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PLATFORM_METRIC_IDS } from './platform/platformMetrics.js';
import { needsYtVenue } from './youtube/ytVenueBoot.js';
import { isNicoVideoWatchUrl } from './niconico/nicoVideoWatchMeta.js';
import { vodWatchPageFromUrl } from './videoWatch/vodWatchUrl.js';
import {
  UI_FORBIDDEN_WORDING,
  forbiddenHitsInText,
  unexpectedForbiddenWording
} from './forbiddenWordingScan.js';
import {
  CONTRAST_CSS_FILES,
  cssFromHtml,
  failingContrastKeys,
  judgeContrastRatchet,
  contrastRatio,
  parseCssColor
} from './cssContrastRatchet.js';
import { hoverBackgroundThemeTextKeys } from './cssContrastRatchet.js';
import { FRAME_PRESETS } from './popupFramePresets.js';
import { loadSurfaces } from '../../scripts/check-forbidden-wording.mjs';

const root = process.cwd();

describe('差し込み確認の見本（全サービス）', () => {
  const cfg = JSON.parse(readFileSync(resolve(root, 'extension-verify.json'), 'utf8'));
  const urls = cfg.sites.map((s) => s.url);

  const required = [
    ['niconico live', 'https://live.nicovideo.jp/watch/lv888888888'],
    ['niconico video', 'https://www.nicovideo.jp/watch/sm90000001'],
    ['youtube video', 'https://www.youtube.com/watch?v=aaaaaaaaaaa'],
    ['youtube live', 'https://www.youtube.com/live/bbbbbbbbbbb'],
    ['youtube shorts', 'https://www.youtube.com/shorts/ccccccccccc'],
    ['twitch live', 'https://www.twitch.tv/samplechannel'],
    ['twitch vod', 'https://www.twitch.tv/videos/123456789'],
    ['kick live', 'https://kick.com/samplechannel'],
    ['kick vod', 'https://kick.com/samplechannel/videos/01aaa0000'],
    ['whowatch live', 'https://whowatch.tv/viewer/123456'],
    ['whowatch archive', 'https://whowatch.tv/archives/123456'],
    ['showroom live', 'https://www.showroom-live.com/r/sampleroom'],
    ['showroom premium', 'https://www.showroom-live.com/premium_live/sampleroom/abc123'],
    ['mixch live', 'https://mixch.tv/u/12345/live'],
    ['mixch archive', 'https://mixch.tv/u/12345/live_archives/abc123'],
    ['twitcasting live', 'https://twitcasting.tv/sample_user'],
    ['twitcasting movie', 'https://twitcasting.tv/sample_user/movie/12345'],
    ['tiktok live', 'https://www.tiktok.com/@sample_user/live'],
    ['tiktok video', 'https://www.tiktok.com/@sample_user/video/1234567890'],
    ['abema live', 'https://abema.tv/now-on-air/samplech'],
    ['abema episode', 'https://abema.tv/video/episode/sampleep'],
    ['instagram video', 'https://www.instagram.com/p/SampleCode1/'],
    ['instagram reel video', 'https://www.instagram.com/reels/SampleCode2/']
  ];

  it('対応サービスは PLATFORM_METRIC_IDS の11個', () => {
    expect(PLATFORM_METRIC_IDS).toEqual([
      'niconico', 'youtube', 'twitch', 'kick', 'abema', 'showroom', 'mixch', 'whowatch', 'twitcasting', 'tiktok', 'instagram'
    ]);
  });

  it('ライブと動画の見本 URL が extension-verify の sites にある', () => {
    for (const [name, url] of required) {
      expect(urls, name).toContain(url);
    }
  });

  it('動画・録画の URL はコードが VOD と判定し、ライブ URL は判定しない', () => {
    const vod = required.filter(([name]) => /video|vod|archive|premium|movie|episode|shorts/.test(name) && !name.startsWith('youtube'));
    // youtube の watch/live/shorts は VOD 入口ではなく会場判定で分ける
    for (const [name, url] of vod) {
      if (name.startsWith('niconico')) {
        expect(isNicoVideoWatchUrl(url), name).toBe(true);
      } else {
        expect(vodWatchPageFromUrl(url), name).toBeTruthy();
      }
    }
    for (const [name, url] of required) {
      if (/live$| live/.test(name) && !name.startsWith('niconico') && !name.startsWith('twitcasting')) {
        expect(vodWatchPageFromUrl(url), name).toBeFalsy();
        expect(needsYtVenue(url), name).toBe(true);
      }
    }
    expect(needsYtVenue('https://www.youtube.com/watch?v=aaaaaaaaaaa')).toBe(true);
    expect(needsYtVenue('https://www.youtube.com/live/bbbbbbbbbbb')).toBe(true);
    expect(needsYtVenue('https://www.youtube.com/shorts/ccccccccccc')).toBe(true);
  });

  it('見本 HTML は小さく、実在の名前やコメント本文を含まない', () => {
    const fixture = readFileSync(resolve(root, 'tests/e2e/fixtures/platforms/synthetic-shell.html'), 'utf8');
    expect(fixture.length).toBeLessThan(2000);
    expect(fixture).not.toMatch(/@[A-Za-z0-9_]{3,}/);
    expect(fixture).toContain('synthetic fixture');
    for (const site of cfg.sites) {
      if (site.url.includes('lv888888888')) continue;
      expect(site.fixture).toBe('tests/e2e/fixtures/platforms/synthetic-shell.html');
    }
  });

  it('sidepanel は真っ黒でないことの確認式を持つ', () => {
    const page = cfg.pages.find((p) => p.path === 'sidepanel.html');
    expect(page?.expect || '').toContain('真っ黒');
    expect(page?.expect || '').toContain('return true');
  });
});

describe('禁止文言', () => {
  it('更新履歴と同じ3語だけを使う', () => {
    expect(UI_FORBIDDEN_WORDING.map((r) => r.label)).toEqual(['「有料」', 'LINE', '紹介・リファラル']);
  });

  it('マーケ分析レポートの有料は例外で、LINE は例外ではない', () => {
    expect(forbiddenHitsInText('有料プラン', UI_FORBIDDEN_WORDING)).toHaveLength(1);
    const paid = unexpectedForbiddenWording(
      [{ file: 'extension/marketing-export.html', kind: 'html', marketingReport: true, text: '<p>有料</p><p>LINE</p>' }],
      []
    );
    expect(paid.map((h) => h.label)).toEqual(['LINE']);
  });

  it('いまの画面と紹介ページに、allowlist 以外の禁止文言は無い', () => {
    const allow = JSON.parse(readFileSync(resolve(root, 'scripts/forbidden-wording-allowlist.json'), 'utf8'));
    expect(allow.todo).toMatch(/UI/);
    const fresh = unexpectedForbiddenWording(loadSurfaces(root), allow.entries);
    expect(fresh).toEqual([]);
  });
});

describe('文字コントラストのラチェット', () => {
  it('薄い灰文字は不合格、濃い文字は合格', () => {
    expect(failingContrastKeys('p{color:#888;background-color:#fff;font-size:14px}', 't.css')).toHaveLength(1);
    expect(failingContrastKeys('p{color:#111;background-color:#fff}', 't.css')).toHaveLength(0);
    const black = parseCssColor('#000');
    const white = parseCssColor('#fff');
    expect(black && white && contrastRatio(black, white)).toBeGreaterThan(20);
  });

  it('baseline より増えた組だけを赤にする', () => {
    expect(judgeContrastRatchet(['a'], ['a', 'b']).ok).toBe(true);
    expect(judgeContrastRatchet(['a', 'c'], ['a']).ok).toBe(false);
  });

  it('ホバーで背景だけ固定色にし文字をテーマ任せにすると、ダーク枠の組を不合格にする', () => {
    const themes = ['#1f2937', '#e5e7eb'];
    // 2026-12-15 の実損: 部屋カードのホバーが #eef6ff 固定で、ダーク枠の明るい文字が消えた
    expect(hoverBackgroundThemeTextKeys('li{background:var(--s)} li:hover{background:#eef6ff}', 't.css', themes)).toHaveLength(1);
    // テーマ変数から作る背景・文字色を自分で持つ部品・BEM 修飾子の元が文字色を持つものは対象外
    expect(hoverBackgroundThemeTextKeys('li:hover{background:color-mix(in srgb, var(--a) 10%, var(--s))}', 't.css', themes)).toHaveLength(0);
    expect(hoverBackgroundThemeTextKeys('b{color:#000} b:hover{background:#eee}', 't.css', themes)).toHaveLength(0);
    expect(hoverBackgroundThemeTextKeys('.x{color:#fff} .x--link:hover{background:#a01822}', 't.css', themes)).toHaveLength(0);
  });

  it('いまの不合格数は baseline を超えない', () => {
    const themeText = [...new Set(Object.values(FRAME_PRESETS).map((p) => p.vars['--nl-text']).filter(Boolean))];
    const current = CONTRAST_CSS_FILES.flatMap((file) => {
      const css = cssFromHtml(readFileSync(resolve(root, file), 'utf8'));
      const hover = file.startsWith('extension/yt-') ? [] : hoverBackgroundThemeTextKeys(css, file, themeText);
      return [...failingContrastKeys(css, file), ...hover];
    });
    const baseline = JSON.parse(readFileSync(resolve(root, 'scripts/css-contrast-baseline.json'), 'utf8')).keys;
    const judged = judgeContrastRatchet(current, baseline);
    expect(judged.novel).toEqual([]);
    expect(judged.currentTotal).toBeLessThanOrEqual(judged.baselineTotal);
    expect(judged.baselineTotal).toBe(14);
  });
});
