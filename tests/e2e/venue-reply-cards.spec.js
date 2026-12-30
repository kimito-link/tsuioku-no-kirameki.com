// venue-reply-cards.spec.js — 会場の返信つきのカードから、名前・「投稿者」の札・本文がはみ出さず、同じ段のカードの下端がそろうか。
//   2026-12-31 りんくの画面(Instagram・横約950px): 札が枠の右へ出て、名前は1文字分につぶれ、カードの高さがばらばらだった。
import { test, expect } from './fixtures.js';
import { igMediaIdFromShortcode } from '../../src/lib/instagram/igParse.js';

const CODE = 'DSampleCd1_';
const ID = igMediaIdFromShortcode(CODE);
const SHOTS = process.env.VENUE_TOP_SHOTS || '';
const URL_TEXT = 'https://maps.app.example/PCAtUVMTG5pDnNNk6?g_st=ac';
/** @type {Array<[string, string]>} 本文と、投稿した人の返信(空なら返信なし) */
const CARDS = [
  ['Need this exact location please. Thank you so much', `@person.0 ${URL_TEXT} Thanks👏`],
  ['❤️', '@person.1 👏👏'],
  ['Yeah such amazing😍😍🔥🔥', 'Thanks😍'],
  [URL_TEXT, '@person.3 👀👀👀'],
  ['やっぱり東京タワーが1番だね😍', '僕も東京タワーが大好きです🥰'],
  ['きれい', ''],
  ['夜景が最高でした。次は家族みんなで行きたいです。', ''],
  ['My dream place 😍❤️', "@person.7 I'm glad you like it, please come and see it at night, it is much more beautiful than the picture"]
];
const user = (username, full_name) => ({ username, full_name, is_verified: username === 'joker_gourmet', profile_pic_url: '' });
const row = (pk, u, text, over = {}) => ({ pk, text, created_at: 1_798_000_000, comment_like_count: 1, child_comment_count: 0, user: u, ...over });
const owner = user('joker_gourmet', 'JOKER グルメと夜景');
const comments = CARDS.map(([text, reply], i) => row(`1800000${i}`, user(`person.${i}`, `ひとり ${i}`), text, reply
  ? { child_comment_count: 1, preview_child_comments: [row(`1800010${i}`, owner, reply)] } : {}));
const PAGE = `<!doctype html><meta charset="utf-8"><title>Instagram</title><script type="application/json">${JSON.stringify({ items: [{ code: CODE, pk: ID, taken_at: 1_797_900_000, like_count: 10, comment_count: 8, caption: { text: '塔' }, user: owner }] })}</script><script>
const x = new XMLHttpRequest(); x.open('GET', '/api/v1/media/${ID}/comments/'); x.send();</script>`;

test('返信つきのカードは、名前・札・本文が枠に収まり、同じ段で高さがそろう', async ({ context }) => {
  test.setTimeout(90_000);
  await context.route(/^https:\/\/(?!127)/, (r) => {
    if (new URL(r.request().url()).pathname.startsWith('/api/')) return r.fulfill({ json: { comment_count: 8, has_more_comments: false, has_more_headload_comments: false, comments } });
    return r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }) : r.abort();
  });
  const page = await context.newPage();
  await page.goto(`https://www.instagram.com/p/${CODE}/`);
  await page.locator('#nlsb-venue-root .nlsb-toggle').click();
  const units = page.locator('#nlsb-venue-root .nlsb-vgrid-unit');
  await expect(units).toHaveCount(CARDS.length, { timeout: 30_000 });
  await expect(page.locator('#nlsb-venue-root .nlsb-vgrid-reply')).toHaveCount(CARDS.filter((c) => c[1]).length);

  for (const [width, height] of [[1280, 900], [1000, 1100], [560, 800], [390, 800]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/cards-${width}.png` });
    const bad = await units.evaluateAll((els) => {
      const out = [];
      /** @type {Array<{ top: number[], bottom: number[] }>} 左へ戻ったら次の段 */
      const rows = [];
      let left = Infinity;
      for (const el of els) {
        const bubble = /** @type {HTMLElement} */ (el.querySelector('.nlsb-vgrid-bubble'));
        const box = bubble.getBoundingClientRect();
        if (box.left <= left) rows.push({ top: [], bottom: [] });
        left = box.left;
        rows[rows.length - 1].top.push(Math.round(box.top));
        rows[rows.length - 1].bottom.push(Math.round(box.bottom));
        for (const n of bubble.querySelectorAll('.nlsb-vgrid-replies *')) {
          const b = n.getBoundingClientRect();
          if (b.width && b.right > box.right) out.push(`はみ出し ${n.className} ${Math.round(b.right - box.right)}px`);
        }
        if (!bubble.querySelector('.nlsb-vgrid-reply')) continue;
        const width = (/** @type {string} */ sel) => Math.round(bubble.querySelector(sel)?.getBoundingClientRect().width || 0);
        if (width('.nl-reply-author__name') < 50) out.push(`名前がつぶれた ${width('.nl-reply-author__name')}px`);
        if (width('.nl-reply-author__owner') < 20) out.push('「投稿者」の札が出ていない');
        const text = /** @type {HTMLElement} */ (bubble.querySelector('.nlsb-vgrid-reply-text'));
        if (!text || text.scrollHeight > text.clientHeight + 1) out.push('返信の本文が切れた');
      }
      const gap = (/** @type {number[]} */ v) => Math.max(...v) - Math.min(...v);
      for (const r of rows) if (gap(r.top) > 1 || gap(r.bottom) > 1) out.push(`段の端がずれた 上 ${gap(r.top)}px・下 ${gap(r.bottom)}px`);
      return [...new Set(out)];
    });
    expect.soft(bad, `横 ${width}px`).toEqual([]);
  }
});
