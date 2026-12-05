import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shouldShowVenueFirstHint, VENUE_FIRST_HINT_BODY } from './venueFirstHint.js';

describe('venueFirstHint: 初めての人に一度だけ「記録しています」', () => {
  it('配信ページ(https)で、まだ見ていなければ出す', () => {
    expect(shouldShowVenueFirstHint({ protocol: 'https:' })).toBe(true);
    expect(shouldShowVenueFirstHint({ protocol: 'https:', seen: undefined, recordingEnabled: undefined })).toBe(true);
  });
  it('一度見たら二度と出さない', () => {
    expect(shouldShowVenueFirstHint({ protocol: 'https:', seen: true })).toBe(false);
  });
  it('記録を自分で切っている人には「記録しています」と言わない', () => {
    expect(shouldShowVenueFirstHint({ protocol: 'https:', recordingEnabled: false })).toBe(false);
  });
  it('拡張の会場ページ・OBS 取り込みでは出さない', () => {
    expect(shouldShowVenueFirstHint({ protocol: 'chrome-extension:' })).toBe(false);
    expect(shouldShowVenueFirstHint({ protocol: 'https:', obs: true })).toBe(false);
  });
  it('文言にサービス名を並べない', () => {
    expect(VENUE_FIRST_HINT_BODY).not.toMatch(/ニコ|YouTube|Twitch|Kick/);
  });
});

describe('はじめにページの配線(background.js)', () => {
  const bg = readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8');
  it('新しく入れたとき(install)だけ・開発版の読み込みでは開かない', () => {
    const fn = bg.slice(bg.indexOf('function openWelcomeOnFirstInstall'), bg.indexOf('chrome.runtime.onInstalled.addListener'));
    expect(fn).toContain("details?.reason !== 'install'");
    expect(fn).toContain("installType === 'development'");
    expect(fn).toContain("getURL('welcome.html')");
  });
  it('onInstalled から呼ばれている', () => {
    const body = bg.slice(bg.indexOf('chrome.runtime.onInstalled.addListener'));
    expect(body.slice(0, 400)).toContain('openWelcomeOnFirstInstall(details)');
  });
  it('はじめにページにサービス名を並べない(対応サイトは紹介ページを指す)', () => {
    const html = readFileSync(new URL('../../extension/welcome.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    expect(html).not.toMatch(/ニコ生|ニコニコ|YouTube|Twitch|Kick|SHOWROOM|TikTok|ツイキャス|ABEMA|ふわっち|ミクチャ/);
    expect(html).toContain('#supported-platforms');
  });
});
