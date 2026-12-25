/**
 * 発言欄の右端のマイクボタン(会場と横の欄で同じ部品)。
 * りんくの顔とマイクを並べ、話して入力できることを見て分かるようにする。
 * 話した言葉を発言欄に入れるだけで、送信はしない。声は Chrome の音声認識で Google に送られるので、最初に1回そのことを見せる。
 */
import { closePopoverOnEscape } from '../lib/venueMenu.js';
import { KEY_VOICE_INPUT_OK } from '../lib/storageKeys.js';
import { installStyleOnce } from './installStyleOnce.js';
import { setMicListening } from './soundHush.js';

const MIC_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';

/** 拡張が新しい版に入れ替わったあと、開いたままのページで押したとき */
const STALE_TEXT = '拡張が新しくなりました。ページを読み込み直してから押してください。';

/**
 * @param {{
 *   field: HTMLElement,
 *   input: HTMLInputElement | HTMLTextAreaElement,
 *   faceUrl: string,
 *   showError: (text: string) => void,
 *   start: (on: { onText: (text: string) => void, onEnd: (error: string) => void }) => { stop: () => void }
 * }} parts field は input を包む箱(position: relative)
 * @returns {{ button: HTMLButtonElement | null, stop: () => void }}
 */
export function mountVoiceInput({ field, input, faceUrl, showError, start }) {
  if (!('webkitSpeechRecognition' in window)) return { button: null, stop() {} };
  const doc = field.ownerDocument;
  installStyleOnce(doc, 'nl-mic-style', VOICE_INPUT_CSS);
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'nl-mic-btn';
  button.setAttribute('translate', 'no');
  button.innerHTML = `${MIC_ICON}<span>話して入力</span>`;
  const face = doc.createElement('img');
  face.src = faceUrl;
  face.className = 'nl-mic-face';
  face.alt = '';
  button.prepend(face);
  const note = doc.createElement('span');
  note.className = 'nl-mic-note';
  note.textContent = '聞いています。話してください';
  const intro = doc.createElement('div');
  intro.className = 'nl-mic-intro';
  intro.popover = 'auto';
  intro.setAttribute('translate', 'no');
  intro.innerHTML = `<p>マイクに話した言葉が発言欄に入るよ。送信を押すまで配信には出ないよ。</p>
    <p>声は Chrome の音声認識を使うので Google に送られます。追憶のきらめきは音を保存しません。</p>
    <p class="nl-mic-intro__buttons"><button type="button" value="ok">話しはじめる</button><button type="button">やめる</button></p>`;
  intro.prepend(face.cloneNode());
  closePopoverOnEscape(intro);

  /** @type {{ stop: () => void } | null} */
  let session = null;
  let written = '';
  let asking = false;

  const paint = () => {
    field.classList.toggle('is-listening', !!session);
    button.setAttribute('aria-label', session ? '音声入力を止める' : 'マイクで音声入力');
    button.title = session ? '音声入力を止めます' : 'マイクで話して文字を入れます(送信はしません)';
  };
  const stop = () => {
    if (!session) return;
    const running = session;
    session = null;
    running.stop();
    setMicListening(false);
    paint();
  };
  const begin = () => {
    const base = input.value;
    const max = input.maxLength > 0 ? input.maxLength : Infinity;
    written = base;
    input.focus({ preventScroll: true });
    setMicListening(true);
    /** @type {{ stop: () => void }} */
    const mine = { stop() {} };
    session = mine;
    paint();
    mine.stop = start({
      onText(text) {
        if (session !== mine) return;
        written = `${base}${text}`.slice(0, max);
        input.value = written;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (written.length >= max) stop();
      },
      onEnd(error) {
        if (session !== mine) return;
        stop();
        if (error) showError(error);
      }
    }).stop;
  };

  button.addEventListener('click', async () => {
    if (session) {
      stop();
      return;
    }
    if (asking) return;
    asking = true;
    try {
      const bag = await chrome.storage.local.get(KEY_VOICE_INPUT_OK);
      if (bag[KEY_VOICE_INPUT_OK] === true) begin();
      else intro.showPopover();
    } catch {
      showError(STALE_TEXT);
    } finally {
      asking = false;
    }
  });
  intro.addEventListener('click', async (e) => {
    const choice = e.target instanceof HTMLButtonElement ? e.target : null;
    if (!choice) return;
    intro.hidePopover();
    if (choice.value !== 'ok') return;
    try {
      await chrome.storage.local.set({ [KEY_VOICE_INPUT_OK]: true });
      if (!session) begin();
    } catch {
      showError(STALE_TEXT);
    }
  });
  // 手で直したとき・送って欄が空になったときは、聞き取りの続きで上書きしない
  input.addEventListener('input', () => {
    if (input.value !== written) stop();
  });
  input.form?.addEventListener('submit', stop);
  window.addEventListener('pagehide', stop);

  field.classList.add('has-mic');
  field.append(button, note, intro);
  paint();
  return { button, stop };
}

