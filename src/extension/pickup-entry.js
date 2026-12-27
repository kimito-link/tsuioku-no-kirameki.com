// pickup-entry.js — PICK UP だけの別ウィンドウ(pickup.html)。会場の枠と同じ部品で、会場から届いた中身を写す。
//   文字は窓の幅に合わせて大きくなる(窓を広げれば大きく読める)。会場側の口は venuePickupWindow.js。
import '../lib/extDocBusyCensusBoot.js';
import { applyVenuePickupView, buildVenuePickupView, createVenuePickupBanner, venuePickupKeyStep, VENUE_PICKUP_CSS, VENUE_PICKUP_SCALE_MAX } from '../lib/venuePickupBanner.js';
import { syncNameInfluenceBadge } from '../lib/influenceBadge.js';
import { KEY_PICKUP_WINDOW_GEOMETRY, PICKUP_WINDOW_PORT, PICKUP_WINDOW_SHAPE } from '../lib/venueWindowGeometry.js';
import { VENUE_INFLUENCE_CSS } from './venueInfluenceMark.js';
import { bindWindowDrag } from './venueMoveDrag.js';
import { rememberVenueWindowGeometry } from './venueWindowRemember.js';

const style = document.createElement('style');
style.textContent = `${VENUE_PICKUP_CSS}${VENUE_INFLUENCE_CSS}
  html .nlsb-root.nlsb-pickup-window .nlsb-pickup {
    position: static;
    display: flex;
    align-content: center;
    width: auto !important;
    min-width: 0 !important;
    max-width: none !important;
    min-height: 100vh;
    transform: none !important;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    padding-right: calc(22px * min(var(--nlsb-pickup-s, 1), 1.5));
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  .nlsb-pickup-window .nlsb-pickup:active { cursor: grabbing; }
  .nlsb-pickup-window .nlsb-pickup::before, .nlsb-pickup-window .nlsb-pickup::after { content: none; }
  .nlsb-pickup-window .nlsb-pickup :is(.nlsb-pickup__face, .nlsb-pickup__meta) { cursor: pointer; }
`;
document.head.append(style);

const els = createVenuePickupBanner(document);
const wrap = document.createElement('div');
wrap.className = 'nlsb-root nlsb-pickup-window';
wrap.append(els.root);
document.body.append(wrap);
els.root.title = 'つかむと、このウィンドウごと動かせます(ほかのモニターへも)。大きさはふちか矢印キーで変わります。閉じると会場へ戻ります';

/** この幅で、会場のいつもの大きさ(18px)と同じになる。 */
const BASE_WIDTH = 440;
/** 窓の幅に合わせた大きさ。縦に入りきらない長い発言だけ、入るところまで小さくする(18px より小さくはしない)。 */
const fit = () => {
  const apply = (/** @type {number} */ s) => els.root.style.setProperty('--nlsb-pickup-s', String(s));
  const fits = () => document.documentElement.scrollHeight <= window.innerHeight;
  let hi = Math.min(VENUE_PICKUP_SCALE_MAX, Math.max(1, window.innerWidth / BASE_WIDTH));
  apply(hi);
  if (fits()) return;
  let lo = 1;
  for (let i = 0; i < 7; i += 1) {
    const mid = (lo + hi) / 2;
    apply(mid);
    if (fits()) lo = mid; else hi = mid;
  }
  apply(lo);
};
const show = (/** @type {any} */ view, /** @type {any} */ mark = null) => {
  applyVenuePickupView(els, view || buildVenuePickupView(null));
  syncNameInfluenceBadge(els.meta, mark);
  fit();
};
show(null);
window.addEventListener('resize', fit);
// 矢印キーで窓ごと大きさを変える(ふちを引っぱるのと同じ)。モニターの外へは広げない
document.addEventListener('keydown', (ev) => {
  const step = venuePickupKeyStep(ev);
  if (!step) return;
  ev.preventDefault();
  const { availLeft, availTop, availWidth, availHeight } = /** @type {Screen & { availLeft: number, availTop: number }} */ (window.screen);
  const width = Math.round(Math.min(availWidth, Math.max(PICKUP_WINDOW_SHAPE.minWidth, window.outerWidth * step)));
  const height = Math.round(Math.min(availHeight, Math.max(PICKUP_WINDOW_SHAPE.minHeight, window.outerHeight * step)));
  const left = Math.max(availLeft, Math.min(window.screenX, availLeft + availWidth - width));
  const top = Math.max(availTop, Math.min(window.screenY, availTop + availHeight - height));
  void chrome.windows.update(chrome.windows.WINDOW_ID_CURRENT, { left, top, width, height });
});
rememberVenueWindowGeometry(KEY_PICKUP_WINDOW_GEOMETRY, PICKUP_WINDOW_SHAPE);

const onWho = (/** @type {EventTarget | null} */ target) => target instanceof Element && !!target.closest('.nlsb-pickup__face, .nlsb-pickup__meta');
bindWindowDrag(els.root, (target) => !onWho(target));

const params = new URLSearchParams(location.search);
const tabId = Number(params.get('tab'));
if (tabId) {
  const port = chrome.tabs.connect(tabId, { frameId: Number(params.get('frame')) || 0, name: PICKUP_WINDOW_PORT });
  port.onMessage.addListener((msg) => show(msg.view, msg.mark));
  port.onDisconnect.addListener(() => window.close()); // 会場を閉じた・配信のタブを閉じた
  els.root.addEventListener('click', (ev) => {
    if (!onWho(ev.target) || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; // Ctrl クリックは名前のリンクを開く
    ev.preventDefault();
    const { nlPickupUid: uid, nlPickupName: displayName, nlPickupAvatar: avatarSrc } = els.root.dataset;
    if (!uid) return;
    // 発言の一覧は会場に出るので、会場のタブを前に出す
    port.postMessage({ who: { uid, displayName, avatarSrc, fallbackTexts: [els.body.textContent] } });
    void chrome.tabs.update(tabId, { active: true }).then((tab) => tab?.windowId && chrome.windows.update(tab.windowId, { focused: true }));
  });
}
