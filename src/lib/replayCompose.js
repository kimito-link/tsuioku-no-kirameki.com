/**
 * 録画・タイムシフトではコメントを送れないので、横の欄の発言欄をしまう。
 * 動画の印(viewerBehaviorBoardPaint.js)とタイムシフトの印が、同じ部品の一覧を使う。
 */
export const TIMESHIFT_COMPOSE_ATTR = 'data-nl-timeshift';
const STYLE_ID = 'nl-timeshift-compose-hide';

/** 右下の鉛筆・「話して入力」・本文欄・鉛筆で開く下の欄 */
export const REPLAY_COMPOSE_SELECTORS = ['#composeQuickOpenBtn', '#micQuickOpenBtn', '.nl-comment-compose__field', '#composeQuickSheet'];

/** 送信ボタン・応援の定型文・言い換えの案内。送信ボタンの行ごと隠さない(理由を出す #postStatus とレポートの待ち表示が中にある)。 */
const TIMESHIFT_ONLY_SELECTORS = ['#postCommentBtn', '.nl-cheer-palette-wrapper', '#commentKindnessPopover'];

/**
 * @param {Document} doc
 * @param {boolean} on
 */
export function applyTimeshiftComposeMark(doc, on) {
  const root = doc.documentElement;
  if (root.hasAttribute(TIMESHIFT_COMPOSE_ATTR) === on) return;
  root.toggleAttribute(TIMESHIFT_COMPOSE_ATTR, on);
  if (!on) return;
  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `html[${TIMESHIFT_COMPOSE_ATTR}] :is(${[...REPLAY_COMPOSE_SELECTORS, ...TIMESHIFT_ONLY_SELECTORS].join(',')}){display:none !important;}`;
    doc.head.appendChild(st);
  }
  const sheet = /** @type {HTMLDialogElement|null} */ (doc.getElementById('composeQuickSheet'));
  if (sheet?.open) sheet.close();
}
