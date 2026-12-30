/**
 * venueFirstHint.js — 初めて配信ページを開いた人に、一度だけ「記録しています・ここが会場モード」と知らせる吹き出し。
 *
 * なぜ: 入れた直後の人は、配信ページを開いても画面右下に「🏟 会場モード」のボタンが出るだけで、
 *   記録が自動で始まっていること・そのボタンで何ができるかが分からなかった(2026-12-05 初回体験の通し確認)。
 *   全サービス共通の会場ボタン(venueBar.js の .nlsb-toggle)の上に、生涯1回だけ出す。
 *
 * 決まり:
 *   - 出すのは http(s) の配信ページだけ(拡張の会場ページ・OBS 取り込みでは出さない)。
 *   - 記録を自分で切っている人(nls_recording_enabled === false)には「記録しています」と言わない=出さない。
 *   - 出した時点で「見た」を保存する(閉じ忘れても次から出ない)。押す・閉じる・会場を開く・20 秒で消える。
 *   - まだ記録に同意していない人には、代わりに記録の説明と「同意して始める」を出す。× で閉じたら次からは出さない(会場と横の欄には残る)。
 *   - 失敗しても会場ボタンは止めない(全部 try で包む)。
 */

import { appendPageUi } from '../lib/noPageTranslate.js';
import { KEY_CONSENT_HINT_CLOSED, KEY_RECORDING as KEY_RECORDING_ENABLED, KEY_RECORDING_CONSENT, KEY_VENUE_FIRST_HINT_SEEN } from '../lib/storageKeys.js';
import { VENUE_TOGGLE_CLEARANCE_CSS_VAR } from '../lib/venueToggleClearance.js';
import { mountRecordingConsent, PAGE_CONSENT_CSS } from './recordingConsentUi.js';

export { KEY_VENUE_FIRST_HINT_SEEN };
const HINT_ID = 'nlsb-first-hint';
const SHOW_DELAY_MS = 1500;
const AUTO_HIDE_MS = 20000;

export const VENUE_FIRST_HINT_TITLE = '応援コメントを記録しています';
export const VENUE_FIRST_HINT_BODY =
  'ボタンを押さなくても、このページのコメントは自動でこのPCの中に残ります。下の「🏟 会場モード」を押すと、コメントが吹き出しで流れ、ライブでは読み上げも始まります。';

/**
 * 出してよいか(純関数・試験の対象)。
 * @param {{ seen?: unknown, recordingEnabled?: unknown, protocol?: string, obs?: boolean }} s
 */
export function shouldShowVenueFirstHint(s) {
  if (s.seen === true) return false;
  if (s.recordingEnabled === false) return false;
  if (s.obs === true) return false;
  return s.protocol === 'https:' || s.protocol === 'http:';
}

const CSS = `
#${HINT_ID}{pointer-events:auto;position:fixed;right:20px;bottom:calc(var(${VENUE_TOGGLE_CLEARANCE_CSS_VAR}, 20px) + 62px);z-index:2147483001;box-sizing:border-box;
  max-width:min(300px, calc(100vw - 40px));display:flex;flex-direction:column;max-height:calc(100dvh - var(${VENUE_TOGGLE_CLEARANCE_CSS_VAR}, 20px) - 74px);
  padding:12px 34px 12px 14px;border-radius:14px;background:#fff;color:#2b2b38;border:2px solid #ff8fb1;
  box-shadow:0 8px 24px rgb(214 51 108 / 35%);font:13px/1.6 system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;text-align:left}
#${HINT_ID}::after{content:"";position:absolute;right:40px;bottom:-10px;border:9px solid transparent;border-bottom:0;border-top-color:#ff8fb1}
#${HINT_ID} > section{min-height:0;overflow:auto;overscroll-behavior:contain}
#${HINT_ID} .nlsb-consent{padding:0;border-radius:0}
#${HINT_ID} b{display:block;font-size:14px;color:#d6336c;margin-bottom:2px}
#${HINT_ID} .nlsb-first-hint__close{position:absolute;top:6px;right:6px;width:24px;height:24px;border:0;border-radius:50%;
  background:#fde7ef;color:#d6336c;font:700 14px/24px system-ui;cursor:pointer;padding:0}
html.nlsb-venue-open #${HINT_ID}{display:none}
`;

