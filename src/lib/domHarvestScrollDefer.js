/**
 * 「ユーザーが今まさにスクロール中か」を判定して、コメントの DOM ハーベスト
 * （MutationObserver 由来の重い走査）を一時的に見送ってよいかを返す純関数。
 *
 * なぜ必要か:
 *   流速の速い・長尺の配信では niconico のコメント仮想リストがスクロール中に
 *   大量の childList / characterData ミューテーションを発火する。MutationObserver
 *   コールバックはそれらを1件ずつ処理（特に characterData の closest 遡上）するため、
 *   スクロール中にメインスレッドを奪い、ホイール入力が落ちて「ガクつき」になる
 *   （v0.1.454 で img bind は対策済みだが、レコード走査自体は残っていた）。
 *
 *   コメントの一次取得は NDGR 傍受、取りこぼし回収は 550ms 間隔の
 *   scanVisibleCommentsNow（パネル全体を dedupe 付きで再ハーベスト）が担う。
 *   よってスクロール中だけ DOM ハーベストを見送っても記録は欠落しない。
 *
 * @param {number} now 現在時刻（epoch ms）
 * @param {number} lastUserScrollAt ユーザー起点スクロールの最後の時刻（epoch ms）
 * @param {number} activeWindowMs この時間内に直近スクロールがあれば「スクロール中」とみなす
 * @returns {boolean} true = ハーベストを見送ってよい（スクロール中）
 */
export function shouldDeferDomHarvestDuringScroll(now, lastUserScrollAt, activeWindowMs) {
  const t = Number(now);
  const last = Number(lastUserScrollAt);
  const win = Number(activeWindowMs);
  // 引数が不正なら「見送らない」（＝従来どおり処理する）安全側に倒す。
  if (!Number.isFinite(t) || !Number.isFinite(last) || !Number.isFinite(win)) {
    return false;
  }
  if (win <= 0) return false;
  if (last <= 0) return false; // まだ一度もスクロールしていない
  const elapsed = t - last;
  // 未来時刻（時計ずれ）など負の経過は「スクロール直後」とはみなさない。
  if (elapsed < 0) return false;
  return elapsed < win;
}

/**
 * visible scan 用: ホイール由来とスクロールバー由来の両方を見る（手動スクロール読み取り）。
 *
 * @param {number} now
 * @param {number} lastGenuineUserScrollAt
 * @param {number} lastUserInitiatedScrollAt
 * @param {number} activeWindowMs
 * @returns {boolean}
 */
export function shouldDeferVisibleScanDuringScroll(
  now,
  lastGenuineUserScrollAt,
  lastUserInitiatedScrollAt,
  activeWindowMs
) {
  const last = Math.max(
    Number(lastGenuineUserScrollAt) || 0,
    Number(lastUserInitiatedScrollAt) || 0
  );
  return shouldDeferDomHarvestDuringScroll(now, last, activeWindowMs);
}

const PAGE_SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar']);

/**
 * keydown が「ページ(コメント欄)を動かすキー操作」かを返す。
 *
 * なぜ必要か:
 *   コメント欄に文字を打っているときの スペース(日本語入力では変換キー)や ↑↓(変換候補の選択)、
 *   Home/End(カーソル移動)は画面を動かさない。これを「ユーザーがスクロール中」と数えると、
 *   打っている間ずっと取りこぼし回収(scanVisibleCommentsNow)と保存が後ろ倒しになる。
 *   入力欄の中のキーと、変換中のキーは数えない。
 *
 * @param {{ key?: string, isComposing?: boolean, keyCode?: number, target?: unknown } | null | undefined} ev
 * @returns {boolean}
 */
export function isPageScrollKeyEvent(ev) {
  if (!ev || !PAGE_SCROLL_KEYS.has(String(ev.key || ''))) return false;
  if (ev.isComposing || ev.keyCode === 229) return false;
  const t = /** @type {any} */ (ev.target);
  if (t && typeof t === 'object') {
    const tag = String(t.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'SELECT') return false;
    if (tag === 'INPUT') {
      const type = String(t.type || 'text').toLowerCase();
      if (!['button', 'checkbox', 'radio', 'submit', 'reset', 'image', 'range', 'color', 'file'].includes(type)) return false;
    }
    if (t.isContentEditable === true) return false;
  }
  return true;
}
