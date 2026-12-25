/**
 * サポーターのページ(支払いの直後)の「コードをコピー」を、本物のクリップボードで確かめる。支払いの返事だけ作り物。
 */
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

const ORIGIN = 'https://app.tsuioku-no-kirameki.com';
const CODE = 'KIRA-1234-ABCD';
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };

/** @param {import('@playwright/test').Page} page @param {Promise<void>} paid 支払いの確認が終わるとき */
async function openPaid(page, paid) {
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/api/billing') {
      if (u.searchParams.get('action') !== 'claim') return route.fulfill({ json: {} });
      await paid;
      return route.fulfill({ json: { code: CODE } });
    }
    const type = TYPES[u.pathname.split('.').pop()];
    if (u.origin !== ORIGIN || !type) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: type, body: await readFile(`.${u.pathname}`) });
  });
  await page.goto(`${ORIGIN}/app/supporter.html?session_id=cs_test_1`);
}

test('コードをコピーすると、貼り付けたときに同じコードになる。確認中は写さない', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  let pay = () => {};
  await openPaid(page, new Promise((r) => { pay = () => r(undefined); }));
  const button = page.locator('#copyBtn');
  await button.click();
  await expect(button).toHaveText('まだコードがありません');

  pay();
  await expect(page.locator('#code')).toHaveText(CODE);
  await expect(button).toHaveText('コードをコピー');
  await button.click();
  await expect(button).toHaveText('コピーしました');
  await page.locator('#portalCode').fill('');
  await page.locator('#portalCode').focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.locator('#portalCode')).toHaveValue(CODE);
  await expect(button).toHaveText('コードをコピー');
});

test('コピーできないブラウザでは理由を出し、コードを選んだ状態にする', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('denied'));
    document.execCommand = () => false;
  });
  await openPaid(page, Promise.resolve());
  await expect(page.locator('#code')).toHaveText(CODE);
  await page.locator('#copyBtn').click();
  await expect(page.locator('#copyBtn')).toContainText('コピーできませんでした');
  expect(await page.evaluate(() => String(getSelection()).trim())).toBe(CODE);
});
