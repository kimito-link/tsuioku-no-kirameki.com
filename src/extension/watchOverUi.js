// watchOverUi.js — 「見守り機能」(ON = ネガティブなコメントを出さない)の、使い始めに一度だけ聞く札と、会場のメニューの切り替え。
//   札は会場と横の欄が同じものを出す。
//   2026-12-24 りんく「スタート時に見守り機能ONにしますか？ってアナウンスだしてほしい」: 「はじめに」ページは入れた直後しか開かないので、使っている人は選べることに気づけなかった。
//   答えは設定そのもの(moodPrefs.js のキー)に入れる。値があれば選び終わった人なので、「はじめに」や詳細設定で選んだ人にも出ない。
import { KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from '../lib/moodPrefs.js';
import { KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';

const CSS = `
.nl-watch-over-choice{box-sizing:border-box;margin:0 0 8px;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:6px 12px;border:2px solid #ff8fb1;border-radius:12px;background:#fff;color:#2b2b38;font:13px/1.5 system-ui,sans-serif;text-align:left}
.nl-watch-over-choice[hidden]{display:none}
.nl-watch-over-choice p{flex:1 1 220px;margin:0}
.nl-watch-over-choice b{display:block;color:#d6336c}
.nl-watch-over-choice div{display:flex;flex-wrap:wrap;gap:8px}
.nl-watch-over-choice button{min-height:36px;padding:0 14px;border:2px solid #d6336c;border-radius:999px;background:#fff;color:#b02a5b;font:inherit;font-weight:700;cursor:pointer}
`;

/**
 * 出してよいか。記録の同意がまだの人には、先に同意の説明だけを見せる。
 * @param {Record<string, unknown>} bag 保存されている値
 */
export function shouldAskWatchOver(bag) {
  return typeof bag[KEY_MOOD_SHOW_NEGATIVE_COMMENTS] !== 'boolean' && bag[KEY_RECORDING_CONSENT] !== 'pending';
}

/** @param {any} storage @param {boolean} show */
async function save(storage, show) {
  try {
    await storage.local.set({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: show });
  } catch {
    // 拡張の更新後に残った古いページでは保存できない。札も切り替えも元のまま残る
  }
}

/**
 * @param {HTMLElement|null} box
 * @param {any} [storage]
 */
export function mountWatchOverChoice(box, storage = globalThis.chrome?.storage) {
  if (!box) return;
  box.hidden = true;
  const win = box.ownerDocument.defaultView;
  // OBS に映す会場では聞かない(配信に札が映る)
  if (!storage?.local || win?.name.includes('OBS') || win?.location.search.includes('obs=')) return;
  const make = (/** @type {string} */ tag, /** @type {string} */ text) => Object.assign(box.ownerDocument.createElement(tag), { textContent: text });
  const button = (/** @type {string} */ label, /** @type {boolean} */ show) => {
    const el = make('button', label);
    /** @type {HTMLButtonElement} */ (el).type = 'button';
    el.addEventListener('click', () => { void save(storage, show); });
    return el;
  };
  const text = make('p', '');
  text.append(make('b', '見守り機能をONにしますか？'), 'ONにすると、ネガティブなコメントを出さず、読み上げもしません。あとから会場の「メニュー」か「詳細設定」で変えられます。');
  const actions = make('div', '');
  actions.append(button('ONにする', false), button('OFFのまま', true));
  box.classList.add('nl-watch-over-choice');
  box.replaceChildren(make('style', CSS), text, actions);

  const keys = [KEY_MOOD_SHOW_NEGATIVE_COMMENTS, KEY_RECORDING_CONSENT];
  const paint = () => Promise.resolve(storage.local.get(keys)).then((bag) => { box.hidden = !shouldAskWatchOver(bag); }, () => {});
  storage.onChanged?.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
    if (area === 'local' && keys.some((k) => k in changes)) void paint();
  });
  void paint();
}

/**
 * 会場の「メニュー」に入れる切り替え。押すたびに ON と OFF が変わる。
 * @param {Document} doc
 * @param {any} [storage]
 */
export function createWatchOverButton(doc, storage = globalThis.chrome?.storage) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'nlsb-comeview-btn nlsb-watch-over-btn';
  button.title = 'ONにすると、ネガティブなコメントを画面に出さず、読み上げもしません。記録には残ります';
  let on = false;
  const paint = (/** @type {unknown} */ show) => {
    on = show === false;
    button.textContent = `見守り機能: ${on ? 'ON' : 'OFF'}`;
    button.disabled = false;
  };
  // 選んだ値を読むまでは ON とも OFF とも言わない
  button.textContent = '見守り機能';
  button.disabled = true;
  button.addEventListener('click', () => { void save(storage, on); });
  storage?.onChanged?.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
    if (area === 'local' && KEY_MOOD_SHOW_NEGATIVE_COMMENTS in changes) paint(changes[KEY_MOOD_SHOW_NEGATIVE_COMMENTS].newValue);
  });
  void Promise.resolve(storage?.local?.get(KEY_MOOD_SHOW_NEGATIVE_COMMENTS)).then((bag) => paint(bag?.[KEY_MOOD_SHOW_NEGATIVE_COMMENTS]), () => paint(undefined));
  return button;
}

/**
 * 「はじめに」ページの2択。選んだ値を保存するので、あとで会場や横の欄が同じことを聞かない。選ばなければ、開いたときに聞かれる。
 * @param {HTMLFormElement} form name="watchOver"・value は on / off
 * @param {any} [storage]
 */
export function wireWatchOverRadios(form, storage = globalThis.chrome.storage) {
  const choice = /** @type {RadioNodeList} */ (form.elements.namedItem('watchOver'));
  const paint = (/** @type {unknown} */ show) => { if (typeof show === 'boolean') choice.value = show ? 'off' : 'on'; };
  form.addEventListener('change', () => { void save(storage, choice.value === 'off'); });
  storage.onChanged.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
    if (area === 'local' && KEY_MOOD_SHOW_NEGATIVE_COMMENTS in changes) paint(changes[KEY_MOOD_SHOW_NEGATIVE_COMMENTS].newValue);
  });
  storage.local.get(KEY_MOOD_SHOW_NEGATIVE_COMMENTS).then((/** @type {any} */ bag) => paint(bag[KEY_MOOD_SHOW_NEGATIVE_COMMENTS]), () => {});
}
