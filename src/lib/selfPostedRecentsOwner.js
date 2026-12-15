import { KEY_SELF_POSTED_RECENTS } from './storageKeys.js';
import { SELF_POST_RECENT_TTL_MS } from './selfPostedMatcher.js';

/**
 * 自分の投稿の控え(nls_self_posted_recents)の「書き手は裏方(service worker)ただ1人」にする入口。
 *
 * 真因: 控えは3つの場所が別々に「読む→直す→書く」していた。
 *   ① popup(と配信タブの横の欄)が送信ボタンで足す・失敗で戻す・照合で使った分を消す
 *   ② 配信タブの content がページの入力欄からの送信を足す
 *   ③ content のコメント記録(persistCommentRowsImpl)が届いた自分のコメントと突き合わせて使った分を消す
 *   ②③ は #1294 で content の記録チェーンに並べたが、①は別の JS の世界(popup)なので並べられない。
 *   記録が控えを読んでから「残り」を書くまでの間に popup が足すと、その1件が上書きで消え、
 *   届いた自分のコメントに「自分のコメント」の印が付かなかった(連投したときに起きやすい)。
 *   逆に popup は手元の古い控えを丸ごと書くので、content が足した分を消したり、使った分を生き返らせたりもした。
 *   別のタブ同士・別のフレーム同士でも同じことが起きうる。
 * 直し方: 控えを直す操作(足す/消す)を「操作」として裏方へ送り、裏方が1本の列で読み直してから当てる。
 *   storage には裏方しか書かないので、どの組み合わせで同時に来ても足した分・消した分が落ちない。
 *   保存の形({ items: [...] })は今までと同じ(古いデータもそのまま読める)。
 */

/** 裏方へ送る操作のメッセージ type。 */
export const SELF_POSTED_RECENTS_OPS_MSG = 'NLS_SELF_POSTED_RECENTS_OPS';
/** 自分の投稿の控えに残す最大件数。 */
export const MAX_SELF_POSTED_ITEMS = 48;
/** ページの入力欄からの同じ文の二重送信とみなす間隔(ms)。 */
export const SELF_POST_NATIVE_DEDUPE_MS = 5000;

/**
 * @typedef {{ liveId: string, at: number, textNorm: string, textRaw?: string, unconfirmed?: true }} SelfPostedItem
 * @typedef {{ kind: 'append', liveId: string, at: number, textNorm: string, textRaw?: string, dedupeMs?: number }} SelfPostedAppendOp
 * @typedef {{ kind: 'remove', items: { liveId?: string, at?: number, textNorm?: string }[] }} SelfPostedRemoveOp
 * @typedef {{ kind: 'unconfirm', items: { liveId?: string, at?: number, textNorm?: string }[] }} SelfPostedUnconfirmOp
 *   送信が時間切れ(応答不明)だった控えに「届いたか分からない」印を付ける。照合の窓が短くなる(#1366 の 1・selfPostedMatcher.js)
 * @typedef {SelfPostedAppendOp|SelfPostedRemoveOp|SelfPostedUnconfirmOp} SelfPostedOp
 */

/**
 * 1件を見分ける鍵(放送ID・押した時刻・本文)。
 * @param {{ liveId?: unknown, at?: unknown, textNorm?: unknown }|null|undefined} it
 */
export function selfPostedItemKey(it) {
  return `${String(it?.liveId || '').trim().toLowerCase()}\n${Number(it?.at) || 0}\n${String(it?.textNorm || '')}`;
}

/**
 * 読み直した控えへ操作を順に当てる(純関数)。
 * @param {Record<string, unknown>} bag KEY_SELF_POSTED_RECENTS を読んだもの
 * @param {SelfPostedOp[]} ops
 * @param {number} now
 * @returns {Record<string, unknown>|null} 書く中身(何も変わらなければ null)
 */
export function applySelfPostedRecentsOps(bag, ops, now) {
  const raw = /** @type {{ items?: unknown }|undefined} */ (bag?.[KEY_SELF_POSTED_RECENTS]);
  const stored = raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items : [];
  /** @type {SelfPostedItem[]} */
  let items = stored.filter(
    (x) =>
      x &&
      typeof x.liveId === 'string' &&
      typeof x.textNorm === 'string' &&
      typeof x.at === 'number' &&
      now - x.at < SELF_POST_RECENT_TTL_MS
  );
  let changed = false;
  for (const op of Array.isArray(ops) ? ops : []) {
    if (op?.kind === 'append') {
      const liveId = String(op.liveId || '').trim().toLowerCase();
      const textNorm = String(op.textNorm || '');
      const at = Number(op.at) || 0;
      if (!liveId || !textNorm || !at) continue;
      const dedupeMs = Math.max(0, Number(op.dedupeMs) || 0);
      const dup = items.some(
        (it) =>
          it.liveId.trim().toLowerCase() === liveId &&
          it.textNorm === textNorm &&
          (it.at === at || Math.abs(it.at - at) < dedupeMs)
      );
      if (dup) continue;
      /** @type {SelfPostedItem} */
      const item = { liveId, at, textNorm };
      // pending 表示で改行・前後空白を保つため生本文も optional で持つ(filterValidSelfPostedRecents が素通し)。
      if (typeof op.textRaw === 'string' && op.textRaw) item.textRaw = op.textRaw;
      items.push(item);
      while (items.length > MAX_SELF_POSTED_ITEMS) items.shift();
      changed = true;
    } else if (op?.kind === 'remove') {
      const keys = new Set((Array.isArray(op.items) ? op.items : []).map(selfPostedItemKey));
      const next = items.filter((it) => !keys.has(selfPostedItemKey(it)));
      if (next.length !== items.length) changed = true;
      items = next;
    } else if (op?.kind === 'unconfirm') {
      const next = withSelfPostedUnconfirmed(items, op.items);
      if (next !== items) changed = true;
      items = next;
    }
  }
  if (!changed) return null;
  return { [KEY_SELF_POSTED_RECENTS]: { items } };
}

