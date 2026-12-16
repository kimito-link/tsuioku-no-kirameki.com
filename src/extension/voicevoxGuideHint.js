/**
 * voicevoxGuideHint.js — VOICEVOX への案内を、会場ボタンとコメビュの読み上げボタンの横に出す DOM 部品。
 *
 * 文言・URL・出す条件・保存鍵は ../lib/voicevoxGuide.js が正本(ここに直書きしない)。
 * 閉じたら chrome.storage.local に「見た」を保存し、二度と出さない。
 * VOICEVOX に戻った(engineMissingLight が false)ら、閉じなくても自動で消す。
 *
 * 出さない間(会場を開いている・初回の吹き出しがまだ出ている)は、表示回数を数えない。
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
const INLINE_CLASS = 'nlsx-voicevox-guide--inline';
const VENUE_OPEN_CLASS = 'nlsb-venue-open';

const CSS = `
.${BOX_CLASS}{position:fixed;right:20px;bottom:82px;z-index:2147483001;max-width:300px;box-sizing:border-box;
  display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border:1px solid rgb(0 0 0 / 20%);border-radius:10px;
  background:#fff;color:#2b2b38;box-shadow:0 6px 18px rgb(0 0 0 / 25%);pointer-events:auto;
  font:12px/1.5 system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;text-align:left}
.${BOX_CLASS}[hidden]{display:none}
.${BOX_CLASS} .nlsx-voicevox-guide-body{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0}
.${BOX_CLASS} a{color:#2563eb;white-space:nowrap}
.${BOX_CLASS} button{flex:0 0 auto;border:0;background:transparent;color:#7a828e;font:700 12px/1 system-ui;cursor:pointer;padding:2px 4px}
.${BOX_CLASS}.${INLINE_CLASS}{position:static;z-index:auto;max-width:260px;margin-left:6px;box-shadow:none;
  background:var(--cv-row, #fff);color:var(--cv-text, #2b2b38);border-color:var(--cv-border, rgb(0 0 0 / 20%))}
.${BOX_CLASS}.${INLINE_CLASS} a{color:var(--cv-accent, #2563eb)}
.${BOX_CLASS}.${INLINE_CLASS} button{color:var(--cv-sub, #7a828e)}
html.${VENUE_OPEN_CLASS} .${BOX_CLASS}{display:none}
@media (width <= 600px){.${BOX_CLASS}{max-width:240px}}
`;

/**
 * 案内を anchor の直後に置く。出す/消すは update で切り替える。
 * @param {HTMLElement | null | undefined} anchor
 * @param {{
 *   storage?: any,
 *   diag?: any,
 *   onDiag?: ((diag: any) => void) | null,
 *   variant?: 'inline',
 *   seen?: unknown,
 *   avoidSelector?: string,
 *   duplicateSelector?: string
 * }} [deps] avoidSelector: 出ている間は待つ要素(初回の吹き出し)／duplicateSelector: 出している間だけ隠す同じ一言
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
    /** 一度でも条件を満たして出したか(会場を開いている間に消しても数え直さない)。 */
    let shown = false;
    let destroyed = false;
    /** storage を読んでいる間に来た state(読み込み後にもう一度 update する)。 @type {any} */
    let pendingState;
    /** engineMissingLight が false→true になった時点の PC の声の件数(そこからの差分で出す)。 */
    let lightReadBaseline = 0;
    let wasEngineMissing = false;
    /** 最後に見た「VOICEVOX に戻った回数」(増えたときだけ recover を数える)。 */
    let lastRecoverTotal = 0;
    /** 出している間だけ隠している、同じ一言の要素(#cvVoiceLag など)。 @type {HTMLElement | null} */
    let hiddenDuplicate = null;
    /** @type {MutationObserver | null} */
    let avoidObserver = null;
    let avoidTimer = 0;

    if (!doc.getElementById(STYLE_ID)) {
      const style = doc.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      doc.head?.appendChild(style);
    }

    const inline = deps.variant === 'inline';
    const box = doc.createElement(inline ? 'span' : 'div');
    box.className = BOX_CLASS + (inline ? ` ${INLINE_CLASS}` : '');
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
    const body = doc.createElement('span');
    body.className = 'nlsx-voicevox-guide-body';
    body.append(text, link);
    box.append(body, close);
    anchor.insertAdjacentElement('afterend', box);

    /**
     * 案内と同じ一言が別にも出ているとき、出している間だけ隠す。
     * @param {boolean} on
     */
    const syncDuplicate = (on) => {
      if (!deps.duplicateSelector) return;
      try {
        if (!on) {
          if (hiddenDuplicate) {
            hiddenDuplicate.hidden = false;
            hiddenDuplicate = null;
          }
          return;
        }
        const el = /** @type {HTMLElement | null} */ (doc.querySelector(deps.duplicateSelector));
        if (el) {
          el.hidden = true;
          hiddenDuplicate = el;
        }
      } catch {
        /* 隠せなくても案内は出す(二重に見えるだけ) */
      }
    };

    /**
     * 見た目だけ切り替える(shown=数えたか、は変えない)。
     * @param {boolean} on
     */
    const paint = (on) => {
      if (box.isConnected) box.hidden = !on;
      syncDuplicate(on);
    };

    const hide = () => {
      shown = false;
      paint(false);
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

    const stopAvoidWatch = () => {
      if (avoidObserver) {
        try { avoidObserver.disconnect(); } catch { /* no-op */ }
        avoidObserver = null;
      }
      if (avoidTimer) {
        clearTimeout(avoidTimer);
        avoidTimer = 0;
      }
    };

    const destroy = () => {
      destroyed = true;
      stopAvoidWatch();
      try { box.remove(); } catch { /* no-op */ }
      syncDuplicate(false);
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

    /** 初回の吹き出しが消えたら、待っていた案内を出す(消えるまで観測する)。 */
    const watchAvoid = () => {
      if (!deps.avoidSelector || avoidObserver || destroyed) return;
      const MO = doc.defaultView?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null); // slop-ok: 古い埋め込みでは観測できず、次の更新で出す
      if (!MO) return;
      const parent = anchor.parentElement || doc.body;
      if (!parent) return;
      try {
        avoidObserver = new MO(() => {
          if (doc.querySelector(deps.avoidSelector)) return;
          stopAvoidWatch();
          update(pendingState);
        });
        avoidObserver.observe(parent, { childList: true });
        avoidTimer = setTimeout(stopAvoidWatch, 30000);
      } catch {
        avoidObserver = null;
      }
    };

    /** @param {any} [state] */
    const update = (state) => {
      if (destroyed) return;
      if (state !== undefined) pendingState = state;
      const s = state !== undefined ? state : pendingState;
      const engineMissingLight = typeof s?.engineMissingLight === 'boolean'
        ? s.engineMissingLight
        : diag?.engineMissingLight === true;
      const lightReadCount = Number(s?.lightReadCount ?? s?.lightSpokenTotal ?? diag?.lightSpokenTotal) || 0;
      const recoverTotal = Number(s?.engineMissingRecoverTotal ?? diag?.engineMissingRecoverTotal) || 0;

      // 混雑の PC の声も同じ計器に乗るので、エンジン不在に切り替わった時点を基準にする。
      //   storage を読んでいる間でも数える(読み込み後に初めて来た state で基準を作らない)。
      if (engineMissingLight && !wasEngineMissing) lightReadBaseline = lightReadCount;
      if (!engineMissingLight) lightReadBaseline = 0;
      wasEngineMissing = engineMissingLight;

      if (s?.seen === true) seen = true;
      if (!ready || seen) {
        if (shown || !box.hidden) hide();
        return;
      }

      let blocked = false;
      try {
        blocked = doc.documentElement.classList.contains(VENUE_OPEN_CLASS);
      } catch { /* 会場の印が読めない環境でも案内は出す */ }
      if (!blocked && deps.avoidSelector) {
        try { blocked = !!doc.querySelector(deps.avoidSelector); } catch { blocked = false; }
      }
      if (blocked && deps.avoidSelector) watchAvoid();

      if (!blocked && shouldShowVoicevoxGuide({ engineMissingLight, lightReadCount, lightReadBaseline, seen })) {
        if (!shown) {
          shown = true;
          bump('voicevoxGuideShownTotal');
        }
        paint(true);
        lastRecoverTotal = recoverTotal;
        return;
      }

      paint(false);
      if (shown && !blocked) {
        shown = false;
        // 閉じたのではなく、VOICEVOX に戻って消えた回数だけ数える。
        if (recoverTotal > lastRecoverTotal) bump('voicevoxGuideRecoverTotal');
        lastRecoverTotal = recoverTotal;
      } else if (!shown) {
        lastRecoverTotal = recoverTotal;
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
        update(pendingState);
      })();
    }

    // 案内の失敗で会場・コメビュを止めない(呼び出し側に try を書かせない)。
    return { update: (/** @type {any} */ st) => { try { update(st); } catch { /* no-op */ } }, destroy };
  } catch {
    return null;
  }
}