/**
 * 会場ボタンの上に初回だけ吹き出しを出す。
 * @param {HTMLElement} toggle 会場ボタン(.nlsb-toggle)
 * @param {{ storage?: any, win?: Window }} [deps]
 */
export function mountVenueFirstHint(toggle, deps = {}) {
  try {
    const win = deps.win || window;
    const storage = deps.storage || globalThis.chrome?.storage?.local;
    if (!storage || !toggle) return;
    const obs = String(win.name || '').includes('OBS') || String(win.location?.search || '').includes('obs=');
    const protocol = String(win.location?.protocol || '');
    if (!shouldShowVenueFirstHint({ protocol, obs })) return;
    win.setTimeout(() => { void showHint(toggle, storage, win, { protocol, obs }).catch(() => {}); }, SHOW_DELAY_MS);
  } catch {
    /* 案内が出なくても会場は動く */
  }
}

/**
 * @param {HTMLElement} toggle
 * @param {any} storage
 * @param {Window} win
 * @param {{ protocol: string, obs: boolean }} page
 */
async function showHint(toggle, storage, win, page) {
  const bag = await storage.get([KEY_VENUE_FIRST_HINT_SEEN, KEY_CONSENT_HINT_CLOSED, KEY_RECORDING_ENABLED, KEY_RECORDING_CONSENT]);
  const doc = toggle.ownerDocument;
  if (!toggle.isConnected || doc.getElementById(HINT_ID)) return;
  // ボタンが隠れている(設定で隠した・会場を開いている)ときは出さない。次の機会に回す。
  if (toggle.getClientRects().length === 0 || doc.documentElement.classList.contains('nlsb-venue-open')) return;
  const pending = bag[KEY_RECORDING_CONSENT] === 'pending';
  if (pending ? bag[KEY_CONSENT_HINT_CLOSED] === true
    : !shouldShowVenueFirstHint({ seen: bag[KEY_VENUE_FIRST_HINT_SEEN], recordingEnabled: bag[KEY_RECORDING_ENABLED], ...page })) return;

  const box = doc.createElement('div');
  box.id = HINT_ID;
  box.setAttribute('role', 'status');
  const style = doc.createElement('style');
  style.textContent = PAGE_CONSENT_CSS + CSS;
  const content = doc.createElement('section');
  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'nlsb-first-hint__close';
  close.textContent = '×';
  close.title = '閉じる';
  close.setAttribute('aria-label', '閉じる');
  box.append(style, content, close);
  const remove = () => box.remove();
  toggle.addEventListener('click', remove, { once: true });

  const showRecording = async () => {
    // 別のサービスの横の欄で始めたときは、この側の記録は OFF のまま。「記録しています」とは言わない(見た印も付けない)
    let now;
    try {
      now = await storage.get([KEY_RECORDING_ENABLED]);
    } catch {
      box.remove();
      return;
    }
    if (!now || now[KEY_RECORDING_ENABLED] === false) {
      box.remove();
      return;
    }
    const title = doc.createElement('b');
    title.textContent = VENUE_FIRST_HINT_TITLE;
    const body = doc.createElement('span');
    body.textContent = VENUE_FIRST_HINT_BODY;
    content.className = '';
    content.hidden = false;
    content.replaceChildren(title, body);
    win.setTimeout(remove, AUTO_HIDE_MS);
    await storage.set({ [KEY_VENUE_FIRST_HINT_SEEN]: true });
  };
  if (pending) {
    content.className = 'nlsb-consent';
    close.addEventListener('click', () => { remove(); void storage.set({ [KEY_CONSENT_HINT_CLOSED]: true }); });
    // 同意したら、この側の記録が ON のときだけ、その場で「記録しています」に替える
    await mountRecordingConsent(content, { storage: { local: storage, onChanged: globalThis.chrome.storage.onChanged }, onAgreed: () => { void showRecording(); } });
  } else {
    close.addEventListener('click', remove);
    await showRecording();
  }
  appendPageUi(toggle.parentElement || doc.body, box);
}
