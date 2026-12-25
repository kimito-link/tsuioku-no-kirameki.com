/**
 * ニコ生の視聴ページの代わり。記録の画面と保存を、本物のサイトへ出ずに確かめる試験で使う。
 */
import { readAllCommentsForLive } from '../../src/lib/readAllCommentsForLive.js';

/** @param {string} id 番組 @param {string} page URL の ID(チャンネル放送は ch…) @param {number} [beginTime] Unix 秒 @param {string} [status] */
function watchHtml(id, page, beginTime = 1700000000, status = 'ON_AIR') {
  const data = {
    ...(page.startsWith('ch') ? { socialGroup: { id: page } } : {}),
    program: {
      nicoliveProgramId: id,
      status,
      title: 'テスト配信',
      beginTime,
      endTime: beginTime + 3600
    }
  };
  return `<!doctype html><html><head><title>テスト</title></head><body>
<script id="embedded-data" data-props='${JSON.stringify(data)}'></script>
<div class="ga-ns-comment-panel"><div class="comment-data-grid"><div class="body"><div class="table" id="mock-table"></div></div></div></div>
</body></html>`;
}

/**
 * 視聴ページだけ手元のHTML。それ以外の http は空で返し、本物のサイトへ出さない。
 * @param {import('@playwright/test').BrowserContext} context
 * @param {number} [beginTime] Unix 秒
 * @param {(id: string) => string} [programOf] URL の ID から番組の ID を返す(チャンネル放送 ch… の今の回)
 * @param {string} [status] 終わった番組は 'ENDED'
 */
export async function routeWatchOnly(context, beginTime, programOf = (id) => id, status = 'ON_AIR') {
  await context.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (!/^https?:$/.test(u.protocol)) return route.continue();
    if (
      u.hostname === 'live.nicovideo.jp' &&
      /^\/watch\/(?:lv|ch)\d+/.test(u.pathname) &&
      route.request().resourceType() === 'document'
    ) {
      const id = u.pathname.split('/')[2];
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: watchHtml(programOf(id), id, beginTime, status) });
    }
    return route.fulfill({ status: 204, body: '' });
  });
}

/** 最初の通信が route に間に合わなければ、1回だけ開き直す。 */
export async function openWatch(context, id) {
  const page = await context.newPage();
  const url = `https://live.nicovideo.jp/watch/${id}`;
  const arrived = () => page.evaluate(() => Boolean(document.getElementById('mock-table')));
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  } catch {
    /* 新しいタブの最初の通信は route より先に出ることがある */
  }
  if (!(await arrived())) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  }
  return page;
}

export async function extWorker(context) {
  const found = context.serviceWorkers().find((w) => w.url().endsWith('/background.js'));
  if (found) return found;
  return context.waitForEvent('serviceworker', { timeout: 60_000 });
}

/** 製品の画面と同じ読み方(本体・チャンク・テール・取り置きを重ね、同じ番号の通信の版へ畳む)。 */
export function shownRows(sw, lv) {
  return readAllCommentsForLive(lv, {
    readAllFromCommentDb: async () => [],
    getMany: (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys),
    nowMs: Date.now()
  });
}

/** コメント欄を、番号つきの行で描き直す。 @param {import('@playwright/test').Page} page @param {[number, string][]} rows */
export function drawComments(page, rows) {
  return page.evaluate((list) => {
    document.getElementById('mock-table').innerHTML = list.map(([no, text]) =>
      `<div class="table-row" role="row" data-comment-type="normal"><span class="comment-number">${no}</span><div class="content-area"><span class="comment-text">${text}</span></div></div>`).join('');
  }, rows);
}

/** 通信の行・ギフトを、拡張の取り込み口へ渡す(視聴ページの中の拡張と同じ形)。 @param {import('@playwright/test').Page} page @param {Record<string, unknown>} message */
export async function postIntercept(page, message) {
  const posted = await page.evaluate((m) => {
    const token = document.documentElement.getAttribute('data-nls-page-token') || '';
    if (token) window.postMessage({ ...m, _token: token }, '*');
    return Boolean(token);
  }, message);
  if (!posted) throw new Error('拡張が視聴ページに入っていない');
}
