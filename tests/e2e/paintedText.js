// paintedText.js — 拡張の画面(横の欄など)に「描かれた姿」の文字を読む(e2e の共通部品・2026-12-05)。
//
// なぜ要るか:
//   他サービスの横の欄は、ニコ生だけの行(「watch の広告pt」など)を html の印(nl-cap-foreign)と CSS で隠す。
//   印は requestAnimationFrame で付くので、画面に描かれる前には必ず付いている(人の目には一度も出ない)。
//   ところが innerText はフレームの合間でも読めるため、遅い CI では「欄の中身は入ったが、印はまだ」の途中を読み、
//   「ニコ生の言葉が出ていない」ことを確かめる試験がときどき落ちていた(CPU に負荷をかけると Kick で 10回中5回・
//   SHOWROOM でも再現)。しかも試験は配信のタブを前に出しているので、横の欄のタブは裏=requestAnimationFrame が
//   止まり、印が付くのが次に前に出るまで遅れることがあった。
//
// やること: 横の欄のタブを前に出し、2フレーム待って(=次に描かれる姿が確定してから)読む。読んだら元のタブを前に戻す。
//   「出ていないこと」を確かめる読み(not.toMatch など)に使う。「出ること」を待つ poll は従来の読みのままでよい。

/**
 * @param {import('@playwright/test').Page} ext 拡張の画面のタブ
 * @param {{ selector?: string, back?: import('@playwright/test').Page }} [opts]
 *   selector: 読む要素(無ければ body。見つからない・hidden なら '')。back: 読んだあと前に戻すタブ
 * @returns {Promise<string>}
 */
export async function paintedText(ext, opts = {}) {
  await ext.bringToFront();
  try {
    return await ext.evaluate(async (sel) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(undefined))));
      const el = /** @type {HTMLElement | null} */ (sel ? document.querySelector(sel) : document.body);
      return el && !el.hidden ? String(el.innerText || '') : '';
    }, opts.selector || '');
  } finally {
    if (opts.back) await opts.back.bringToFront();
  }
}
