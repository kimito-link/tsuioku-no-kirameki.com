import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { youtubeHqThumbnailUrl } from '../../src/lib/youtube/youtubeThumbnailUrl.js';
import { ytSummaryToNicoSnapshot } from '../../extension-youtube/src/ytNicoShim.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '../..');

/** CI では /workspace に書けないので、書ける場所へ順に倒す */
function resolveShotDir() {
  const candidates = [
    process.env.THUMB_GUARD_SHOT_DIR,
    '/workspace/screenshots-thumb-404',
    path.join(ROOT, 'test-results/thumb-404'),
  ].filter(Boolean);
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      /* 次の候補 */
    }
  }
  return path.join(ROOT, 'test-results/thumb-404');
}
const SHOT_DIR = resolveShotDir();
const YT_VIDEO = 'kKl0E22tU78';
const YT_LIVE = 'jfKfPfyJRdk';

/** 公式サムネ相当の見え方（ネットワーク応答用・外部通信なし） */
const TINY_JPEG = fs.readFileSync(path.join(HERE, 'fixtures/thumb-guard/youtube-hq.jpg'));

const CASES = [
  { label: 'YouTube 動画', key: YT_VIDEO, sum: { contentKind: 'video', isLive: false } },
  { label: 'YouTube ライブ', key: YT_LIVE, sum: { contentKind: 'live', isLive: true } },
  { label: 'YouTube ショート', key: 'abcdefghijk', sum: { contentKind: 'video', isLive: false } },
  { label: 'ツイキャス録画', key: 'tcmov:movie_owner/1234567890', sum: { contentKind: 'video', isLive: false } },
  { label: 'ニコニコ動画 sm9', key: 'sm9', sum: { contentKind: 'video', isLive: false } },
  { label: 'ニコ生', key: 'lv345195632', sum: { contentKind: 'live', isLive: true } },
  { label: 'Twitch 録画', key: 'twvod:987654321', sum: { contentKind: 'video', isLive: false } },
  { label: 'Twitch ライブ', key: 'tw.examplelogin.12345', sum: { contentKind: 'live', isLive: true } },
  { label: 'Kick 録画', key: 'kkvod:caster/abcde-vod01', sum: { contentKind: 'video', isLive: false } },
];

function cardModel(c) {
  const snap = ytSummaryToNicoSnapshot(c.sum, c.key, c.label, {});
  const helperUrl = youtubeHqThumbnailUrl(c.key);
  return {
    label: c.label,
    key: c.key,
    platform: String(snap.platform || ''),
    thumbnailUrl: String(snap.thumbnailUrl || ''),
    helperUrl,
  };
}

