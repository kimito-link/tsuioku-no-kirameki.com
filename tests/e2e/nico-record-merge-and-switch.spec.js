/**
 * 画面の行と、同じ番号の通信の行は1件に畳む。
 * 保存を待っている行は、同じタブの別の配信の記録に入らない。
 */
import { testOffline as test, expect } from './fixtures.js';
import { readAllCommentsForLive } from '../../src/lib/readAllCommentsForLive.js';

const POLL = { timeout: 20_000 };

/** @param {string} id @param {number} [beginTime] Unix 秒 */
function watchHtml(id, beginTime = 1700000000) {
  const data = {
    program: {
      nicoliveProgramId: id,
      status: 'ON_AIR',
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

/** 視聴ページだけ手元のHTML。それ以外の http は空で返し、本物のサイトへ出さない。 */
async function routeWatchOnly(context, beginTime) {
  await context.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (!/^https?:$/.test(u.protocol)) return route.continue();
    if (
      u.hostname === 'live.nicovideo.jp' &&
      /^\/watch\/lv\d+/.test(u.pathname) &&
      route.request().resourceType() === 'document'
    ) {
      const id = u.pathname.split('/')[2];
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: watchHtml(id, beginTime) });
    }
    return route.fulfill({ status: 204, body: '' });
  });
}

