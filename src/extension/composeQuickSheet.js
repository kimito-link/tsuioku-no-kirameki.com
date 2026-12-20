/**
 * 右下の鉛筆ボタン → すぐ書ける下の欄(2026-12-20 りんく「押したらすぐ書き込める仕組み」)。
 *
 * 横の欄の送信欄は「詳細設定」の下にあり、ランキングを見ているときは画面の外にある。
 * 鉛筆を押すと、送信欄の中身(本文・やさしい注意・送信ボタン)をそのまま下の欄へ移して開き、
 * 本文にカーソルを置く。閉じると元の場所へ戻す。
 * 送信まわりのハンドラは id で張ってある(popup-entry.js)ので、要素を動かしても動きは変わらない
 * (hoistQuickToolbarToTop と同じ考え方)。開いている間も上の配信やランキングは見えるよう、
 * 画面を塞がない show() で開く。
 */

/**
 * 送信欄が画面の中に全部見えているか。
 * @param {Element} el
 * @param {number} viewportHeight
 */
export function isFullyOnScreen(el, viewportHeight) {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  return r.top >= 0 && r.bottom <= viewportHeight;
}

/**
 * @param {Document} doc
 * @returns {(() => void) | null} 片付け(試験用)。部品が無ければ null。
 */
export function wireComposeQuickSheet(doc) {
  const openBtn = doc.getElementById('composeQuickOpenBtn');
  const sheet = /** @type {HTMLDialogElement|null} */ (doc.getElementById('composeQuickSheet'));
  const closeBtn = doc.getElementById('composeQuickCloseBtn');
  const body = doc.getElementById('composeQuickBody');
  const input = /** @type {HTMLTextAreaElement|null} */ (doc.getElementById('commentInput'));
  const field = input?.closest('.nl-comment-compose__field');
  const home = field?.parentElement;
  if (!openBtn || !sheet || !closeBtn || !body || !input || !field || !home) return null;

  /** @type {Element[]} */
  let moved = [];
  /** @type {Node|null} */
  let returnBefore = null;

  const open = () => {
    if (sheet.open) {
      input.focus();
      return;
    }
    const win = doc.defaultView;
    if (win && isFullyOnScreen(field, win.innerHeight)) {
      input.focus();
      return;
    }
    const kindness = doc.getElementById('commentKindnessPopover');
    const sendRow = home.querySelector(':scope > .nl-compose-send-row');
    moved = [field, kindness, sendRow].filter(
      (el) => el instanceof Element && el.parentElement === home
    );
    returnBefore = moved[moved.length - 1].nextSibling;
    body.append(...moved);
    openBtn.hidden = true;
    sheet.show();
    input.focus();
  };

  const onClose = () => {
    for (const el of moved) home.insertBefore(el, returnBefore);
    moved = [];
    returnBefore = null;
    openBtn.hidden = false;
    openBtn.focus();
  };

  /** @param {KeyboardEvent} e */
  const onKey = (e) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    e.preventDefault();
    sheet.close();
  };
  const close = () => sheet.close();

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  sheet.addEventListener('keydown', onKey);
  sheet.addEventListener('close', onClose);
  return () => {
    openBtn.removeEventListener('click', open);
    closeBtn.removeEventListener('click', close);
    sheet.removeEventListener('keydown', onKey);
    sheet.removeEventListener('close', onClose);
  };
}
