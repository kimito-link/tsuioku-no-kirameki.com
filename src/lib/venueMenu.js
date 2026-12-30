/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場のボタンと数字を窓の幅で並べる決まり(どれを出し、どれを「メニュー」に入れるか)と、読み上げの印の文言
 * 【この箱に入らないもの】fetch / storage / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】会場の「メニュー」に何が入るか・「PCの声 ?」の文言はこのファイルのみ
 *
 * 2026-12-23 りんく「他11件を押すと初めて閉じるボタンあるなんてだれもきづかない」「これに関してはデフォルトですぐだすべきでは？」:
 *   ボタンと数字は最初から見せる。入りきらない分だけを「メニュー」に入れる。全サービス・ライブと動画で同じ。
 */
import { setTextWithLoading } from './loadingMark.js';
import { VOICE_ENGINE_MISSING_LIGHT_TEXT, VOICE_LIGHT_BLOCKED_TEXT, VOICE_LIGHT_SILENT_TEXT } from './voiceLagNotice.js';

/** 会場の箱がこの幅(px)以下なら、発言欄の右の ギフト・コメント一覧・参加者・診断 をメニューへ入れる。 */
export const VENUE_MENU_TOOLS_MAX_WIDTH_PX = 1000;
/** この幅以下なら、一番上の 大きさ・最大化・別ウィンドウ もメニューへ入れる(最小化と閉じるは残す)。 */
export const VENUE_MENU_WINDOW_MAX_WIDTH_PX = 650;

/**
 * @param {number} width 会場の箱の幅(px)
 * @returns {'wide' | 'mid' | 'narrow'}
 */
export function venueControlsFit(width) {
  if (width <= VENUE_MENU_WINDOW_MAX_WIDTH_PX) return 'narrow';
  return width <= VENUE_MENU_TOOLS_MAX_WIDTH_PX ? 'mid' : 'wide';
}

/**
 * 読み上げボタンの横の印。伝えることが無ければ空(印を出さない)。
 * @param {{ loading?: boolean, error?: boolean, lag?: string, gpuTip?: string }} notes
 */
export function venueVoiceNoteLabel(notes) {
  if (notes.lag === VOICE_LIGHT_BLOCKED_TEXT) return '押すと声が出ます';
  if (notes.lag === VOICE_LIGHT_SILENT_TEXT) return '声が出ません ?';
  if (notes.lag === VOICE_ENGINE_MISSING_LIGHT_TEXT) return 'PCの声 ?';
  if (notes.loading) return '声の準備中 ?';
  if (notes.error) return '声が出ません ?';
  if (notes.lag) return '声の遅れ ?';
  return notes.gpuTip ? '声を速くする ?' : '';
}

/**
 * 押すと開く箱と、そのボタン。開け閉めはブラウザの popover に任せる(Esc だけは下の理由で自分で受ける)。
 * @param {Document} doc
 * @param {string} name
 */
function createPopup(doc, name) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = `nlsb-comeview-btn nlsb-${name}-btn`;
  const panel = doc.createElement('div');
  panel.id = `nlsb-${name}`;
  panel.className = `nlsb-popup nlsb-${name}`;
  panel.popover = 'auto';
  button.popoverTargetElement = panel;
  closePopoverOnEscape(panel);
  return { button, panel };
}

/**
 * Twitch や ABEMA はページが Esc を止めるので、ブラウザ任せでは閉じない。開いている間だけ先に受けて自分で閉じる
 * @param {HTMLElement} panel
 */
export function closePopoverOnEscape(panel) {
  const view = panel.ownerDocument.defaultView;
  const onKey = (/** @type {KeyboardEvent} */ e) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    panel.hidePopover();
  };
  panel.addEventListener('beforetoggle', (e) => {
    if (/** @type {ToggleEvent} */ (e).newState === 'open') view?.addEventListener('keydown', onKey, true);
    else view?.removeEventListener('keydown', onKey, true);
  });
}

