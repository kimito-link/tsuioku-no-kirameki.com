import { describe, it, expect } from 'vitest';
import {
  buildStreamerTotalOgHtml, streamerNameFromIndex, streamerTotalHeadline, TOTAL_OG_TITLE, TOTAL_OG_DESCRIPTION
} from './streamerTotalOgHtml.js';

/** @param {string} html @param {string} prop */
function meta(html, prop) {
  const m = html.match(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`));
  return m ? m[1] : null;
}

describe('buildStreamerTotalOgHtml', () => {
  it('配信者名が見出し・説明に入り、og:url はその配信者の順位ページ', () => {
    const h = buildStreamerTotalOgHtml({ id: '91000001', name: '配信者あかね' });
    expect(meta(h, 'og:title')).toBe('配信者あかねの応援者ランキング（ギフト・広告・コメント）');
    expect(meta(h, 'og:description')).toContain('配信者あかねの配信を');
    expect(meta(h, 'og:url')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=91000001');
    expect(meta(h, 'twitter:card')).toBe('summary_large_image');
  });

  it('og:url は、シェアした期間のページを指す', () => {
    const h = buildStreamerTotalOgHtml({ id: '91000001', name: '配信者あかね', period: 'month' });
    expect(meta(h, 'og:url')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=91000001&amp;period=month');
  });

  it('名前が無い・ID が不正なら /live/total/ と同じ汎用カード', () => {
    for (const input of [{ id: '91000001', name: '' }, { id: 'x', name: 'だれか' }, undefined]) {
      const h = buildStreamerTotalOgHtml(input);
      expect(meta(h, 'og:title')).toBe(TOTAL_OG_TITLE);
      expect(meta(h, 'og:description')).toBe(TOTAL_OG_DESCRIPTION);
      expect(meta(h, 'og:url')).toBe('https://tsuioku-no-kirameki.com/live/total/');
    }
  });

  it('名前はエスケープされ、自動で移動する仕掛けを持たない', () => {
    const h = buildStreamerTotalOgHtml({ id: '1', name: '"><script>x</script>' });
    expect(h).not.toContain('<script>');
    expect(h).toContain('&quot;&gt;&lt;script&gt;');
    expect(h).not.toMatch(/http-equiv|location\s*=/i);
  });

  it('汎用カードの文言は静的ページの og:* と同じ', async () => {
    const { readFileSync } = await import('node:fs');
    const page = readFileSync(new URL('../../tsuioku-no-kirameki/live/total/index.html', import.meta.url), 'utf8');
    expect(page).toContain(`<meta property="og:title" content="${TOTAL_OG_TITLE}">`);
    expect(page).toContain(`<meta property="og:description" content="${TOTAL_OG_DESCRIPTION}">`);
    expect(page).toContain('images/og-live-total.png');
    const h = buildStreamerTotalOgHtml({});
    expect(meta(h, 'og:image')).toBe('https://tsuioku-no-kirameki.com/images/og-live-total.png');
  });
});

describe('streamerNameFromIndex', () => {
  it('index から名前を引き、壊れた形は空', () => {
    const index = { 91000001: ['配信者あかね', 1, ''], 2: 'bad' };
    expect(streamerNameFromIndex(index, '91000001')).toBe('配信者あかね');
    expect(streamerNameFromIndex(index, '2')).toBe('');
    expect(streamerNameFromIndex(index, '3')).toBe('');
    expect(streamerNameFromIndex(null, '91000001')).toBe('');
    expect(streamerNameFromIndex(index, 'abc')).toBe('');
  });
});

describe('streamerTotalHeadline', () => {
  it('名前があれば配信者の見出し、無ければ総合の見出し', () => {
    expect(streamerTotalHeadline('配信者あかね')).toBe('配信者あかねの応援者ランキング（ギフト・広告・コメント）');
    expect(streamerTotalHeadline('  ')).toBe(TOTAL_OG_TITLE);
    expect(streamerTotalHeadline(null)).toBe(TOTAL_OG_TITLE);
  });
});
