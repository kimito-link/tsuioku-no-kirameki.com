// readRecordRows.js — 記録の箱(IndexedDB yt_kirameki_db)から、1つの配信キーの行を読む(e2e の共通の読み手)。
//
// 2026-12-11: CI でまれに「記録 0 件のまま 30 秒」で落ちていた(Kick・ミクチャ・ふわっち・SHOWROOM・Twitch・ツイキャス)。
//   落ちたときの計器では、箱にはその配信キーの行がちゃんと入っていた(recordingDiag.js の rowsByKey)。
//   原因は試験の読み手の側: 拡張より先に版を指定せずに開くと、空の「版1」の箱を作ってしまい、そのつながりを
//   閉じないので、拡張の「版3」への作り替えが待たされる。以後の読みもその後ろで止まり、最初の [] のまま時間切れになる。
//   ここでは、箱がまだ無ければ開かない・開いたら必ず閉じる・作り替えを頼まれたら譲る。
//   判定(どの行が入るべきか)は各試験のまま変えない。

/**
 * @param {import('@playwright/test').Worker} sw
 * @param {string} key 配信キー(行の videoId)
 * @returns {Promise<any[]>} その配信キーの行(そのままの形)
 */
export function readRecordRows(sw, key) {
  return sw.evaluate(
    (/** @type {string} */ k) =>
      new Promise((resolve) => {
        const open = () => {
          const req = indexedDB.open('yt_kirameki_db');
          req.onerror = () => resolve([]);
          req.onsuccess = () => {
            const db = req.result;
            db.onversionchange = () => db.close();
            const done = (/** @type {any[]} */ rows) => {
              try {
                db.close();
              } catch {
                /* no-op */
              }
              resolve(rows);
            };
            if (!db.objectStoreNames.contains('comments')) return done([]);
            try {
              const all = db.transaction('comments').objectStore('comments').index('by_videoId').getAll(IDBKeyRange.only(k));
              all.onsuccess = () => done(all.result || []);
              all.onerror = () => done([]);
            } catch {
              done([]);
            }
          };
        };
        indexedDB.databases().then(
          (list) => (list.some((d) => d.name === 'yt_kirameki_db') ? open() : resolve([])),
          () => resolve([]),
        );
      }),
    key,
  );
}

/**
 * 行を比べやすい1行の文字にする(各試験の WANT_ROWS と同じ形)。
 * @param {any} r
 */
export const recordRowLine = (r) => `${r.kind}:${r.channelId}:${r.name}:${r.text}:${r.amount}:${r.currency}:${r.iconUrl ? 'face' : '-'}`;
