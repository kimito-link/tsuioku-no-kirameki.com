/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】保存の順番を待っているコメントの束を、同じ配信どうしで1つにまとめる決まり
 * 【この箱に入らないもの】IndexedDB / storage / chrome.* / DOM
 * 【書けるstorageキー】なし
 *
 * ytChatSaveBatch.js — コメントの束は配信ごとに 0.15秒おきに届き、保存は全部の配信で1列に並ぶ。
 *   束ごとに1回ずつ保存すると、開いた配信が増えたとき保存が届く速さに追いつかず、遅れが伸び続ける
 *   (8本同時で約50分の遅れを計測・2026-12-24)。待っている間に届いた束は、先に並んでいる束へ足して1回で保存する。
 */
import { isBackfilledComment } from '../commentBeforeOpen.js';


/** 1回の保存にまとめる件数の上限。保存の仕事は20秒で打ち切られるので、遅い PC でも収まる量にする。 */
export const YT_CHAT_SAVE_BATCH_MAX = 400;

/**
 * @typedef {{ items: any[], result: Promise<any> }} YtChatSaveBatch
 */

/**
 * @param {number} [max]
 */
export function createYtChatSaveBatches(max = YT_CHAT_SAVE_BATCH_MAX) {
  /** @type {Map<string, YtChatSaveBatch>} */
  const waiting = new Map();
  return {
    /**
     * 待っている束があれば足し、無ければ新しい束を作って保存を頼む。返る約束は、その束の保存の結果。
     * @param {string} key 配信とタブで分けた鍵
     * @param {any[]} items 届いたコメント(届いた順)
     * @param {(take: () => any[]) => Promise<any>} save 列に並べる。順番が来たら take() で束の中身を受け取る
     * @returns {Promise<any>}
     */
    add(key, items, save) {
      const joined = waiting.get(key);
      if (joined && joined.items.length + items.length <= max) {
        joined.items.push(...items);
        return joined.result;
      }
      /** @type {YtChatSaveBatch} */
      const batch = { items: [...items], result: Promise.resolve() };
      waiting.set(key, batch);
      batch.result = save(() => {
        if (waiting.get(key) === batch) waiting.delete(key);
        return batch.items;
      });
      return batch.result;
    },
    /** これより後に届くコメントは、いま待っている束に足さない(消された印を付ける仕事を追い越さない)。 */
    seal() {
      waiting.clear();
    }
  };
}

/** 過去の分が待つ上限。今のコメントが途切れない配信でも、これだけ待ったら1束だけ入れる。 */
export const PAST_SAVE_MAX_WAIT_MS = 10_000;

/**
 * 今のコメントと過去の分(開いたときにさかのぼって読んだ行・skipVoice)の並ばせ方。
 * 過去の分は1束ずつ、今のコメントの待ちが無いときに保存の列へ入る。配信を何本も開くと届く行の95%が
 * 過去の分で、同じ列に並べると今のコメントの保存が何分も遅れていた(2026-12-24 PC 実測)。
 * @param {(job: () => Promise<any>) => Promise<any>} serialize 保存の列
 * @param {{ pollMs?: number, maxWaitMs?: number }} [opts]
 */
export function createChatSaveLanes(serialize, opts = {}) {
  const pollMs = opts.pollMs ?? 50;
  const maxWaitMs = opts.maxWaitMs ?? PAST_SAVE_MAX_WAIT_MS;
  let liveWaiting = 0;
  let pastSaves = 0;
  /** @type {Promise<unknown>} */
  let pastChain = Promise.resolve();
  const untilLiveClear = async () => {
    const since = Date.now();
    while (liveWaiting > 0 && Date.now() - since < maxWaitMs) await new Promise((r) => setTimeout(r, pollMs));
  };
  return {
    /** 今のコメント。 @param {() => Promise<any>} job */
    live(job) {
      liveWaiting += 1;
      return serialize(() => {
        liveWaiting -= 1;
        return job();
      });
    },
    /** 過去の分。 @param {() => Promise<any>} job */
    past(job) {
      pastSaves += 1;
      const result = pastChain.then(untilLiveClear).then(() => serialize(job));
      pastChain = result.catch(() => {}).then(() => { pastSaves -= 1; });
      return result;
    },
    /**
     * 削除の印付け。すぐ付け、まだ保存していない過去の分があれば、それが入った後にもう一度付ける
     * (先に印を付けても、後から入る行には付かないため)。
     * @param {() => Promise<any>} job
     */
    remove(job) {
      const now = serialize(job);
      // 列には並ぶが過去の分としては数えない(数えると、削除が続く間ずっと付け直しが積み上がる)
      if (pastSaves > 0) pastChain = pastChain.then(() => serialize(job)).catch(() => {});
      return now;
    }
  };
}

/**
 * 1回に届いた行を、今のコメントと過去の分に分ける(順番はそのまま)。
 * @param {any[]} items
 * @returns {{ live: any[], past: any[] }}
 */
export function splitPastChatItems(items) {
  /** @type {{ live: any[], past: any[] }} */
  const out = { live: [], past: [] };
  for (const item of Array.isArray(items) ? items : []) (isBackfilledComment(item) ? out.past : out.live).push(item);
  return out;
}

/**
 * 分けて保存した結果を、送り主への1つの返事にする。
 * @param {any[]} parts
 */
export function mergeChatSaveResults(parts) {
  return parts.reduce((a, b) => ({
    ...a,
    ...b,
    addedCount: (Number(a.addedCount) || 0) + (Number(b.addedCount) || 0),
    totalCount: Math.max(Number(a.totalCount) || 0, Number(b.totalCount) || 0)
  }));
}
