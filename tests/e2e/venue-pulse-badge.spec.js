/**
 * 会場の席の「+11件」「+1,200pt」の札が、同じ段のコメント数・ギフトの pt に重ならないことを【実ブラウザで】確かめる。
 * 2026-12-22: 名前が短い席(Kick の実ページ)で札が「💬75」の上に乗り、数字が読めなかった。
 *   - 札の左端が、数字の文字の右端より右にある
 *   - 数字は「…」で切れない
 *   - 札が付いても席の幅は変わらない(並びがずれない)
 * 正本: src/extension/venueBar.js の .nl-story-userlane-meta[data-stats]::after
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const SHOTS = process.env.VENUE_PULSE_SHOTS || '';
const LV = 'lv888888888';
/** 席の名前・数字・札。先頭の席から順に当てる */
const CASES = [
  { name: 'ao', stats: '💬75', pulse: '+2件' },
  { name: 'kai', stats: '💬125', pulse: '+11件' },
  { name: 'mo', stats: '💬1,234', pulse: '+25件' },
  { name: 'とてもながいなまえのおうえんしゃさん', stats: '💬1,234', pulse: '+99件' },
  { name: 'su', stats: '💬456', pulse: '+100件' },
  { name: 'yu', stats: '🎁1,200 💬3', pulse: '+500pt' },
  { name: 'rin', stats: '🎁12,000 💬45', pulse: '+12,000pt' }
];

function seed(now) {
  const comments = [];
  for (let i = 0; i < 60; i += 1) {
    comments.push({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: String(100000 + (i % 30)), nickname: `ユーザー${i % 30}`, capturedAt: now - (60 - i) * 1000 });
  }
  return { [`nls_comments_${LV}`]: comments };
}

test('席の「+N件」「+Npt」の札は、コメント数や pt に重ならず、席の幅も変えない', async ({ context }) => {
  test.setTimeout(90_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await sw.evaluate((items) => chrome.storage.local.set(items), seed(Date.now()));
  const page = await context.newPage();
  await page.setViewportSize({ width: 1028, height: 783 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  await expect.poll(async () => page.locator('.nlsb-seats .nl-story-userlane-meta[data-stats]').count(), { timeout: 30_000 }).toBeGreaterThan(CASES.length);
  await page.waitForTimeout(800);

  const rows = await page.evaluate((cases) => {
    const ctx = document.createElement('canvas').getContext('2d');
    const out = [];
    // 匿名の席(小さい形)でも同じことを見る
    for (const anon of [false, true]) {
      const cells = [...document.querySelectorAll('.nlsb-seats .nl-story-userlane-cell')].filter((c) => c.querySelector('.nl-story-userlane-meta[data-stats]'));
      cases.forEach((c, i) => {
        if (anon && c.stats.includes('🎁')) return; // 匿名の人に公式の pt は付かない
        const cell = cells[i + (anon ? cases.length : 0)];
        const meta = cell.querySelector('.nl-story-userlane-meta');
        cell.dataset.thumb = anon ? '0' : '1';
        meta.querySelector('.nl-story-userlane-meta__id')?.remove();
        meta.querySelector('.nl-story-userlane-meta__name').textContent = c.name;
        meta.dataset.stats = c.stats;
        delete cell.dataset.pulse;
        const before = cell.getBoundingClientRect().width;
        cell.dataset.pulse = c.pulse;
        cell.classList.add('is-hot');
        cell.style.animation = 'none'; // 付いた瞬間のふくらみを測らない
        const after = cell.getBoundingClientRect();
        const s = getComputedStyle(meta, '::after');
        const b = getComputedStyle(cell, '::after');
        ctx.font = s.font;
        const text = ctx.measureText(c.stats).width;
        const badge = parseFloat(b.width) + (b.boxSizing === 'border-box' ? 0 : parseFloat(b.paddingLeft) + parseFloat(b.paddingRight));
        const room = parseFloat(s.width) - (s.boxSizing === 'border-box' ? parseFloat(s.paddingRight) : 0);
        out.push({
          label: `${anon ? '匿名 ' : ''}${c.name} ${c.stats} ${c.pulse}`,
          gap: Math.round((after.right - badge - (meta.getBoundingClientRect().left + text)) * 10) / 10,
          cut: Math.round((text - room) * 10) / 10,
          grew: Math.round((after.width - before) * 10) / 10,
          width: Math.round(after.width)
        });
      });
    }
    return out;
  }, CASES);
  for (const r of rows) console.log(`${r.label}: すき間 ${r.gap}px / 切れ ${r.cut}px / 席の幅 ${r.width}px`);
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.locator('.nlsb-seats').screenshot({ path: path.join(SHOTS, 'venue-pulse-badge.png') });
  }
  const problems = [];
  for (const r of rows) {
    if (r.gap < 2) problems.push(`${r.label}: 札と数字のすき間が ${r.gap}px(2px 未満)`);
    if (r.cut > 1) problems.push(`${r.label}: 数字が ${r.cut}px 切れる`);
    if (Math.abs(r.grew) > 0.5) problems.push(`${r.label}: 札で席の幅が ${r.grew}px 変わる`);
  }
  expect(problems).toEqual([]);
});