/**
 * 指定の控えに「届いたか分からない」印を付けた配列を返す(純関数・何も変わらなければ同じ配列)。
 * 裏方の unconfirm 操作と、popup の手元の控え(楽観表示)の両方がこれを使う。
 * @template {SelfPostedItem} T
 * @param {T[]} items
 * @param {{ liveId?: string, at?: number, textNorm?: string }[]|undefined} targets
 * @returns {T[]}
 */
export function withSelfPostedUnconfirmed(items, targets) {
  const keys = new Set((Array.isArray(targets) ? targets : []).map(selfPostedItemKey));
  let changed = false;
  const next = items.map((it) => {
    if (it.unconfirmed === true || !keys.has(selfPostedItemKey(it))) return it;
    changed = true;
    return { ...it, unconfirmed: /** @type {const} */ (true) };
  });
  return changed ? next : items;
}

/**
 * 裏方側: 届いた操作を1本の列で「読み直す→当てる→書く」。
 * @param {{
 *   get: (keys: string[]) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<void>,
 *   now?: () => number
 * }} deps
 */
export function createSelfPostedRecentsOwner(deps) {
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  const now = deps.now || (() => Date.now());
  return {
    /**
     * @param {SelfPostedOp[]} ops
     * @returns {Promise<boolean>} 書いたら true
     */
    apply(ops) {
      const run = tail.then(async () => {
        const bag = (await deps.get([KEY_SELF_POSTED_RECENTS])) || {};
        const save = applySelfPostedRecentsOps(bag, ops, now());
        if (!save) return false;
        await deps.set(save);
        return true;
      });
      tail = run.catch(() => {});
      return run;
    }
  };
}

/** 裏方が起き直している途中などで受け取れなかったとき、送り直すまでの間(ms)。 */
export const SELF_POSTED_OPS_RETRY_DELAYS_MS = Object.freeze([250, 1000]);

/**
 * popup / content 側: 操作を裏方へ送る。失敗・時間切れでも投げない。
 * 受け取り手がいない(裏方の起き直し・更新直後)ですぐ失敗したときは、間をあけて送り直す。
 * 足す・消すは同じ操作を2回当てても結果が同じなので、送り直しても二重にならない。
 * 時間切れは送り直さない(記録の流れを長く止めない)。
 * @param {(msg: { type: string, ops: SelfPostedOp[] }) => Promise<unknown>|unknown} sendMessage
 * @param {SelfPostedOp[]} ops
 * @param {number} [timeoutMs]
 * @param {readonly number[]} [retryDelaysMs]
 * @returns {Promise<boolean>} 裏方が受け取って当てたら true
 */
export async function sendSelfPostedRecentsOps(sendMessage, ops, timeoutMs = 3000, retryDelaysMs = SELF_POSTED_OPS_RETRY_DELAYS_MS) {
  if (!Array.isArray(ops) || !ops.length) return false;
  for (let attempt = 0; ; attempt += 1) {
    const res = await sendSelfPostedRecentsOpsOnce(sendMessage, ops, timeoutMs);
    if (res === 'ok') return true;
    if (res === 'timeout' || attempt >= retryDelaysMs.length) return false;
    await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
  }
}

/**
 * @param {(msg: { type: string, ops: SelfPostedOp[] }) => Promise<unknown>|unknown} sendMessage
 * @param {SelfPostedOp[]} ops
 * @param {number} timeoutMs
 * @returns {Promise<'ok'|'failed'|'timeout'>}
 */
async function sendSelfPostedRecentsOpsOnce(sendMessage, ops, timeoutMs) {
  const TIMED_OUT = Symbol('timeout');
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer;
  try {
    const res = await Promise.race([
      Promise.resolve(sendMessage({ type: SELF_POSTED_RECENTS_OPS_MSG, ops })),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
      })
    ]);
    if (res === TIMED_OUT) return 'timeout';
    return res && typeof res === 'object' && /** @type {{ ok?: unknown }} */ (res).ok ? 'ok' : 'failed';
  } catch {
    return 'failed';
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * popup 側: 裏方へ送ったがまだ storage に載っていない自分の追記を、読み直した控えに重ねる
 * (送った直後の再描画で楽観表示が一瞬消えないように)。
 * @param {SelfPostedItem[]} stored
 * @param {Iterable<SelfPostedItem>} inFlight
 * @returns {SelfPostedItem[]}
 */
export function withInFlightSelfPosted(stored, inFlight) {
  const list = Array.isArray(stored) ? stored : [];
  const have = new Set(list.map(selfPostedItemKey));
  const extra = [...inFlight].filter((it) => !have.has(selfPostedItemKey(it)));
  return extra.length ? [...list, ...extra] : list;
}
