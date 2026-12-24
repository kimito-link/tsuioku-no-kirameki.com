import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { venueVideoEmbed, YOUTUBE_PLAYER_PAGE } from './venueWindowVideo.js';

const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
const headersOf = (/** @type {string} */ path) => vercel.headers
  .filter((/** @type {any} */ h) => new RegExp(`^${h.source}$`).test(path))
  .flatMap((/** @type {any} */ h) => h.headers);

describe('別ウィンドウの会場に出せる映像', () => {
  it('YouTube は中継ページを通し、動画の番号は # のうしろ(サーバーへ送らない)', () => {
    const embed = venueVideoEmbed('dQw4w9WgXcQ');
    expect(embed).toEqual({ src: `${YOUTUBE_PLAYER_PAGE}#v=dQw4w9WgXcQ`, reports: true });
    expect(new URL(embed?.src || '').search).toBe('');
  });

  it('Kick とツイキャスは公式の埋め込みを音なしで', () => {
    expect(venueVideoEmbed('kk.fujisawanana.9001')?.src).toBe('https://player.kick.com/fujisawanana?autoplay=true&muted=true');
    expect(venueVideoEmbed('tc.nyan56see.9001')?.src).toBe('https://twitcasting.tv/nyan56see/embeddedplayer/live?auto_play=true&default_mute=true');
  });

  it('映像を出せないサービス・録画・ニコ生・ニコ動では枠を作らない', () => {
    for (const key of ['tw.byodoji.9001', 'twvod:2400000001', 'lv352077958', 'sm9', '', 'a b']) expect(venueVideoEmbed(key)).toBe(null);
  });

  it('枠の住所は、どれも拡張が許した所にある', () => {
    const allowed = manifest.content_security_policy.extension_pages.match(/frame-src ([^;]+)/)[1].split(' ');
    for (const key of ['dQw4w9WgXcQ', 'kk.fujisawanana.9001', 'tc.nyan56see.9001']) expect(allowed).toContain(new URL(venueVideoEmbed(key)?.src || '').origin);
  });

  it('中継ページは2つの拡張にだけ枠を許し、ほかのページの守りは変えない', () => {
    const player = headersOf(new URL(YOUTUBE_PLAYER_PAGE).pathname);
    const csp = player.filter((/** @type {any} */ h) => h.key === 'Content-Security-Policy');
    expect(csp).toHaveLength(1);
    expect(csp[0].value).toContain('frame-ancestors chrome-extension://cjbabignmmodaickpeckiojjabnlogdb chrome-extension://ohifblceplfkfajfecaoaclmkiahfflm');
    expect(player.some((/** @type {any} */ h) => h.key === 'X-Frame-Options')).toBe(false);
    for (const path of ['/', '/live-view', '/app/live-view.html']) {
      expect(headersOf(path).find((/** @type {any} */ h) => h.key === 'X-Frame-Options')?.value).toBe('SAMEORIGIN');
    }
  });
});
