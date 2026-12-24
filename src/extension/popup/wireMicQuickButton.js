/**
 * POP の右下、鉛筆の隣に置く「話して入力」(りんくの顔とマイク)。
 * 発言欄は POP の下の方にあって最初は見えないので、押すと鉛筆と同じ欄を開き、そのまま聞き取りを始める。
 */
import { installStyleOnce } from '../installStyleOnce.js';

const CSS = `
  .nl-mic-fab {
    position: fixed;
    right: 72px;
    bottom: 16px;
    z-index: 40;
    display: flex;
    align-items: center;
    gap: 5px;
    height: 48px;
    padding: 0 14px 0 6px;
    border: 1px solid #0f9f6f;
    border-radius: 24px;
    background: #fff;
    color: #14532d;
    font: inherit;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
    box-shadow: 0 4px 12px rgb(15 23 42 / 25%);
    cursor: pointer;
    & img {
      width: 40px;
      height: 40px;
      object-fit: contain;
    }
    &:hover { background: #dcefe3; }
    &:focus-visible { outline: 2px solid #1a6dd6; }
    &[hidden] { display: none; }
  }
`;

/**
 * @param {Document} doc
 * @param {HTMLButtonElement} micButton 発言欄の中のマイクボタン
 */
export function wireMicQuickButton(doc, micButton) {
  const pencil = doc.getElementById('composeQuickOpenBtn');
  const fab = doc.getElementById('micQuickOpenBtn');
  if (!pencil || !fab) return;
  installStyleOnce(doc, 'nl-mic-fab-style', CSS);
  fab.append(...micButton.cloneNode(true).childNodes);
  fab.addEventListener('click', () => {
    pencil.click();
    micButton.click();
  });
  // 発言欄が見えているあいだは、欄の中のマイクを使う(送信ボタンにも重ならない)
  new IntersectionObserver((entries) => {
    fab.hidden = entries[entries.length - 1].isIntersecting;
  }).observe(micButton);
}
