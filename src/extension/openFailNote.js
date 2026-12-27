// openFailNote.js — 押したのに別ウィンドウや別タブが開かなかったとき、押した所のそばに理由と次にすることを出す。
//   会場・PICK UP・コメント一覧・レポートで同じもの。【この箱に入らないもの】窓を開くこと・開いたあとの画面の切り替え
import { isExtensionContextAlive } from '../lib/reportSilentError.js';
import { appendPageUi } from '../lib/noPageTranslate.js';

const SHOW_MS = 6000;
const WIDTH = 320;

/** @param {DOMRect} at 押したボタンの場所(隠れているボタンは大きさ 0) */
function showNote(at) {
  const doc = document;
  doc.querySelector('.nl-open-fail')?.remove();
  const note = doc.createElement('div');
  note.className = 'nl-open-fail';
  note.setAttribute('role', 'alert');
  note.popover = 'manual'; // 会場や全画面の映像より手前に出す
  note.textContent = isExtensionContextAlive()
    ? '開けませんでした。もう一度押してください。'
    : '拡張が新しくなったため開けませんでした。このページを再読み込みしてから押してください。';
  const view = doc.documentElement;
  const left = at.width ? at.left : (view.clientWidth - WIDTH) / 2;
  const below = at.width ? at.bottom + 8 : 60;
  Object.assign(note.style, {
    inset: 'auto', margin: '0', boxSizing: 'border-box', width: `${WIDTH}px`, padding: '10px 14px', borderRadius: '10px',
    border: '1px solid #d6336c', background: '#fff', color: '#2b2b38', font: '700 13px/1.6 system-ui,sans-serif', textAlign: 'left',
    left: `${Math.max(8, Math.min(left, view.clientWidth - WIDTH - 8))}px`
  });
  appendPageUi(doc.body, note);
  note.showPopover();
  note.style.top = `${below + note.offsetHeight > window.innerHeight ? Math.max(8, at.top - note.offsetHeight - 8) : below}px`;
  setTimeout(() => note.remove(), SHOW_MS);
}

/**
 * 開く頼みを出し、開けたかを返す。開けなければ、押した所に知らせる。
 * @param {Element} button 押したボタン
 * @param {() => Promise<any>} open 裏方への頼み。開けたら { ok: true } を返す
 * @returns {Promise<boolean>}
 */
export async function openOrTell(button, open) {
  const at = button.getBoundingClientRect();
  try {
    if ((await open())?.ok) return true;
  } catch {
    /* 拡張の更新後に残った古いページでは、頼むこと自体ができない */
  }
  showNote(at);
  return false;
}
