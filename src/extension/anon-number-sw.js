// anon-number-sw.js — Service Worker 側: 匿名の「匿名N」番号の台帳(放送ごと・登場順)の唯一の書き手。
//   backfill-sw-entry.js(SW の IIFE バンドル)から import されて、SW 起動時に onMessage を登録する。
//
// ■ なぜ SW が書くのか
//   同じ放送を2つのタブで見ていても、番号を振る所が1か所なら同じ番号を2人に配らない。
//   watch ページ(content)は初めて見た匿名 ID を送るだけ。各画面は台帳を読むだけ(anonNumberClient.js)。
// ■ SW は 30 秒で眠って記憶を失う
//   台帳はメモリに持たず、届くたびに storage から「読んで・足して・書く」。同時に来た分は直列化する。
// ■ 記録(コメント保存)の経路には触らない(記録系の storage キーを読まない・書かない)。台帳と目次だけを読み書きする。
import {
  ANON_NUMBER_MESSAGE_TYPE,
  ANON_NUMBER_NEW_MAX,
  KEY_ANON_NUMBER_INDEX,
  anonLedgerFromBag,
  anonNumberNewStorageKey,
  anonNumberStorageKey,
  appendAnonIds,
  normalizeAnonNumberLedger,
  normalizeAnonNumberLiveId,
  touchAnonNumberIndex
} from '../lib/anonNumberLedger.js';

/**
 * 届いた ID を台帳へ足す関数を作る(直列化・失敗は握る)。
 * @param {{ storage: { get: (k: string[]) => Promise<any>, set: (o: Record<string, unknown>) => Promise<void>, remove: (k: string[]) => Promise<void> } }} deps
 * @returns {(liveId: unknown, ids: unknown) => Promise<{ ok: boolean, size: number }>}
 */
export function createAnonNumberWriter(deps) {
  /** @type {Promise<any>} */
  let chain = Promise.resolve();
  return (liveId, ids) => {
    const lid = normalizeAnonNumberLiveId(liveId);
    const run = chain.then(async () => {
      if (!lid) return { ok: false, size: 0 };
      const key = anonNumberStorageKey(lid);
      const newKey = anonNumberNewStorageKey(lid);
      const got = (await deps.storage.get([key, newKey, KEY_ANON_NUMBER_INDEX])) || {};
      const { ledger, added } = appendAnonIds(anonLedgerFromBag(got, lid), Array.isArray(ids) ? ids : []);
      const { index, dropped, changed } = touchAnonNumberIndex(got[KEY_ANON_NUMBER_INDEX], lid);
      /** @type {Record<string, unknown>} */
      const patch = {};
      if (added.length) {
        const at = normalizeAnonNumberLedger(got[key]).ids.length;
        if (ledger.ids.length - at < ANON_NUMBER_NEW_MAX) {
          patch[newKey] = { v: 1, at, ids: ledger.ids.slice(at) };
        } else {
          patch[key] = ledger;
          patch[newKey] = { v: 1, at: ledger.ids.length, ids: [] };
        }
      }
      if (changed) patch[KEY_ANON_NUMBER_INDEX] = index;
      if (Object.keys(patch).length) await deps.storage.set(patch);
      if (dropped.length) {
        await deps.storage.remove(dropped.flatMap((x) => [anonNumberStorageKey(x), anonNumberNewStorageKey(x)]));
      }
      return { ok: true, size: ledger.ids.length };
    });
    chain = run.catch(() => /** @type {any} */ (undefined));
    return run.catch(() => ({ ok: false, size: 0 }));
  };
}

/**
 * onMessage を登録する(自拡張からの NLS_ANON_NUMBER_ASSIGN だけ受ける)。
 * @param {any} chromeApi
 */
export function registerAnonNumberSw(chromeApi) {
  const write = createAnonNumberWriter({ storage: chromeApi.storage.local });
  chromeApi.runtime.onMessage.addListener(
    (/** @type {any} */ msg, /** @type {any} */ sender, /** @type {(r: unknown) => void} */ sendResponse) => {
      if (!msg || msg.type !== ANON_NUMBER_MESSAGE_TYPE) return false;
      if (!sender || sender.id !== chromeApi.runtime.id) return false;
      void write(msg.liveId, msg.ids).then((r) => {
        try {
          sendResponse(r);
        } catch {
          /* 送り手が閉じていても台帳は書けている */
        }
      });
      return true; // 非同期で応答する
    }
  );
}

try {
  // @ts-ignore — SW グローバル。テスト/非拡張環境では chrome が無いので何もしない。
  const c = typeof chrome !== 'undefined' ? chrome : null;
  if (c && c.runtime && c.runtime.onMessage && c.storage && c.storage.local) registerAnonNumberSw(c);
} catch {
  /* no-op: 登録失敗でも SW の他機能を止めない */
}
