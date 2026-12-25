/**
 * 画面の行と、同じ番号の通信の行は1件に畳む。
 * 保存を待っている行は、同じタブの別の配信の記録に入らない。
 */
import { testOffline as test, expect } from './fixtures.js';
import { extWorker, openWatch, postIntercept, routeWatchOnly, shownRows } from './nicoWatchMock.js';

const POLL = { timeout: 20_000 };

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

  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: [{ commentNo: '5', text: 'abc😀', vpos: 100 }] });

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

  // 前の配信をもう一度開くと、取り置きが記録へ移り、移る直前の行も含めて減っていない
  await openWatch(context, liveA);
  await expect.poll(async () => (await readPlaces(sw, liveA)).staged.length, { timeout: 60_000 }).toBe(0);
  const back = (await shownRows(sw, liveA)).map((row) => `${row.commentNo}:${row.text}`).sort();
  expect(back).toEqual(['10:りんく', '11:テスト', '12:こん太']);
});

test('終わった番組を再生しても、記録の件数は増えず、時刻は番組の放送日になる', async ({ context }) => {
  const live = 'lv145300006';
  const begin = 1700000000;
  await routeWatchOnly(context, begin, undefined, 'ENDED');
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  await addDomRows(page, [{ no: '1', text: 'わこつ' }, { no: '2', text: 'きれい' }, { no: '3', text: 'おつ' }]);
  await expect.poll(async () => (await shownRows(sw, live)).length, POLL).toBe(3);

  // 再生で、同じコメントが公式の本文と番組内の時刻つきで届く
  await postIntercept(page, {
    type: 'NLS_INTERCEPT_CHAT_ROWS',
    rows: [{ commentNo: '1', text: 'わこつ😀', vpos: 1000 }, { commentNo: '2', text: 'きれい', vpos: 6000 }, { commentNo: '3', text: 'おつ', vpos: 12000 }]
  });
  const read = async () => (await shownRows(sw, live)).map((row) => [row.commentNo, row.text, Math.round(Number(row.capturedAt) / 1000) - begin]).sort();
  await expect.poll(read, POLL).toEqual([['1', 'わこつ😀', 10], ['2', 'きれい', 60], ['3', 'おつ', 120]]);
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
  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: [{ commentNo: '1', text: 'つぎの配信', vpos: 100 }] });
  await expect.poll(async () => rowsOfNo(everyRow(await readPlaces(sw, liveB)), '1').length, POLL).toBeGreaterThan(0);
  const [row] = rowsOfNo(everyRow(await readPlaces(sw, liveB)), '1');
  expect(Math.abs(Number(row.capturedAt) - sentAt)).toBeLessThan(60_000);
});

test('視聴ページを長く離れてから別の番組を開いても、前の番組の開始時刻でコメントの時刻をずらさない', async ({ context }) => {
  const liveA = 'lv153300111';
  const liveB = 'lv153300112';
  await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 300); // 前の番組は5分前に始まった
  const sw = await extWorker(context);
  const page = await openWatch(context, liveA);
  await addDomRows(page, [{ no: '10', text: 'りんく' }]);
  await expect.poll(async () => rowsOfNo(everyRow(await readPlaces(sw, liveA)), '10').length, POLL).toBeGreaterThan(0);

  // 視聴ページでない所に20秒を超えていると、いまの配信の番号が空になる。
  test.setTimeout(90_000);
  await page.evaluate(() => {
    document.getElementById('mock-table').replaceChildren();
    window.nlsWatchBody = [...document.body.children];
    document.body.replaceChildren(); // コメント欄が無いページへ移る
    history.pushState({}, '', 'https://live.nicovideo.jp/ranking');
  });
  await page.waitForTimeout(32_000);
  await page.evaluate((url) => {
    document.body.replaceChildren(...window.nlsWatchBody);
    history.pushState({}, '', url);
  }, `https://live.nicovideo.jp/watch/${liveB}`);
  await expect.poll(async () => String((await pageDiagnostics(sw, liveB))?.liveId || ''), POLL).toBe(liveB);

  const sentAt = Date.now();
  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: [{ commentNo: '1', text: 'つぎの配信', vpos: 100 }] });
  await expect.poll(async () => rowsOfNo(everyRow(await readPlaces(sw, liveB)), '1').length, POLL).toBeGreaterThan(0);
  const [row] = rowsOfNo(everyRow(await readPlaces(sw, liveB)), '1');
  expect(Math.abs(Number(row.capturedAt) - sentAt)).toBeLessThan(60_000);
});
