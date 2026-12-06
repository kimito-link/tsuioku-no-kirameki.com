// recordingDiag.js — 配信サービスの記録の e2e で「記録が来ない」まま時間切れになったとき、原因の手がかりを失敗の文に足す計器(2026-12-05)。
//
// CI でまれに(約150回に11回)、Kick・ミクチャ・ふわっち・SHOWROOM・Twitch・ツイキャスの記録の試験が
//   「記録 0 件のまま 30 秒」で落ちる。手元では CPU に強い負荷をかけても数十回に1回しか出ず、CI は成果物を残さないので
//   落ちた瞬間の様子が分からなかった。ここで次のことを書き出す(どれも読むだけ・試験の判定は変えない):
//   - 記録の箱(yt_kirameki_db)に、配信キーごとに何件あるか(別のキーに入っていないか)
//   - 拡張の計器(yt_diag_* の短い写し)= 入口(content script)が動いたか・ソケットはつながったか
//   - service worker が何回起動したか(yt_diag_sw_boot)・いま見えている service worker とタブ
//   - さらに 20 秒待って記録が来たか(遅いだけ / 止まった の見分け)

/** @param {import('@playwright/test').Worker} sw */
async function snapshot(sw) {
  return sw.evaluate(async () => {
    /** @type {Record<string, number>} */
    const byKey = {};
    await new Promise((resolve) => {
      const req = indexedDB.open('yt_kirameki_db');
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('comments')) {
          db.close();
          return resolve(undefined);
        }
        const all = db.transaction('comments').objectStore('comments').getAll();
        all.onsuccess = () => {
          for (const r of all.result) byKey[String(r?.videoId)] = (byKey[String(r?.videoId)] || 0) + 1;
          db.close();
          resolve(undefined);
        };
        all.onerror = () => {
          db.close();
          resolve(undefined);
        };
      };
      req.onerror = () => resolve(undefined);
    });
    const bag = await chrome.storage.local.get(null);
    /** @type {Record<string, string>} */
    const diag = {};
    for (const [k, v] of Object.entries(bag)) {
      if (/^yt_diag_/.test(k)) diag[k] = JSON.stringify(v).slice(0, 600);
    }
    return { rowsByKey: byKey, diag, dbs: await indexedDB.databases() };
  });
}

/**
 * 記録を待つ poll を包む。落ちたら手がかりを足して投げ直す(通るときは何もしない)。
 * @param {{ sw: import('@playwright/test').Worker, context: import('@playwright/test').BrowserContext }} env
 * @param {() => Promise<unknown>} waitRows 記録を待つ expect.poll(...) を返す関数
 */
export async function withRecordingDiag(env, waitRows) {
  try {
    await waitRows();
  } catch (e) {
    let note = '';
    try {
      const first = await snapshot(env.sw);
      await new Promise((r) => setTimeout(r, 20_000));
      const later = await snapshot(env.sw);
      note = JSON.stringify({
        atFail: first,
        after20s: later.rowsByKey,
        serviceWorkers: env.context.serviceWorkers().map((w) => w.url()),
        pages: env.context.pages().map((p) => p.url()),
      });
    } catch (err) {
      note = `計器も読めなかった: ${String(/** @type {any} */ (err)?.message || err)}`;
    }
    if (e && typeof e === 'object' && 'message' in e) {
      /** @type {any} */ (e).message = `${/** @type {any} */ (e).message}\n[記録が来ない計器] ${note}`;
    }
    console.log(`[記録が来ない計器] ${note}`);
    throw e;
  }
}
