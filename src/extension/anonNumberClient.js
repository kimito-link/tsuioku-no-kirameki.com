// anonNumberClient.js — 各画面(横の欄・会場・コメビュ・watch ページ等)で、匿名番号の台帳を読んで
//   src/lib/anonNumberRegistry.js へ渡す係。台帳の書き手は SW(anon-number-sw.js)だけ。
//   watch ページ(content)はここの noteAnonIdsForNumbering で「初めて見た匿名 ID」を SW へ送る。
//
// ■ 記録(コメント保存)には影響させない: 送信・読み込みの失敗は全部握りつぶす。台帳と目次のキーだけを読む。
import {
  ANON_NUMBER_MESSAGE_TYPE,
  KEY_ANON_NUMBER_INDEX,
  anonLedgerFromBag,
  anonNumberNewStorageKey,
  anonNumberStorageKey,
  isLedgerAnonId,
  liveIdFromAnonNumberKey,
  normalizeAnonNumberIndex,
  normalizeAnonNumberLiveId
} from '../lib/anonNumberLedger.js';
import {
  dropAnonNumberLedger,
  extendAnonNumberLedger,
  heldAnonNumberLiveIds,
  setAnonNumberLedger
} from '../lib/anonNumberRegistry.js';

/** @returns {any} */
function defaultChrome() {
  // @ts-ignore
  return typeof chrome !== 'undefined' ? chrome : null;
}

let started = false;

let listening = false;

/**
 * 台帳の変化を受け取る(1文書1回)。書き手は SW だけなので、ここは読むだけ。
 * @param {any} [chromeApi]
 */
export function listenAnonNumberChanges(chromeApi = defaultChrome()) {
  if (listening) return;
  const ev = chromeApi?.storage?.onChanged;
  if (!ev || typeof ev.addListener !== 'function') return;
  listening = true;
  try {
    ev.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
      if (area !== 'local' || !changes) return;
      for (const lid of new Set(Object.keys(changes).map(liveIdFromAnonNumberKey).filter(Boolean))) {
        const base = changes[anonNumberStorageKey(lid)];
        const recent = changes[anonNumberNewStorageKey(lid)];
        if ([base, recent].some((c) => c && c.newValue === undefined)) dropAnonNumberLedger(lid);
        else if (base) setAnonNumberLedger(lid, base.newValue);
        else if (!extendAnonNumberLedger(lid, recent.newValue)) void readLedger(chromeApi, lid);
      }
    });
  } catch {
    /* 受け取りが付けられなくても予備のハッシュ番号で動く */
  }
}

/** 途中から開いて間が抜けた放送を、台帳から読み直す。 @param {any} chromeApi @param {string} lid */
async function readLedger(chromeApi, lid) {
  try {
    const bag = await chromeApi.storage.local.get([anonNumberStorageKey(lid), anonNumberNewStorageKey(lid)]);
    setAnonNumberLedger(lid, anonLedgerFromBag(bag, lid));
  } catch {
    /* 読めなくても予備のハッシュ番号で動く */
  }
}

/**
 * 目次にある最近の放送の台帳を読み込む(1文書1回)。変化も受け取る画面は listenAnonNumberChanges を先に呼ぶ。
 * @param {any} [chromeApi]
 * @returns {Promise<void>}
 */
export async function startAnonNumberClient(chromeApi = defaultChrome()) {
  if (started) return;
  const st = chromeApi?.storage?.local;
  if (!st || typeof st.get !== 'function') return;
  started = true;
  try {
    const got = (await st.get(KEY_ANON_NUMBER_INDEX)) || {};
    const lids = normalizeAnonNumberIndex(got[KEY_ANON_NUMBER_INDEX]);
    if (!lids.length) return;
    const keys = lids.flatMap((x) => [anonNumberStorageKey(x), anonNumberNewStorageKey(x)]);
    const bag = (await st.get(keys)) || {};
    // 古い放送から入れる=同じ ID が2放送にあれば新しい放送の番号が勝つ
    for (const lid of [...lids].reverse()) {
      const ledger = anonLedgerFromBag(bag, lid);
      if (ledger.ids.length) setAnonNumberLedger(lid, ledger);
    }
    for (const held of heldAnonNumberLiveIds()) {
      if (!lids.includes(held)) dropAnonNumberLedger(held);
    }
  } catch {
    /* 読めなくても予備のハッシュ番号で動く */
  }
}

/** @type {Map<string, Set<string>>} lv → 送った ID */
const sentByLive = new Map();
/** @type {Map<string, string[]>} lv → まだ送っていない ID(来た順) */
const pendingByLive = new Map();
let flushTimer = /** @type {ReturnType<typeof setTimeout>|null} */ (null);
const FLUSH_MS = 250;
const SENT_CAP = 30000;

/**
 * 記録したコメント行から、初めて見た匿名 ID を SW へ送る(来た順=登場順)。
 * @param {unknown} liveId
 * @param {readonly any[]|null|undefined} rows userId を持つ行
 * @param {any} [chromeApi]
 */
export function noteAnonIdsForNumbering(liveId, rows, chromeApi = defaultChrome()) {
  const lid = normalizeAnonNumberLiveId(liveId);
  if (!lid || !Array.isArray(rows) || !rows.length) return;
  let sent = sentByLive.get(lid);
  if (!sent) {
    sent = new Set();
    sentByLive.set(lid, sent);
  }
  let pending = pendingByLive.get(lid);
  for (const r of rows) {
    const uid = String(r?.userId == null ? '' : r.userId).trim();
    if (!uid || !isLedgerAnonId(uid) || sent.has(uid)) continue;
    if (sent.size >= SENT_CAP) break;
    sent.add(uid);
    if (!pending) {
      pending = [];
      pendingByLive.set(lid, pending);
    }
    pending.push(uid);
  }
  if (!pendingByLive.size || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushAnonIds(chromeApi);
  }, FLUSH_MS);
}

/** @param {any} chromeApi */
function flushAnonIds(chromeApi) {
  const batches = [...pendingByLive.entries()];
  pendingByLive.clear();
  for (const [lid, ids] of batches) {
    const forget = () => {
      // 届かなかった ID は次に見たとき送り直す
      const sent = sentByLive.get(lid);
      if (sent) for (const id of ids) sent.delete(id);
    };
    try {
      const p = chromeApi?.runtime?.sendMessage?.({ type: ANON_NUMBER_MESSAGE_TYPE, liveId: lid, ids });
      if (p && typeof p.then === 'function') {
        p.then((/** @type {any} */ r) => { if (!r || r.ok !== true) forget(); }, forget);
      } else if (!p) {
        forget();
      }
    } catch {
      forget();
    }
  }
}

/** テスト用: 状態を空に戻す。 */
export function resetAnonNumberClientForTest() {
  started = false;
  listening = false;
  sentByLive.clear();
  pendingByLive.clear();
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
}
