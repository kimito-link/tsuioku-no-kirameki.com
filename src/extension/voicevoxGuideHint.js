/**
 * voicevoxGuideHint.js — VOICEVOX への案内を、会場ボタンとコメビュの読み上げボタンの横に出す DOM 部品。
 *
 * 文言・URL・出す条件・保存鍵は ../lib/voicevoxGuide.js が正本(ここに直書きしない)。
 * 閉じたら chrome.storage.local に「見た」を保存し、二度と出さない。
 * VOICEVOX に戻った(engineMissingLight が false)ら、閉じなくても自動で消す。
 */

import {
  KEY_VOICEVOX_GUIDE_SEEN,
  VOICEVOX_GUIDE_LINK_TEXT,
  VOICEVOX_GUIDE_TEXT,
  VOICEVOX_GUIDE_URL,
  shouldShowVoicevoxGuide
} from '../lib/voicevoxGuide.js';

const STYLE_ID = 'nlsx-voicevox-guide-style';
const BOX_CLASS = 'nlsx-voicevox-guide';

const CSS = `
.${BOX_CLASS}{position:fixed;right:20px;bottom:82px;z-index:2147483001;max-width:300px;box-sizing:border-box;
  display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border:1px solid rgb(0 0 0 / 20%);border-radius:10px;
  background:#fff;color:#2b2b38;box-shadow:0 6px 18px rgb(0 0 0 / 25%);pointer-events:auto;
  font:12px/1.5 system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;text-align:left}
.${BOX_CLASS}[hidden]{display:none}
.${BOX_CLASS}.nlsx-voicevox-guide--stacked{bottom:164px}
.${BOX_CLASS} a{color:#2563eb;white-space:nowrap}
.${BOX_CLASS} button{flex:0 0 auto;border:0;background:transparent;color:#7a828e;font:700 12px/1 system-ui;cursor:pointer;padding:2px 4px}
.${BOX_CLASS}.nlsx-voicevox-guide--inline{position:static;z-index:auto;max-width:260px;margin-left:6px;box-shadow:none}
html.nlsb-venue-open .${BOX_CLASS}{display:none}
@media (width <= 600px){.${BOX_CLASS}{max-width:240px}}
`;

/**
 * 案内を anchor の直後に置く。出す/消すは update で切り替える。
 * @param {HTMLElement | null | undefined} anchor
 * @param {{ storage?: any, diag?: any, onDiag?: ((diag: any) => void) | null, variant?: 'inline', seen?: unknown, avoidSelector?: string }} [deps]
 * @returns {{ update: (state?: any) => void, destroy: () => void } | null}
 */
export function mountVoicevoxGuideHint(anchor, deps = {}) {
  try {
    const doc = anchor?.ownerDocument;
    if (!doc || !anchor) return null;
    const storage = deps.storage || globalThis.chrome?.storage?.local;
    const diag = deps.diag || null;
    const onDiag = typeof deps.onDiag === 'function' ? deps.onDiag : null;

    let seen = deps.seen === true;
    let ready = !storage;
    let shown = false;
    let destroyed = false;

    if (!doc.getElementById(STYLE_ID)) {
      const style = doc.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      doc.head?.appendChild(style);
    }

    const box = doc.createElement('div');
    box.className = BOX_CLASS + (deps.variant === 'inline' ? ' nlsx-voicevox-guide--inline' : '');
    box.hidden = true;

    const text = doc.createElement('span');
    text.textContent = VOICEVOX_GUIDE_TEXT;
    const link = doc.createElement('a');
    link.href = VOICEVOX_GUIDE_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = VOICEVOX_GUIDE_LINK_TEXT;
    const close = doc.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.title = '閉じる';
    close.setAttribute('aria-label', '閉じる');
    box.append(text, link, close);
    anchor.insertAdjacentElement('afterend', box);

    const hide = () => {
      shown = false;
      if (box.isConnected) box.hidden = true;
    };

    /** @param {string} key */
    const bump = (key) => {
      try {
        if (diag) diag[key] = (Number(diag[key]) || 0) + 1;
        if (onDiag) onDiag(diag);
      } catch {
        /* 計器の失敗で案内を止めない */
      }
    };

    const destroy = () => {
      destroyed = true;
      try { box.remove(); } catch { /* no-op */ }
    };

    link.addEventListener('click', () => bump('voicevoxGuideLinkClickTotal'));
    close.addEventListener('click', () => {
      seen = true;
      hide();
      bump('voicevoxGuideDismissTotal');
      try {
        const p = storage?.set?.({ [KEY_VOICEVOX_GUIDE_SEEN]: true });
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        /* 保存できなくても、この画面ではもう出さない */
      }
    });

    /** @param {any} [state] */
    const update = (state) => {
      if (destroyed) return;
      if (state?.seen === true) seen = true;
      if (!ready || seen) {
        if (shown) hide();
        return;
      }
      if (deps.avoidSelector) {
        box.classList.toggle('nlsx-voicevox-guide--stacked', !!doc.querySelector(deps.avoidSelector));
      }
      const engineMissingLight = typeof state?.engineMissingLight === 'boolean'
        ? state.engineMissingLight
        : diag?.engineMissingLight === true;
      const lightReadCount = Number(state?.lightReadCount ?? diag?.lightSpokenTotal) || 0;
      if (shouldShowVoicevoxGuide({ engineMissingLight, lightReadCount, seen })) {
        if (!shown) {
          shown = true;
          box.hidden = false;
          bump('voicevoxGuideShownTotal');
        }
        return;
      }
      if (shown) {
        hide();
        // 閉じたのではなく、VOICEVOX に戻って消えた回数だけ数える。
        if (engineMissingLight === false) bump('voicevoxGuideRecoverTotal');
      }
    };

    if (storage) {
      void (async () => {
        try {
          const bag = await storage.get?.(KEY_VOICEVOX_GUIDE_SEEN);
          if (bag?.[KEY_VOICEVOX_GUIDE_SEEN] === true) {
            seen = true;
            destroy();
            return;
          }
        } catch {
          /* 読めなくても、閉じたときに保存はする */
        }
        ready = true;
        update();
      })();
    }

    return { update, destroy };
  } catch {
    return null;
  }
}