/**
 * @param {HTMLElement} seating 会場の箱
 * @param {{
 *   windowButtons: HTMLElement[],
 *   windowMenuButtons: HTMLElement[],
 *   tools: HTMLElement[],
 *   menuButtons?: HTMLElement[],
 *   voiceButton: HTMLElement,
 *   muteButton: HTMLElement,
 *   voiceNotes: { status: HTMLElement, lag: HTMLElement, gpuTip: HTMLElement },
 *   giftStrip?: HTMLElement | null,
 *   statStrip: HTMLElement
 * }} parts windowButtons は一番上の右端の並び。windowMenuButtons はそのうち狭い窓でメニューへ入れるもの。menuButtons はいつもメニューの中
 */
export function createVenueControls(seating, parts) {
  const doc = seating.ownerDocument;
  const windowHost = doc.createElement('div');
  windowHost.className = 'nlsb-window-buttons';
  windowHost.append(...parts.windowButtons);
  const toolsHost = doc.createElement('div');
  toolsHost.className = 'nlsb-tools';

  const voice = createPopup(doc, 'voice-note');
  voice.button.hidden = true;
  voice.panel.append(parts.voiceNotes.lag, parts.voiceNotes.status, parts.voiceNotes.gpuTip);

  const menu = createPopup(doc, 'menu');
  menu.button.textContent = 'メニュー';
  const numbers = doc.createElement('dl');
  numbers.className = 'nlsb-menu-stats';
  const menuButtons = parts.menuButtons || [];
  menu.panel.append(...menuButtons, ...(parts.giftStrip ? [parts.giftStrip] : []), numbers);
  menu.panel.addEventListener('click', (e) => {
    // 別の画面や欄を開くボタンなら、メニューは役目を終えて閉じる。大きさは続けて押し、見守り機能は変わったのを見るので開いたまま
    const btn = e.target instanceof Element ? e.target.closest('.nlsb-comeview-btn') : null;
    if (btn && !btn.matches('.nlsb-venue-scale, .nlsb-gift-item, .nlsb-watch-over-btn')) menu.panel.hidePopover();
  });

  toolsHost.append(parts.voiceButton, parts.muteButton, voice.button, voice.panel, ...parts.tools, menu.button, menu.panel);

  const arrange = (/** @type {'wide' | 'mid' | 'narrow'} */ fit) => {
    if (seating.dataset.controls === fit) return;
    seating.dataset.controls = fit;
    const inMenu = fit === 'narrow' ? parts.windowMenuButtons : [];
    windowHost.replaceChildren(...parts.windowButtons.filter((b) => !inMenu.includes(b)));
    if (fit === 'wide') menu.button.before(...parts.tools);
    menu.panel.prepend(...(fit === 'wide' ? [] : parts.tools), ...inMenu);
  };

  /** 1行に入らず下へ折り返した数字(帯は1行ぶんの高さなので見えない)。 @type {HTMLElement[]} */
  let wrapped = [];
  const listHiddenNumbers = () => {
    const text = wrapped.map((c) => c.textContent).join('|');
    if (numbers.dataset.text === text) return;
    numbers.dataset.text = text;
    numbers.replaceChildren(...wrapped.flatMap((c) => {
      const label = doc.createElement('dt');
      label.textContent = c.querySelector('.nlsb-stat__label')?.textContent || '';
      const value = doc.createElement('dd');
      setTextWithLoading(value, `${c.querySelector('.nlsb-stat__val')?.textContent || ''}${c.querySelector('.nlsb-stat__unit')?.textContent || ''}`);
      return [label, value];
    }));
  };

  const paint = () => {
    const { status, lag, gpuTip } = parts.voiceNotes;
    const label = venueVoiceNoteLabel({
      loading: status.classList.contains('is-loading'),
      error: status.classList.contains('is-error'),
      lag: lag.hidden ? '' : lag.querySelector('.nlsb-voice-lag__text')?.textContent || '',
      gpuTip: gpuTip.hidden ? '' : gpuTip.textContent || ''
    });
    if (voice.button.textContent !== label) voice.button.textContent = label;
    voice.button.hidden = !label;
    listHiddenNumbers();
    menu.button.hidden = seating.dataset.controls === 'wide' && !menuButtons.length && !numbers.childElementCount
      && !menu.panel.querySelector('.nlsb-vgrid-meta:not([hidden])') && parts.giftStrip?.style.display !== 'inline-flex';
  };

  // 幅と位置は、大きさが変わった知らせの中でだけ読む(ブラウザが配置を計算し終えた直後)。
  //   paint は吹き出しや席を書いた直後にも呼ばれるので、そこで読むと毎回会場全体の配置を計算し直させる
  //   (2026-12-24 計測: ニコ生の会場で 37秒のうち 3.9秒)。
  const sizes = new ResizeObserver(() => {
    if (seating.clientWidth) arrange(venueControlsFit(seating.clientWidth));
    const cells = /** @type {HTMLElement[]} */ ([...parts.statStrip.querySelectorAll('.nlsb-stat:not([hidden])')]);
    const top = Math.min(...cells.map((c) => c.offsetTop));
    wrapped = cells.filter((c) => c.offsetTop > top + c.offsetHeight / 2);
    paint();
  });
  const watchSizes = () => {
    sizes.disconnect();
    for (const el of [seating, parts.statStrip, ...parts.statStrip.children]) sizes.observe(el);
  };
  new MutationObserver(watchSizes).observe(parts.statStrip, { childList: true });
  watchSizes();

  return {
    windowHost,
    toolsHost,
    paint
  };
}

