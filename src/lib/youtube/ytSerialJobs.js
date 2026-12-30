/**
 * 【層】L0 判定層(I/O禁止・時計だけ使う)
 * 【この箱に入るもの】仕事を1つずつ走らせる列と、時間切れになった仕事がそのあとどうなったかの見届け
 * 【この箱に入らないもの】IndexedDB / storage / chrome.* / DOM(仕事の中身は呼び出し側が渡す)
 * 【書けるstorageキー】なし
 *
 * 時間切れは「列の後ろを先に進める」合図で、中の仕事は止まらない。遅いだけの保存はそのあと書き終わるので、
 * 時間切れの時点で「保存に失敗しました」と出すと、書けている記録まで失敗に見える(2026-12-30)。
 */

/** 列の後ろを進めるまでの時間(ms) */
export const YT_SERIAL_JOB_TIMEOUT_MS = 20_000;
/** 時間切れのあと、書き終わるのを待つ時間(ms)。過ぎたら失敗として知らせる */
export const YT_LATE_JOB_GRACE_MS = 40_000;

/** 仕事を1つずつ順に走らせる列を作る。 @returns {(fn: () => any) => Promise<any>} */
export function createSerialJobs() {
  let chain = Promise.resolve();
  return (fn) => {
    // 1つの仕事が返ってこなくても(保存の待ちが固まる等)、後ろの仕事を止めない
    const guarded = () => {
      const work = Promise.resolve().then(fn);
      /** @type {any} */
      let timer = null;
      const late = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('job_timeout'), { work })), YT_SERIAL_JOB_TIMEOUT_MS);
      });
      return Promise.race([work, late]).finally(() => clearTimeout(timer));
    };
    const next = /** @type {Promise<any>} */ (chain.then(guarded, guarded));
    chain = next.then(
      () => /** @type {any} */ (undefined),
      () => /** @type {any} */ (undefined),
    );
    return next;
  };
}

/**
 * 時間切れになった保存を見届ける。あとから書き終われば何も知らせず、失敗したか、待っても終わらないときだけ知らせる。
 * @param {unknown} err createSerialJobs の列が返した失敗
 * @param {(err: unknown) => void} onFailed
 * @returns {Promise<void>} 見届け終わったら済む
 */
export async function reportLateJobFailure(err, onFailed) {
  const work = /** @type {any} */ (err)?.work;
  if (/** @type {any} */ (err)?.message !== 'job_timeout') return;
  /** @type {any} */
  let timer = null;
  const stuck = new Promise((_, reject) => {
    timer = setTimeout(() => reject(err), YT_LATE_JOB_GRACE_MS);
  });
  try {
    await Promise.race([work || stuck, stuck]);
  } catch (e) {
    onFailed(e);
  } finally {
    clearTimeout(timer);
  }
}
