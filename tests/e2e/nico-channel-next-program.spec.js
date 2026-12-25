/**
 * チャンネル放送(watch/ch…)は、同じ URL のまま回ごとに番組(lv…)が替わる。次の回を開いたとき、前の回の
 * 終了の印・コメントの番号・件数が混ざらないことを、横の欄と保存の両方で見る。
 */
import { testOffline as test, expect } from './fixtures.js';
import { drawComments, extWorker, openWatch, routeWatchOnly, shownRows } from './nicoWatchMock.js';

const CH = 'ch2646440';
const FIRST = 'lv139200001';
const NEXT = 'lv139200002';
const POLL = { timeout: 30_000 };

test('チャンネル放送の次の回は、同じ番号のコメントも全部残り、前の回の終了の印と件数を引き継がない', async ({ context }) => {
  test.setTimeout(180_000);
  let program = FIRST;
  await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 600, () => program);
  const sw = await extWorker(context);
  const texts = async (lv) => (await shownRows(sw, lv)).map((r) => `${r.commentNo}:${r.text}`).sort();
  const ended = (lv) => sw.evaluate(async (key) => Boolean((await chrome.storage.local.get(key))[key]), `nls_live_ended_${lv}`);
  const page = await openWatch(context, CH);

  const finish = () => page.evaluate(() => {
    const guide = document.createElement('div');
    guide.className = '___program-end-guide___abc12';
    guide.textContent = 'この番組は終了しました';
    document.body.append(guide);
  });

  const first = [[1, '前の回'], [2, '前の回'], [3, '前の回']];
  await drawComments(page, first);
  await expect.poll(() => texts(FIRST), POLL).toEqual(['1:前の回', '2:前の回', '3:前の回']);
  await finish();
  await expect.poll(() => ended(FIRST), POLL).toBe(true);

  // 同じ回を watch/lv… で開いても、記録は1つのまま
  const byLv = await openWatch(context, FIRST);
  await drawComments(byLv, [...first, [4, '前の回']]);
  await expect.poll(() => texts(FIRST), POLL).toEqual(['1:前の回', '2:前の回', '3:前の回', '4:前の回']);
  await byLv.close();

  program = NEXT;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await drawComments(page, [[1, '次の回'], [2, '次の回']]);
  await expect.poll(() => texts(NEXT), POLL).toEqual(['1:次の回', '2:次の回']);

  // 横の欄の件数は、次の回の分だけ。少ない数へ戻らない
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${new URL(sw.url()).host}/sidepanel.html`);
  const popup = () => panel.frames().find((f) => f.url().includes('popup.html'));
  await expect.poll(() => popup()?.url() ?? '', POLL).toContain(CH);
  const shown = () => popup().evaluate(() => Number(String(document.getElementById('count')?.textContent || '').replace(/[^0-9]/g, '')));
  await expect.poll(shown, POLL).toBe(2);
  const seen = [];
  for (let n = 3; n <= 12; n += 1) {
    await drawComments(page, Array.from({ length: n }, (_, i) => [i + 1, '次の回']));
    await page.waitForTimeout(700);
    seen.push(await shown());
  }
  await expect.poll(shown, POLL).toBe(12);
  expect(seen).toEqual([...seen].sort((a, b) => a - b));

  // 横の欄を閉じたままでも、受け身の画面(状態ページに埋める画面)のコメントが新しい物へ進む
  await panel.close();
  const passive = await context.newPage();
  await passive.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html?inline=1&dock=status`);
  const ticker = passive.locator('#commentTickerSegA');
  await drawComments(page, [...Array.from({ length: 12 }, (_, i) => [i + 1, '次の回']), [13, '閉じてから届いた']]);
  await expect(ticker).toContainText('閉じてから届いた', POLL);
  await drawComments(page, [...Array.from({ length: 12 }, (_, i) => [i + 1, '次の回']), [13, '閉じてから届いた'], [14, 'さらに届いた']]);
  await expect(ticker).toContainText('さらに届いた', POLL);

  expect(await ended(NEXT)).toBe(false);
  expect(await texts(FIRST)).toEqual(['1:前の回', '2:前の回', '3:前の回', '4:前の回']);
  // 次の回が本当に終わったときは、次の回にも印が付く
  await finish();
  await expect.poll(() => ended(NEXT), POLL).toBe(true);
});