test('横の欄: 他サービスは i.ytimg.com に飛ばず、YouTube だけ公式サムネを出す', async ({ page }) => {
  const cards = CASES.map(cardModel);

  /** @type {{ url: string, status: number }[]} */
  const ytimg = [];
  await page.route(/https?:\/\/(i\.ytimg\.com|img\.youtube\.com)\//i, async (route) => {
    const url = route.request().url();
    const ok = CASES.filter((c) => c.key === YT_VIDEO || c.key === YT_LIVE || c.key === 'abcdefghijk')
      .some((c) => url.includes(`/vi/${c.key}/`));
    const status = ok ? 200 : 404;
    ytimg.push({ url, status });
    if (!ok) {
      await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'image/jpeg', body: TINY_JPEG });
  });

  const html = `<!doctype html>
<meta charset="utf-8">
<title>横の欄のサムネ取り違え 0.1.2293</title>
<style>
  html, body { margin: 0; background: #0f141c; color: #e8edf5; font-family: system-ui, sans-serif; }
  body { padding: 24px; }
  h1 { font-size: 18px; margin: 0 0 8px; }
  p { font-size: 12px; color: #b9c3d3; margin: 0 0 16px; }
  .grid { display: grid; grid-template-columns: repeat(3, 220px); gap: 16px; }
  .card { border: 1px solid #2a3546; border-radius: 10px; background: #161d28; padding: 10px; }
  .card h2 { font-size: 13px; margin: 0 0 8px; }
  .thumb-wrap { width: 200px; height: 112px; border-radius: 6px; background: #0b1018; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .thumb-wrap img { width: 200px; height: 112px; object-fit: cover; }
  .empty { font-size: 11px; color: #8ea0b8; }
  .meta { font-size: 10px; margin-top: 8px; word-break: break-all; color: #9db0c8; }
  .ok { color: #7dffa6; }
  .bad { color: #ff8a8a; }
</style>
<h1>横の欄のサムネ（0.1.2293）</h1>
<p>YouTube だけ公式サムネを出し、他サービスは i.ytimg.com へ飛ばないこと。</p>
<div class="grid" id="grid"></div>
<script>
  const cards = ${JSON.stringify(cards)};
  const grid = document.getElementById('grid');
  for (const c of cards) {
    const el = document.createElement('article');
    el.className = 'card';
    el.dataset.key = c.key;
    const hasYt = /i\\.ytimg\\.com|img\\.youtube\\.com/.test(c.thumbnailUrl);
    const img = c.thumbnailUrl
      ? '<img alt="" referrerpolicy="no-referrer" src="' + c.thumbnailUrl.replace(/"/g, '') + '">'
      : '<span class="empty">サムネなし（404 を起こさない）</span>';
    el.innerHTML = '<h2>' + c.label + '</h2><div class="thumb-wrap">' + img + '</div>'
      + '<div class="meta">platform: ' + c.platform
      + '<br>ytimg: <span class="' + (hasYt ? 'bad' : 'ok') + '">' + (hasYt ? 'yes' : 'no') + '</span>'
      + '<br><span class="url">' + (c.thumbnailUrl || '(empty)') + '</span></div>';
    if (hasYt) el.dataset.ytimg = '1';
    grid.appendChild(el);
  }
</script>`;

  await page.setViewportSize({ width: 760, height: 900 });
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  // YouTube の画像が載るまで待つ（ルートで 200 を返す）
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('img')];
    return imgs.length >= 3 && imgs.every((img) => img.complete);
  });

  const nonYtCards = cards.filter((c) => !['kKl0E22tU78', 'jfKfPfyJRdk', 'abcdefghijk'].includes(c.key));
  for (const c of nonYtCards) {
    expect(c.thumbnailUrl, c.label).not.toMatch(/i\.ytimg\.com|img\.youtube\.com/);
    expect(c.helperUrl, c.label).toBe('');
  }
  expect(cards[0].thumbnailUrl).toBe(`https://i.ytimg.com/vi/${YT_VIDEO}/hqdefault.jpg`);
  expect(cards[1].thumbnailUrl).toBe(`https://i.ytimg.com/vi/${YT_LIVE}/hqdefault.jpg`);

  await page.screenshot({ path: path.join(SHOT_DIR, 'sidepanel-thumbs-all-platforms.png'), fullPage: true });
  const ytCard = page.locator('article.card', { hasText: 'YouTube 動画' });
  const tcCard = page.locator('article.card', { hasText: 'ツイキャス録画' });
  await ytCard.screenshot({ path: path.join(SHOT_DIR, 'youtube-video-thumb-ok.png') });
  await tcCard.screenshot({ path: path.join(SHOT_DIR, 'twitcasting-vod-no-ytimg.png') });

  const ytimg404 = ytimg.filter((r) => r.status === 404);
  const ytimgReqForNonYt = ytimg.filter((r) =>
    nonYtCards.some((c) => r.url.includes(encodeURIComponent(c.key)) || r.url.includes(c.key))
  );
  expect(ytimg404, JSON.stringify(ytimg404)).toEqual([]);
  expect(ytimgReqForNonYt, JSON.stringify(ytimgReqForNonYt)).toEqual([]);
  expect(ytimg.length).toBeGreaterThanOrEqual(3);
  fs.writeFileSync(
    path.join(SHOT_DIR, 'network-ytimg.json'),
    JSON.stringify({ requests: ytimg, notFound: ytimg404.length, cards }, null, 2)
  );
});
