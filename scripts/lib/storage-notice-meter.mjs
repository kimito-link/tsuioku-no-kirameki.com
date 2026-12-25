// 重さの計器(measure-*-load.mjs)で共用: storage の変化の知らせが、画面1つに何文字届いたかを鍵の種類ごとに数える。
//   storage に書くと、書いた鍵の前と後の全文が、開いている全部の画面とタブへ配られる。
//   大きい控えを1か所変えるたびに丸ごと書くと、コメントの数ではなく控えの大きさに比例して重くなる。

/** @param {import('playwright').Page} page 拡張の画面 */
export async function startNoticeMeter(page) {
  await page.evaluate(() => {
    /** @type {Record<string, { times: number, chars: number }>} */
    const byKey = {};
    /** @type {any} */ (globalThis).__noticeMeter = byKey;
    chrome.storage.onChanged.addListener((changes) => {
      for (const [key, change] of Object.entries(changes)) {
        const family = key.replace(/_(?:lv|ch)\d+.*$/, '_<配信>').replace(/_(?:kk|tw|yt)[.:].*$/, '_<配信>');
        const row = (byKey[family] ||= { times: 0, chars: 0 });
        row.times += 1;
        row.chars += JSON.stringify(change).length;
      }
    });
  });
}

/** @param {import('playwright').Page} page */
export async function readNoticeMeter(page) {
  const byKey = await page.evaluate(() => /** @type {any} */ (globalThis).__noticeMeter || {});
  const rows = Object.entries(byKey).sort((a, b) => b[1].chars - a[1].chars);
  return { totalChars: rows.reduce((n, [, r]) => n + r.chars, 0), top: Object.fromEntries(rows.slice(0, 12)) };
}
