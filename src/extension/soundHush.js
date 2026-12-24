/**
 * 追憶の音を今すぐ止める(読み上げのミュートと、マイクで聞き取っているあいだの静けさ)。
 * 会場・横の欄・コメント一覧の全部がここを見る。どれか1つで押せば、開いている全部が止まる。
 */
import { setEffectSoundsHushed } from '../lib/effectSoundPlayer.js';
import { KEY_SOUND_MUTED, KEY_MIC_LISTENING_UNTIL } from '../lib/storageKeys.js';

/** 聞き取り中の印の寿命。タブが突然閉じても、この時間で読み上げが戻る */
const LISTENING_LEASE_MS = 8000;
const LISTENING_RENEW_MS = 3000;

/** undefined は、保存値をまだ読んでいない印。読む前に押されたり知らせが来たりしたら、そちらが新しい */
/** @type {{ muted: boolean | undefined, listeningUntil: number | undefined }} */
const state = { muted: undefined, listeningUntil: undefined };
/** @type {Set<(hush: { muted: boolean, quiet: boolean }) => void>} */
const watchers = new Set();
let started = false;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let expireTimer;
/** @type {ReturnType<typeof setInterval> | undefined} */
let renewTimer;

/** ほかの画面へ保存で知らせる。 @param {() => Promise<void>} write */
async function share(write) {
  try {
    await write();
  } catch { /* 拡張の入れ替え直後は書けない。この画面では効いている */ }
}

function current() {
  const muted = state.muted === true;
  return { muted, quiet: muted || (state.listeningUntil ?? 0) > Date.now() };
}

function apply() {
  clearTimeout(expireTimer);
  const left = (state.listeningUntil ?? 0) - Date.now();
  if (left > 0) expireTimer = setTimeout(apply, left + 50);
  const hush = current();
  setEffectSoundsHushed(hush.quiet);
  for (const fn of watchers) fn(hush);
}

function start() {
  if (started || !globalThis.chrome?.storage?.local) return;
  started = true;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(changes[KEY_SOUND_MUTED] || changes[KEY_MIC_LISTENING_UNTIL])) return;
    if (changes[KEY_SOUND_MUTED]) state.muted = changes[KEY_SOUND_MUTED].newValue === true;
    if (changes[KEY_MIC_LISTENING_UNTIL]) state.listeningUntil = Number(changes[KEY_MIC_LISTENING_UNTIL].newValue) || 0;
    apply();
  });
  Promise.resolve(chrome.storage.local.get([KEY_SOUND_MUTED, KEY_MIC_LISTENING_UNTIL])).then((bag) => {
    state.muted ??= bag?.[KEY_SOUND_MUTED] === true;
    state.listeningUntil ??= Number(bag?.[KEY_MIC_LISTENING_UNTIL]) || 0;
    apply();
  }).catch(() => { /* 拡張の入れ替え直後は読めない。音は今までどおり */ });
}

/** @param {(hush: { muted: boolean, quiet: boolean }) => void} fn 今の状態ですぐ1回呼び、変わるたびに呼ぶ */
export function watchSoundHush(fn) {
  start();
  watchers.add(fn);
  fn(current());
}

/** この画面はすぐ止め、ほかの画面へは保存で知らせる。 @param {boolean} on */
export function setSoundMuted(on) {
  if (state.muted === on) return;
  state.muted = on;
  apply();
  void share(() => chrome.storage.local.set({ [KEY_SOUND_MUTED]: on }));
}

/** マイクで聞き取っているあいだ、読み上げの声をマイクが拾わないように止める。 @param {boolean} on */
export function setMicListening(on) {
  clearInterval(renewTimer);
  const mark = () => {
    state.listeningUntil = on ? Date.now() + LISTENING_LEASE_MS : 0;
    apply();
    void share(() => chrome.storage.local.set({ [KEY_MIC_LISTENING_UNTIL]: state.listeningUntil }));
  };
  mark();
  if (on) renewTimer = setInterval(mark, LISTENING_RENEW_MS);
}
