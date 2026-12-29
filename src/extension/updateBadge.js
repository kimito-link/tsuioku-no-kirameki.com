/**
 * updateBadge.js — 新しい版が届いたとき、画面の右上に赤い数字つきのアイコンを出し、押すと更新の案内を開く。
 * 横の欄・会場・コメント一覧で同じ部品。届いた版を覚えるのは storeUpdateReady.js、決まりは docs/policies/UPDATE-NOTICE.md。
 */
import { shouldShowUpdateReady } from '../lib/updateReady.js';
import { APPLY_UPDATE_MSG, KEY_UPDATE_READY, KEY_UPDATE_READY_DISMISSED } from '../lib/updateReadyKeys.js';
import { closePopoverOnEscape } from '../lib/venueMenu.js';
import { installStyleOnce } from './installStyleOnce.js';

const LIST_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6h8M12 12h8M12 18h8"/></svg>';

/**
 * 置き場は呼ぶ側が決める。新しい版が届くまで button は隠れたまま。
 * @param {Document} doc
 * @returns {{ button: HTMLButtonElement, panel: HTMLElement }}
 */
export function createUpdateBadge(doc) {
  installStyleOnce(doc, 'nl-update-badge-style', UPDATE_BADGE_CSS);
  const { name, version: running } = chrome.runtime.getManifest();

  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'nl-update-badge';
  button.translate = false;
  button.hidden = true;
  button.title = '更新のお知らせが1件あります';
  button.innerHTML = `${LIST_ICON}<span class="nl-update-badge__count">1</span>`;

  const panel = doc.createElement('div');
  panel.className = 'nl-update-panel';
  panel.translate = false;
  panel.popover = 'auto';
  panel.innerHTML = `
    <p class="nl-update-panel__title"></p>
    <p class="nl-update-panel__note"></p>
    <p class="nl-update-panel__about">更新すると追憶の画面は一度閉じ、開いている配信ページは読み込み直します。</p>
    <div class="nl-update-panel__actions">
      <button type="button" class="nl-update-panel__later">あとで</button>
      <button type="button" class="nl-update-panel__apply">更新する</button>
    </div>`;
  const part = (/** @type {string} */ key) => /** @type {HTMLElement} */ (panel.querySelector(`.nl-update-panel__${key}`));
  part('title').textContent = `${name}のバージョンアップしてください`;
  button.popoverTargetElement = panel;
  closePopoverOnEscape(panel);

  let ready = '';
  const paint = async () => {
    const bag = await chrome.storage.local.get([KEY_UPDATE_READY, KEY_UPDATE_READY_DISMISSED]);
    // 「あとで」を local に書けなかった版は session にある
    const kept = await chrome.storage.session?.get([KEY_UPDATE_READY_DISMISSED]).catch(() => ({}));
    const info = /** @type {{ version?: string, note?: string } | undefined} */ (bag[KEY_UPDATE_READY]);
    ready = String(info?.version || '');
    part('note').textContent = [`v${ready}`, info?.note].filter(Boolean).join(' ');
    const later = [bag, kept].map((/** @type {any} */ b) => b?.[KEY_UPDATE_READY_DISMISSED]);
    button.hidden = !later.every((dismissed) => shouldShowUpdateReady({ running, ready, dismissed }));
    if (button.hidden && panel.matches(':popover-open')) panel.hidePopover();
  };
  // 拡張の入れ替え直後は保存場所を読めない。案内が出ないだけで、画面はそのまま使える
  const repaint = () => { paint().catch(() => {}); };

  part('apply').addEventListener('click', () => void chrome.runtime.sendMessage({ type: APPLY_UPDATE_MSG }).catch(() => {}));
  part('later').addEventListener('click', () => {
    const version = ready;
    if (!version) return;
    button.hidden = true;
    if (panel.matches(':popover-open')) panel.hidePopover();
    void chrome.storage.local.set({ [KEY_UPDATE_READY_DISMISSED]: version })
      .catch(() => chrome.storage.session?.set({ [KEY_UPDATE_READY_DISMISSED]: version }))
      .catch(() => {});
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if ((area === 'local' || area === 'session') && (changes[KEY_UPDATE_READY] || changes[KEY_UPDATE_READY_DISMISSED])) repaint();
  });
  repaint();
  return { button, panel };
}

const UPDATE_BADGE_CSS = `
  button.nl-update-badge.nl-update-badge {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    width: 36px;
    height: 36px;
    margin: 0 0 0 auto;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    pointer-events: auto;
    anchor-name: --nl-update-badge;
    &[hidden] { display: none; }
    &:hover { background: rgb(128 128 128 / 20%); }
  }
  .nl-update-badge__count {
    position: absolute;
    top: 0;
    right: 0;
    min-width: 16px;
    border-radius: 8px;
    background: #d92d20;
    color: #fff;
    font: 700 11px/16px system-ui, sans-serif;
    text-align: center;
  }
  .nl-update-panel {
    --nl-update-panel-width: min(320px, 100vw - 16px);
    inset: 48px 8px auto auto;
    position-anchor: --nl-update-badge;
    top: calc(anchor(bottom) + 4px);
    right: clamp(8px, anchor(right), 100vw - var(--nl-update-panel-width) - 8px);
    box-sizing: border-box;
    width: var(--nl-update-panel-width);
    margin: 0;
    padding: 14px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    background: #fff;
    color: #17202c;
    font: 13px/1.6 system-ui, sans-serif;
    text-align: left;
    pointer-events: auto;
    & p { margin: 0 0 8px; }
    & .nl-update-panel__title {
      font-size: 15px;
      font-weight: 700;
      word-break: auto-phrase;
    }
    & .nl-update-panel__about { color: #526071; }
    & .nl-update-panel__actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    & button {
      padding: 6px 14px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #fff;
      color: #17202c;
      font: inherit;
      cursor: pointer;
    }
    & .nl-update-panel__apply {
      border-color: #d92d20;
      background: #d92d20;
      color: #fff;
      font-weight: 700;
    }
  }
`;