/** 会場の style に足す。 */
export const VENUE_MENU_CSS = `
  .nlsb-window-buttons, .nlsb-tools {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .nlsb-window-buttons {
    gap: 4px;
    margin-left: auto;
  }
  .nlsb-window-buttons .nlsb-comeview-btn {
    min-height: 24px;
    padding: 2px 9px;
    border-color: transparent;
    border-radius: 6px;
  }
  .nlsb-window-buttons .nlsb-close-btn {
    margin-left: 4px;
    background: #e9eef5;
    color: #17202c;
  }
  .nlsb-window-buttons .nlsb-close-btn:hover { background: #fff; }
  .nlsb-tools .nlsb-comeview-btn { min-height: 32px; }
  .nlsb-tools .nlsb-voice-note-btn {
    min-height: 24px;
    padding: 2px 8px;
    border-color: transparent;
    background: #ffd88a;
    color: #3a2c08;
  }
  [data-controls='narrow'] .nl-mute-btn > span { display: none; }
  .nlsb-menu-btn { anchor-name: --nlsb-menu; }
  .nlsb-voice-note-btn { anchor-name: --nlsb-voice-note; }
  .nlsb-menu { position-anchor: --nlsb-menu; }
  .nlsb-voice-note { position-anchor: --nlsb-voice-note; }
  .nlsb-popup {
    inset: auto;
    right: anchor(right);
    bottom: calc(anchor(top) + 8px);
    position-try-fallbacks: flip-inline, flip-block;
    box-sizing: border-box;
    max-width: min(320px, 100vw - 24px);
    max-height: calc(100vh - 24px);
    overflow-y: auto;
    margin: 0;
    padding: 10px 12px;
    border: 1px solid rgb(255 255 255 / 20%);
    border-radius: 10px;
    background: #17202c;
    color: #e8eef6;
    font-size: 13px;
    line-height: 1.6;
    pointer-events: auto;
  }
  .nlsb-popup > .nlsb-comeview-btn {
    display: block;
    width: 100%;
    border-color: transparent;
    border-radius: 6px;
    background: transparent;
    font-size: 13px;
    text-align: left;
  }
  .nlsb-popup > .nlsb-comeview-btn:hover { background: rgb(255 255 255 / 12%); }
  .nlsb-popup .nlsb-gift-strip { max-width: 100%; }
  .nlsb-menu-stats {
    display: grid;
    grid-template-columns: auto auto;
    gap: 2px 16px;
    margin: 0;
    padding: 4px 11px;
  }
  .nlsb-menu-stats:empty { display: none; }
  .nlsb-menu-stats dt { color: rgb(255 255 255 / 70%); }
  .nlsb-menu-stats dd {
    margin: 0;
    font-weight: 700;
    text-align: right;
  }
  .nlsb-voice-note > :not([hidden]) { display: block; }
  .nlsb-voice-note > :empty { display: none; }
  /* 声が替わった説明が出ているときは、同じことを言う状態の1行を重ねない */
  .nlsb-voice-lag:not([hidden]) ~ .nlsb-voice-status { display: none; }
`;
