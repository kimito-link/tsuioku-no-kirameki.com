// ニコ生タイムシフト: 実際のcontent→snapshot→パネル/会場の接続。サイトへの通信は全てfixtureで遮断する。
import { expectInfluenceFacesShown } from './influenceFaces.js';
import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const ID = 'lv888888888';
const extension = path.resolve('extension');
const pageHtml = (id, status) => {
  const data = { program: { nicoliveProgramId: id, status, title: 'タイムシフト検証', beginTime: 1700000000, endTime: 1700003600, statistics: { watchCount: 100, commentCount: 2 }, supplier: { name: '配信者', pageUrl: 'https://www.nicovideo.jp/user/999999' } } };
  return `<!doctype html><html><head><title>検証</title></head><body><script id="embedded-data" data-props='${JSON.stringify(data)}'></script><h1>タイムシフト検証</h1><div class="body" role="rowgroup"><div class="table"></div></div></body></html>`;
};

test('終了済み番組の本文・番号参照・応援をパネルと会場へ、ライブ/不明には追加しない', async () => {
  const context = await chromium.launchPersistentContext('', { channel: 'chromium', ...browserWindow(),
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  try {
    await context.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (!/^https?:$/.test(u.protocol)) return route.continue();
      if (u.hostname === 'live.nicovideo.jp' && /^\/watch\/lv\d+/.test(u.pathname) && route.request().resourceType() === 'document') {
        const id = u.pathname.split('/')[2];
        return route.fulfill({ status: 200, contentType: 'text/html', body: pageHtml(id, id === ID ? 'ENDED' : id === 'lv777777777' ? 'ON_AIR' : '') });
      }
      // コメントした人のプロフィール(本物の nvapi と同じ形・人数は作り物)
      const who = u.hostname === 'nvapi.nicovideo.jp' ? /^\/v1\/users\/(\d+)$/.exec(u.pathname)?.[1] : '';
      if (who) {
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ meta: { status: 200 }, data: { user: { id: Number(who), nickname: `user${who}`, followerCount: who === '123456' ? 52000 : 12, icons: {} } } }) });
      }
      return route.fulfill({ status: 204, body: '' });
    });
    const sw = context.serviceWorkers().find((w) => w.url().endsWith('/background.js')) || await context.waitForEvent('serviceworker');
    const base = `chrome-extension://${sw.url().split('/')[2]}`;
    await sw.evaluate(async (id) => {
      await chrome.storage.local.set({
        [`nls_comments_${id}`]: [
          { liveId: id, commentNo: '1', userId: '123456', nickname: 'りんく', text: 'ありがとう！', vpos: 2100 },
          { liveId: id, commentNo: '2', userId: '234567', nickname: 'こん太', text: '>>1 うれしい！', vpos: 3100 }],
        [`nls_gift_events_${id}`]: [{ userId: '123456', nickname: 'りんく', itemName: '応援メガホン', point: 10 }],
        [`nls_nicoad_api_ranking_${id}`]: { liveId: id, lastOk: true, rows: [{ name: 'たぬ姉', userPageUrl: 'https://www.nicovideo.jp/user/345678', contribution: 200 }] }
      });
    }, ID);
    const watch = await context.newPage(); await watch.goto(`https://live.nicovideo.jp/watch/${ID}`);
    const getSnapshot = () => sw.evaluate(async (id) => {
      const tabs = await chrome.tabs.query({ url: `https://live.nicovideo.jp/watch/${id}` });
      return chrome.tabs.sendMessage(tabs[0].id, { type: 'NLS_EXPORT_WATCH_SNAPSHOT' });
    }, ID);
    await expect.poll(async () => { try { return (await getSnapshot())?.snapshot?.nicoTimeshift?.status; } catch { return ''; } }, { timeout: 30000 }).toBe('ENDED');
    const popup = await context.newPage(); await popup.goto(`${base}/popup.html?inline=1&dock=sidepanel&lv=${ID}`);
    const card = popup.locator('.nls-ts-surface');
    await expect(card).toBeVisible({ timeout: 45000 });
    await expect(card).toContainText('ありがとう！');
    await expect(card).toContainText('>>1');
    await expect(card).toContainText('応援メガホン');
    await expect(card).toContainText('200pt');
    await expect(card).toContainText('ギフト 未計測');
    await expect(card).toContainText('公式コメント 2');
    await expect(card.locator('[data-emotion]')).toHaveCount(2);
    await popup.screenshot({ path: '.artifacts/timeshift-panel.png', fullPage: true });
    await expectInfluenceFacesShown(popup, expect, { label: 'ニコ生 タイムシフト' });
    const venue = await context.newPage(); await venue.goto(`${base}/venue.html?lv=${ID}`);
    await expect(venue.locator('.nls-ts-surface')).toContainText('ありがとう！', { timeout: 45000 });
    await expect(venue.locator('.nls-ts-surface')).toContainText('応援メガホン');
    await venue.screenshot({ path: '.artifacts/timeshift-venue.png' });
    // 開いた人の折りたたみは、ほかの人が書いて並びが変わっても同じ人のまま(PC の幅とスマホの幅)
    const line = (userId, no) => ({ liveId: ID, commentNo: String(no), userId, nickname: `人${userId}`, text: `${userId}の${no}行目`, vpos: no * 100 });
    const four = (userId, from) => [0, 1, 2, 3].map((i) => line(userId, from + i));
    // 記録と同じく、足した行は1行ずつ次の番号のチャンクに入れる(会場はまだ読んでいない番号だけを読む)
    const save = (rows) => sw.evaluate(([id, all, first]) => {
      const parts = [all.slice(0, first), ...all.slice(first).map((row) => [row])];
      return chrome.storage.local.set({ [`nls_cchunk_migrated_${id}`]: true, ...Object.fromEntries(parts.map((part, seq) => [`nls_cchunk_${id}_${seq}`, part])),
        [`nls_cchunk_index_${id}`]: { v: 1, liveId: id, seqs: parts.map((_, seq) => seq), total: all.length, maxPerChunk: 500 } });
    }, [ID, rows, 8]);
    let rows = [...four('222222', 11), ...four('111111', 15)];
    await save(rows);
    for (const [page, width, no] of [[popup, 1280, 31], [popup, 390, 32], [venue, 1280, 33], [venue, 390, 34]]) {
      await page.bringToFront();
      await page.setViewportSize({ width, height: 850 });
      await page.reload();
      const people = page.locator('.nls-ts-person');
      const outer = page.locator('.nls-ts-surface > details > summary');
      await expect(people.filter({ hasText: '人111111' })).toHaveCount(1, { timeout: 45000 });
      if (page === venue) await outer.click();
      await people.filter({ hasText: '人111111' }).locator('summary').click();
      rows = [...rows, line('222222', no)];
      await save(rows);
      await expect(people.filter({ hasText: '人222222' })).toContainText(`222222の${no}行目`, { timeout: 45000 });
      await expect(people.filter({ hasText: '人111111' }).locator('details')).toHaveAttribute('open', '');
      await expect(people.filter({ hasText: '人222222' }).locator('details')).not.toHaveAttribute('open', '');
      rows = [...rows, line('111111', no + 100)]; // 次の幅でも、開く人が先頭から始める
      await save(rows);
    }
    for (const id of ['lv777777777', 'lv666666666']) {
      await watch.goto(`https://live.nicovideo.jp/watch/${id}`);
      await popup.goto(`${base}/popup.html?inline=1&dock=sidepanel&lv=${id}`);
      await expect(popup.locator('.nls-ts-surface')).toHaveCount(0);
      await venue.goto(`${base}/venue.html?lv=${id}`);
      await expect(venue.locator('#nlsb-venue-stage')).toBeAttached();
      await expect(venue.locator('.nls-ts-surface')).toHaveCount(0);
    }
  } finally { await context.close(); }
});