const VOICE_INPUT_CSS = `
  .has-mic { container-type: inline-size; }
  .nl-mic-btn {
    position: absolute;
    right: 5px;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 3px;
    box-sizing: border-box;
    height: 30px;
    min-height: 0;
    padding: 0 7px 0 2px;
    border: 1px solid rgb(0 0 0 / 15%);
    border-radius: 15px;
    background: #eef6f1;
    color: #14532d;
    font-size: 12px;
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    pointer-events: auto;
    anchor-name: --nl-mic;
    & img {
      width: 26px;
      height: 26px;
      object-fit: contain;
    }
    & span { display: none; }
    &:hover { background: #dcefe3; }
    &:focus-visible { outline: 2px solid #1a6dd6; }
    .is-listening > & {
      background: #d92d20;
      color: #fff;
    }
  }
  .nl-mic-note {
    position: absolute;
    left: 14px;
    right: 116px;
    overflow: hidden;
    color: #b42318;
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    visibility: hidden;
    .is-listening > :placeholder-shown ~ & { visibility: visible; }
  }
  .is-listening > :placeholder-shown::placeholder { color: transparent; }
  .nl-mic-intro {
    inset: auto;
    right: anchor(right);
    bottom: calc(anchor(top) + 10px);
    position-anchor: --nl-mic;
    position-try-fallbacks: flip-block;
    box-sizing: border-box;
    width: min(360px, 100vw - 24px);
    margin: 0;
    padding: 12px 14px;
    border: 1px solid rgb(0 0 0 / 20%);
    border-radius: 10px;
    background: #fff;
    color: #1f2328;
    font-size: 13px;
    line-height: 1.6;
    text-align: left;
    pointer-events: auto;
    & img {
      float: left;
      width: 64px;
      height: 64px;
      margin: 0 10px 4px 0;
      object-fit: contain;
    }
    & p { margin: 0 0 8px; }
    & .nl-mic-intro__buttons {
      clear: both;
      display: flex;
      gap: 8px;
      margin: 4px 0 0;
    }
    & button {
      min-height: 36px;
      padding: 6px 14px;
      border: 1px solid rgb(0 0 0 / 25%);
      border-radius: 8px;
      background: #fff;
      color: #1f2328;
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    & button[value='ok'] {
      border-color: #047857;
      background: #047857;
      color: #fff;
    }
  }
  .has-mic > .nlsb-compose-input { padding-right: 116px; }
  .has-mic > .nlsb-compose-counter { right: 66px; }
  .has-mic > .nlsb-compose-status { padding-right: 66px; }
  .has-mic > #commentInput { padding-right: 78px; }
  .has-mic > .nl-comment-compose__counter { right: 80px; }
  .nlsb-compose-field > :is(.nl-mic-btn, .nl-mic-note) {
    top: 50%;
    transform: translateY(-50%);
  }
  .nl-comment-compose__field {
    & > .nl-mic-btn {
      top: 11px;
      right: 14px;
    }
    & > .nl-mic-note { top: 10px; }
  }
  /* 空の欄で幅が足りるときは、言葉でも伝える */
  @container (width >= 290px) {
    :not(.is-listening) > #commentInput:placeholder-shown ~ .nl-mic-btn > span { display: inline; }
    :not(.is-listening) > #commentInput:placeholder-shown ~ .nl-comment-compose__counter { right: 148px; }
  }
  @container (width >= 330px) {
    :not(.is-listening) > .nlsb-compose-input:placeholder-shown ~ .nl-mic-btn > span { display: inline; }
    :not(.is-listening) > .nlsb-compose-input:placeholder-shown ~ .nlsb-compose-counter { right: 134px; }
  }
  /* 狭い会場は、空のあいだ残り文字数より「ここから発言」を優先する */
  @container (width < 240px) {
    .nlsb-compose-input:placeholder-shown { padding-right: 66px; }
    .nlsb-compose-input:placeholder-shown ~ .nlsb-compose-counter { display: none; }
    .nl-mic-note { right: 66px; }
  }
`;
