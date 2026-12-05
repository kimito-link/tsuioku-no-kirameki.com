/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】重い画像の src を時間予算で少しずつ入れる列(時計・待ちは注入)
 * 【この箱に入らないもの】fetch / storage / DOM の組み立て / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】会場の顔の画像を「いつ何枚入れるか」の判断根拠はこのファイルのみ
 *
 * slicedImageSrc.js — 重い画像(SVG の顔)の src を、少しずつ入れる列(全サービス共通)。
 *
 * ■ なぜ(2026-12-05・遅い PC で会場が開いた瞬間に固まる件)
 *   会場は開いた瞬間に席を最大 500 人ぶん作る。顔の無い人(匿名・アイコン未設定・読めなかった人)は
 *   SVG の顔(anonymousIdenticonDataUrl)を img.src に入れるが、ブラウザは SVG の画像1枚ごとに
 *   小さな文書を1つ組み立てる(IsolatedSVGDocumentHost)。これがメインスレッドで1枚 約1.5ms(CPU 4倍遅くで約6ms)。
 *   500枚を一度に入れると、CPU 4倍遅くで約3.3秒 画面が止まっていた(scripts/measure-venue-load.mjs の記録)。
 *
 * ■ どうする
 *   画面の上の席(先に作られる席)から、1回の仕事が budgetMs(既定 8ms)に収まる枚数ずつ入れ、
 *   間に画面へ手を返す(setTimeout)。1枚にかかった時間を実測して枚数を自動で決める=遅い PC ほど少しずつ。
 *   同じ仕事の中の最初の immediatePerTask 枚(既定 24)はその場で入れる(開いた瞬間の上の段は空にしない)。
 *   ★入れる直前に img に src が既にあれば入れない(本物のアイコンの確かめ等が先に入れた src を上書きしない)。
 *
 * 純粋な部品(時計・次の番・待ちは注入できる)。DOM は img.hasAttribute / img.src だけを使う。
 *
 * @param {{
 *   budgetMs?: number,
 *   immediatePerTask?: number,
 *   startBatch?: number,
 *   maxBatch?: number,
 *   now?: () => number,
 *   later?: (cb: () => void) => void,
 *   settle?: () => Promise<unknown>,
 * }} [opts]
 */
export function createSlicedImageSrcQueue(opts = {}) {
  const budgetMs = Math.max(1, Number(opts.budgetMs) || 8);
  const immediatePerTask = Math.max(0, Math.floor(Number(opts.immediatePerTask ?? 24)));
  const maxBatch = Math.max(1, Math.floor(Number(opts.maxBatch) || 64));
  const now =
    opts.now ||
    (() => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()));
  const later = opts.later || ((/** @type {() => void} */ cb) => { setTimeout(cb, 0); });
  // 画像の読み込み(SVG の組み立て)は src を入れた直後のマイクロタスクで走る。その後ろで時間を測る。
  const settle = opts.settle || (() => Promise.resolve());

  /** @type {Array<[HTMLImageElement, string] | null>} */
  let queue = [];
  let head = 0;
  let scheduled = false;
  let batch = Math.max(1, Math.min(maxBatch, Math.floor(Number(opts.startBatch) || 4)));
  let immediateLeft = immediatePerTask;
  let immediateResetQueued = false;
  const diag = { queued: 0, immediate: 0, sliced: 0, skipped: 0, slices: 0, lastBatch: batch, maxSliceMs: 0 };

  /** @param {HTMLImageElement} img @param {string} src */
  const apply = (img, src) => {
    try {
      if (img.hasAttribute('src')) return false;
      img.src = src;
      return true;
    } catch {
      return false;
    }
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    later(() => { void runSlice(); });
  };

  const runSlice = async () => {
    scheduled = false;
    const t0 = now();
    let n = 0;
    while (head < queue.length && n < batch) {
      const job = queue[head];
      queue[head] = null;
      head += 1;
      if (!job) continue;
      if (apply(job[0], job[1])) {
        n += 1;
        diag.sliced += 1;
      } else {
        diag.skipped += 1;
      }
    }
    try {
      await settle();
    } catch {
      /* 待ちの失敗で列を止めない */
    }
    const dt = now() - t0;
    diag.slices += 1;
    if (dt > diag.maxSliceMs) diag.maxSliceMs = Math.round(dt);
    if (n > 0) {
      const per = Math.max(0.05, dt / n);
      batch = Math.max(1, Math.min(maxBatch, Math.floor(budgetMs / per)));
      diag.lastBatch = batch;
    }
    if (head >= queue.length) {
      queue = [];
      head = 0;
    } else {
      schedule();
    }
  };

  return {
    /**
     * img に src を入れる(重ければ後で少しずつ)。
     * @param {HTMLImageElement} img
     * @param {string} src
     */
    set(img, src) {
      if (!img || !src) return;
      if (immediateLeft > 0 && head >= queue.length) {
        immediateLeft -= 1;
        if (!immediateResetQueued) {
          immediateResetQueued = true;
          later(() => {
            immediateResetQueued = false;
            immediateLeft = immediatePerTask;
          });
        }
        if (apply(img, src)) diag.immediate += 1;
        return;
      }
      queue.push([img, src]);
      diag.queued += 1;
      schedule();
    },
    /**
     * 待っている img をすぐ入れる(ホバー等で今すぐ要るとき)。
     * @param {HTMLImageElement} img
     */
    flush(img) {
      for (let i = head; i < queue.length; i += 1) {
        const job = queue[i];
        if (job && job[0] === img) {
          queue[i] = null;
          apply(job[0], job[1]);
          return true;
        }
      }
      return false;
    },
    /** まだ入れていない数 */
    pending() {
      let n = 0;
      for (let i = head; i < queue.length; i += 1) if (queue[i]) n += 1;
      return n;
    },
    diag,
  };
}