/** 最初の通信が route に間に合わなければ、1回だけ開き直す。 */
async function openWatch(context, id) {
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

async function extWorker(context) {
  const found = context.serviceWorkers().find((w) => w.url().endsWith('/background.js'));
  if (found) return found;
  return context.waitForEvent('serviceworker', { timeout: 60_000 });
}

/**
 * 本体・チャンク・テール・取り置きを別々に読む。溢れ(spill)も取り置きに含める。
 * 1つの鍵が無いだけでは「無い」にしない。
 * @param {import('@playwright/test').Worker} sw
 * @param {string} lv
 */
function readPlaces(sw, lv) {
  return sw.evaluate(async (id) => {
    const mainKey = `nls_comments_${id}`;
    const indexKey = `nls_cchunk_index_${id}`;
    const tailKey = `nls_ctail_${id}`;
    const stagedKey = `nls_swbf_staged_${id}`;
    const bag = await chrome.storage.local.get([mainKey, indexKey, tailKey, stagedKey]);
    const index = bag[indexKey];
    const hasChunkIndex = Boolean(
      index &&
        typeof index === 'object' &&
        Number(index.v) === 1 &&
        Array.isArray(index.seqs) &&
        Number.isFinite(Number(index.total)) &&
        String(index.liveId || '').toLowerCase() === id
    );
    const chunkKeys = hasChunkIndex
      ? index.seqs.map((seq) => `nls_cchunk_${id}_${Math.max(0, Math.floor(Number(seq) || 0))}`)
      : [];
    const chunksBag = chunkKeys.length ? await chrome.storage.local.get(chunkKeys) : {};
    const asRows = (value) => {
      if (Array.isArray(value)) return value;
      if (value && typeof value === 'object' && Array.isArray(value.rows)) return value.rows;
      return [];
    };
    const chunks = chunkKeys.flatMap((key) => asRows(chunksBag[key]));
    const stagedBody = bag[stagedKey];
    const spillPrefix = `nls_swbf_staged_${id}__spill_`;
    const spillKeys =
      stagedBody && typeof stagedBody === 'object' && Array.isArray(stagedBody.spills)
        ? stagedBody.spills.filter((key) => typeof key === 'string' && key.length > spillPrefix.length && key.startsWith(spillPrefix))
        : [];
    const spillBag = spillKeys.length ? await chrome.storage.local.get(spillKeys) : {};
    const staged = asRows(stagedBody).concat(spillKeys.flatMap((key) => asRows(spillBag[key])));
    return {
      main: asRows(bag[mainKey]),
      chunks,
      tail: asRows(bag[tailKey]),
      staged,
      hasChunkIndex
    };
  }, lv);
}

/** 製品の画面と同じ読み方(本体・チャンク・テール・取り置きを重ね、同じ番号の通信の版へ畳む)。 */
function shownRows(sw, lv) {
  return readAllCommentsForLive(lv, {
    readAllFromCommentDb: async () => [],
    getMany: (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys),
    nowMs: Date.now()
  });
}

/** 欠落の確認用。インデックスがあっても本体を捨てずに見る。 */
function everyRow(places) {
  return [...places.main, ...places.chunks, ...places.tail, ...places.staged];
}

function rowsOfNo(rows, no) {
  return rows.filter((row) => String(row?.commentNo ?? '').trim() === no);
}

/** 保存を待たせた行(番号11・本文「テスト」)が入っているか。 */
function hasWaiting(rows) {
  return rows.some((row) => row?.text === 'テスト' || String(row?.commentNo ?? '').trim() === '11');
}

/** @param {import('@playwright/test').Page} page @param {{ no: string, text: string }[]} items */
async function addDomRows(page, items) {
  await page.evaluate((list) => {
    const root = document.getElementById('mock-table');
    for (const item of list) {
      const row = document.createElement('div');
      row.className = 'table-row';
      row.setAttribute('data-comment-type', 'normal');
      const num = document.createElement('span');
      num.className = 'comment-number';
      num.textContent = item.no;
      const area = document.createElement('div');
      area.className = 'content-area';
      const text = document.createElement('span');
      text.className = 'comment-text';
      text.textContent = item.text;
      area.append(text);
      row.append(num, area);
      root.append(row);
    }
  }, items);
}

/** 取り込み件数。保存済みかどうかには使わない。 @param {import('@playwright/test').Worker} sw @param {string} lv */
function pageDiagnostics(sw, lv) {
  return sw.evaluate(async (id) => {
    const tabs = await chrome.tabs.query({ url: `https://live.nicovideo.jp/watch/${id}*` });
    const tab = tabs[0];
    if (!tab?.id) return { ok: false, error: 'no_tab' };
    try {
      return await chrome.tabs.sendMessage(tab.id, { type: 'NLS_AI_SHARE_PAGE_DIAGNOSTICS' }, { frameId: 0 });
    } catch (e) {
      return { ok: false, error: e && typeof e === 'object' && 'message' in e ? String(e.message) : 'send_failed' };
    }
  }, lv);
}

function ingestSum(res) {
  const counts = res?.diagnostics?.giftDiagnostics?.commentObservability?.commentIngestBySource;
  if (!counts) throw new Error('取り込み件数が診断の返事に無い');
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

test('画面の行のあとに同じ番号の通信が届くと、1件のまま本文とvposが通信の版になる', async ({ context }) => {
  const live = 'lv145300005';
  await routeWatchOnly(context);
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  await addDomRows(page, [
    { no: '5', text: 'abc' },
    { no: '6', text: 'テスト' }
  ]);
  // 番号5が本文 abc で1件になるまで待ってから、通信の行を渡す。
  await expect
    .poll(async () => {
      const rows = await shownRows(sw, live);
      return {
        five: rowsOfNo(rows, '5').map((row) => row.text),
        six: rowsOfNo(rows, '6').map((row) => row.text)
      };
    }, POLL)
    .toEqual({ five: ['abc'], six: ['テスト'] });

  const posted = await page.evaluate(() => {
    const token = document.documentElement.getAttribute('data-nls-page-token') || '';
    if (!token) return false;
    window.postMessage(
      { type: 'NLS_INTERCEPT_CHAT_ROWS', _token: token, rows: [{ commentNo: '5', text: 'abc😀', vpos: 100 }] },
      '*'
    );
    return true;
  });
  expect(posted).toBe(true);

  await expect
    .poll(async () => {
      const rows = await shownRows(sw, live);
      return {
        fiveText: rowsOfNo(rows, '5').map((row) => row.text),
        fiveVpos: rowsOfNo(rows, '5').map((row) => row.vpos),
        six: rowsOfNo(rows, '6').map((row) => row.text)
      };
    }, POLL)
    .toEqual({ fiveText: ['abc😀'], fiveVpos: [100], six: ['テスト'] });
});

test('保存を待っている行は、同じタブで別の配信へ切り替えても、その配信の記録に入らない', async ({ context }) => {
  const liveA = 'lv153300001';
  const liveB = 'lv153300002';
  const nextB = `https://live.nicovideo.jp/watch/${liveB}`;
  await routeWatchOnly(context);
  const sw = await extWorker(context);
  const page = await openWatch(context, liveA);

  await addDomRows(page, [{ no: '10', text: 'りんく' }]);
  await expect
    .poll(
      async () =>
        everyRow(await readPlaces(sw, liveA)).some(
          (row) => row?.text === 'りんく' && String(row?.commentNo ?? '').trim() === '10'
        ),
      POLL
    )
    .toBe(true);
  // 保存は間隔をあけて行われる。直前に1件保存させて、次の行が保存を待つ時間を作る。
  await addDomRows(page, [{ no: '12', text: 'こん太' }]);
  await expect
    .poll(async () => rowsOfNo(everyRow(await readPlaces(sw, liveA)), '12').length, { ...POLL, intervals: [20] })
    .toBeGreaterThan(0);
  const baseline = ingestSum(await pageDiagnostics(sw, liveA));
  await addDomRows(page, [{ no: '11', text: 'テスト' }]);
  // 保存の前に移るので、書き込み待ちへ入ったかを細かく見る。
  await expect.poll(async () => ingestSum(await pageDiagnostics(sw, liveA)), { ...POLL, intervals: [20] }).toBeGreaterThan(baseline);
  expect(hasWaiting(everyRow(await readPlaces(sw, liveA)))).toBe(false);
  expect(hasWaiting(everyRow(await readPlaces(sw, liveB)))).toBe(false);

  await page.evaluate((url) => {
    document.getElementById('mock-table').replaceChildren();
    window.nlsStayMark = 'stay';
    history.pushState({}, '', url);
  }, nextB);
  await expect
    .poll(async () => page.evaluate(() => ({ mark: window.nlsStayMark, href: location.href })), POLL)
    .toEqual({ mark: 'stay', href: nextB });
  // 切り替えた瞬間に、待ち行はまだどの置き場にも無い。
  expect(hasWaiting(everyRow(await readPlaces(sw, liveA)))).toBe(false);
  expect(hasWaiting(everyRow(await readPlaces(sw, liveB)))).toBe(false);

  await expect
    .poll(async () => {
      const res = await pageDiagnostics(sw, liveB);
      return res?.ok === true ? String(res.liveId || '') : '';
    }, POLL)
    .toBe(liveB);
  await addDomRows(page, [{ no: '1', text: 'つぎの配信' }]);
  await expect
    .poll(
      async () =>
        everyRow(await readPlaces(sw, liveB)).some(
          (row) => row?.text === 'つぎの配信' && String(row?.commentNo ?? '').trim() === '1'
        ),
      POLL
    )
    .toBe(true);

  const rowsB = everyRow(await readPlaces(sw, liveB));
  expect(rowsB.some((row) => row?.text === 'つぎの配信' && String(row?.commentNo ?? '').trim() === '1')).toBe(true);
  expect(hasWaiting(rowsB)).toBe(false);
  // 前の配信の待ち行の保存は、次の配信の保存より後に終わることがある。
  await expect
    .poll(
      async () =>
        everyRow(await readPlaces(sw, liveA)).some(
          (row) => row?.text === 'テスト' && String(row?.commentNo ?? '').trim() === '11'
        ),
      POLL
    )
    .toBe(true);
  expect(hasWaiting(everyRow(await readPlaces(sw, liveB)))).toBe(false);
});

test('同じタブで別の番組へ移ったあと、残っている前の番組の開始時刻でコメントの時刻をずらさない', async ({ context }) => {
  const liveA = 'lv153300011';
  const liveB = 'lv153300012';
  await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 300); // 前の番組は5分前に始まった
  const sw = await extWorker(context);
  const page = await openWatch(context, liveA);
  await addDomRows(page, [{ no: '10', text: 'りんく' }]);
  await expect.poll(async () => rowsOfNo(everyRow(await readPlaces(sw, liveA)), '10').length, POLL).toBeGreaterThan(0);

  await page.evaluate((url) => {
    document.getElementById('mock-table').replaceChildren();
    history.pushState({}, '', url);
  }, `https://live.nicovideo.jp/watch/${liveB}`);
  await expect.poll(async () => String((await pageDiagnostics(sw, liveB))?.liveId || ''), POLL).toBe(liveB);

  const sentAt = Date.now();
  await page.evaluate(() => {
    const token = document.documentElement.getAttribute('data-nls-page-token') || '';
    window.postMessage(
      { type: 'NLS_INTERCEPT_CHAT_ROWS', _token: token, rows: [{ commentNo: '1', text: 'つぎの配信', vpos: 100 }] },
      '*'
    );
  });
  await expect.poll(async () => rowsOfNo(everyRow(await readPlaces(sw, liveB)), '1').length, POLL).toBeGreaterThan(0);
  const [row] = rowsOfNo(everyRow(await readPlaces(sw, liveB)), '1');
  expect(Math.abs(Number(row.capturedAt) - sentAt)).toBeLessThan(60_000);
});
