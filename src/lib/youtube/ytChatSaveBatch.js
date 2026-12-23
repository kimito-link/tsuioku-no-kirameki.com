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
