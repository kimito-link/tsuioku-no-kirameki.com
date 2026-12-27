// ふわっちの視聴ページの代わり(作り物の応答)と、拡張を読み込んだブラウザ。
import { test as base, chromium } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');

export const LIVE_ID = '24680';
export const HOST_ID = 42;
export const KEY = `ww.${LIVE_ID}.${HOST_ID}`;

export const PAGE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>ふわっち</title></head><body>
<form id="f" class="item-form-area"><input type="text" placeholder="コメントを入力"><button type="submit">送信</button></form>
<script>
  window.__sent = [];
  const el = document.querySelector('input');
  let value = ''; // 本物と同じく、input の知らせで受け取った値だけを送る
  el.addEventListener('input', () => { value = el.value; });
  document.getElementById('f').addEventListener('submit', (e) => {
    e.preventDefault();
    window.__sent.push(value);
    value = '';
    el.value = '';
  });
</script></body></html>`;

export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:https?|all)_proxy$/i.test(k))),
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`, '--no-proxy-server'],
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
});

/** @param {import('@playwright/test').BrowserContext} context */
export async function extWorker(context) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}

export const user = (id, name, extra = {}) => ({ id, name, user_path: `w:u${id}`, ...extra });
export const LIVE = (status) => ({
  id: Number(LIVE_ID),
  title: 'テストざつだん',
  user: user(HOST_ID, 'テストはいしん', { icon_url: 'https://img.whowatch.tv/u/42.jpg' }),
  started_at: Date.parse('2026-11-08T09:00:00Z'),
  view_count: 33,
  total_view_count: 4567,
  live_status: status,
});
/**
 * イベントの問い合わせなら答える。
 * @param {import('@playwright/test').Route} route
 * @param {URL} u
 * @param {Record<string, string>} headers
 */
export async function answerEvent(route, u, headers) {
  // イベントの順位(ログイン不要・2026-11-11 PC 実測の形・値は作り物)。1つの配信が複数のイベントに出ている
  if (u.pathname === '/events/event_info' && u.searchParams.get('live_id') === LIVE_ID) {
    const ev = [
      { event_key: 'b', event_name: 'テストイベントB', group_name: '', rank: 12 },
      { event_key: 'a', event_name: 'テストイベントA', group_name: '新人部門', rank: 2, buttons: [{ type: 'RANKING', ranking_type: 'TEST_A' }] },
    ];
    await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(ev) });
    return true;
  }
  // 部門の順位表(2026-12-27 実ページの形・値は作り物)
  if (u.pathname === '/rankings/test_a' && u.searchParams.get('publisher_id') === String(HOST_ID)) {
    const rankings = [['トップさん', 90000, 31], ['この配信さん', 80000, HOST_ID], ['さんばんさん', 700, 33]].map(([name, point, id], i) => ({ rank: i + 1, point, user: { ...user(Number(id), String(name)) } }));
    const body = [{ title: 'リアルタイム更新中', rankings, publisher_ranking: { rank: 2, point: 80000, next_rank: 1, ranking_up_point: 10001 } }];
    await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
    return true;
  }
  return false;
}

export const EVENT_BOARD = {
  label: 'whowatch',
  heading: 'イベント順位・新人部門・テストイベントA',
  self: ['この配信 2位', '80,000pt', '次まであと 10,001pt'],
  rows: ['1. トップさん 90,000pt', '2. この配信さん 80,000pt', '3. さんばんさん 700pt'],
};
