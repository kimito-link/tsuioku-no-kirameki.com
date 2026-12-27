/**
 * summaryChromeWriter.js — 配信のまとめ(記録の件数・再生数など)を chrome.storage に書く口。
 *
 * 会場の数字の帯は、この小さい書き込みを読んで「記録 ○件」を出す。1配信あたり1秒に1回へ間引くが、
 * 間引いた最後の1つは残りの時間が過ぎてから必ず書く。書かずに捨てると、コメントがまとまって届いたあと
 * 静かになった配信で、人が並んでいるのに「記録 0件」のまま止まる(2026-12-28 TikTok のライブで確認)。
 */
import { summaryChromeWriteDue, summaryFactsSignature, YT_SUMMARY_CHROME_MIN_GAP_MS } from './ytSplitPersist.js';

/**
 * @param {{ write: (id: string, slim: Record<string, unknown>) => Promise<unknown>, minGapMs?: number }} deps
 */
export function createSummaryChromeWriter({ write, minGapMs = YT_SUMMARY_CHROME_MIN_GAP_MS }) {
  /** @type {Map<string, { at: number, sig: string, waiting: Record<string, unknown> | null }>} */
  const streams = new Map();

  /** @param {string} id @param {Record<string, unknown>} slim */
  const writeNow = (id, slim) => {
    streams.set(id, { at: Date.now(), sig: summaryFactsSignature(slim), waiting: null });
    return write(id, slim);
  };

  return {
    /**
     * 再生数・コメント数・種別が変わった書き込みは間引かない(動画のページは次の知らせが来ない・v0.1.2263)。
     * @param {string} id
     * @param {Record<string, unknown>} slim
     */
    async publish(id, slim) {
      const last = streams.get(id);
      const now = Date.now();
      if (!last || summaryChromeWriteDue(last.at, now, minGapMs) || last.sig !== summaryFactsSignature(slim)) {
        await writeNow(id, slim);
        return;
      }
      const timerIsSet = last.waiting !== null;
      last.waiting = slim;
      if (timerIsSet) return;
      setTimeout(() => {
        // 待っているあいだに別の書き込みが済んでいれば、last は古い控えなので何もしない
        if (streams.get(id) !== last || !last.waiting) return;
        void writeNow(id, last.waiting).catch(() => {});
      }, minGapMs - (now - last.at));
    },
  };
}
