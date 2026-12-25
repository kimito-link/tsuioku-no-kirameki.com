import { commentPostMayHaveLanded } from './commentPostRetriable.js';

/**
 * 会場・スマホなど、横の欄の外から公式のコメント欄へ送るときの「自分の投稿の控え」。
 * 届いた自分のコメントより先に控えが保存されている必要がある(#1354)ので、送信ボタンを押す直前に始める。
 */

/** 送る前に控えの保存を待つ上限(ms)。裏方が返事をしなくても送信は止めない。 */
export const SELF_POST_NOTE_WAIT_MS = 800;

/**
 * @typedef {import('./selfPostedRecentsOwner.js').SelfPostedOp} SelfPostedOp
 * @param {(ops: SelfPostedOp[], timeoutMs?: number, retryDelaysMs?: readonly number[]) => Promise<boolean>} send 裏方へ操作を送る
 * @param {{ liveId: string, at: number, textNorm: string, textRaw?: string }} item
 * @returns {Promise<{ settle: (result: { ok: boolean, error?: string, pressed?: boolean }) => Promise<void> }>}
 */
export async function openSelfPostedNote(send, item) {
  const append = /** @type {const} */ ({ kind: 'append', ...item });
  const saved = await send([append], SELF_POST_NOTE_WAIT_MS, []);
  return {
    /** 送信の結果を控えへ映す。届いたか分からないときは消さずに印を付け、確かに送れていないときだけ消す。 */
    async settle(result) {
      /** @type {SelfPostedOp[]} */
      const ops = saved ? [] : [append];
      if (!result.ok) ops.push({ kind: commentPostMayHaveLanded(result) ? 'unconfirm' : 'remove', items: [item] });
      if (ops.length) await send(ops);
    }
  };
}
