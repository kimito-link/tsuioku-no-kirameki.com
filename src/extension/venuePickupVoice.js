/**
 * 会場の PICK UP を、声が鳴り始めたコメントへ切り替える配線。
 * 読み上げ ON のあいだは届いた順の選び直しを止め、再生開始(onAudible)と、
 * 同じ配信を読んでいるもう片方のページからの知らせで枠を変える。
 * 声が鳴らないとき(開いた直後の読まない3件・声が出せない・読み飛ばし)は、吹き出しに合わせて出す。
 */
import { KEY_VOICE_NOW_PLAYING } from '../lib/voiceKeys.js';
import { acceptVoiceNowPlaying, buildVoiceNowPlaying, spokenPickupPicked } from '../lib/venuePickupPlayback.js';

/** これだけ声が鳴っていなければ、声を待たずに吹き出しに合わせて枠を変える。 */
export const PICKUP_VOICE_SILENT_MS = 15_000;

/**
 * @param {{
 *   getLiveId: () => unknown,
 *   apply: (picked: { why: string, entry: any }) => void,
 *   resolveSpeaker?: (speech: any) => any,
 *   storage?: { local?: { set: (v: any) => any }, onChanged?: { addListener: (fn: any) => void } }|null,
 *   now?: () => number
 * }} deps
 */
export function createVenuePickupVoiceLink(deps) {
  const now = deps.now || (() => Date.now());
  let follows = false;
  /** 声を待ち始めた時刻(読み上げ ON・枠に出した・声が鳴った)。 */
  let waitFrom = 0;
  let heard = false;
  /** 最初の声を待つ間に出た、一番新しい吹き出しの発言。 @type {any} */
  let unspoken = null;
  let unspokenTimer = false;
  const waitFirstVoice = () => { waitFrom = now(); heard = false; unspoken = null; };
  /** @param {any} speech */
  const render = (speech) => {
    let row = speech;
    if (!row?.speaker && typeof deps.resolveSpeaker === 'function') {
      try { row = { ...speech, speaker: deps.resolveSpeaker(speech) }; } catch { row = speech; }
    }
    const picked = spokenPickupPicked(row);
    if (!picked) return;
    try { deps.apply(picked); } catch { /* 枠の失敗で読み上げを止めない */ }
  };
  /** 枠に出し、そこから次の声を待つ。 @param {any} speech */
  const show = (speech) => { waitFrom = now(); render(speech); };
  const storage = deps.storage || null;
  try {
    storage?.onChanged?.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
      if (area && area !== 'local') return;
      if (!follows) return;
      const next = changes && changes[KEY_VOICE_NOW_PLAYING];
      if (!next) return;
      const speech = acceptVoiceNowPlaying(next.newValue, deps.getLiveId(), now());
      if (speech) { heard = true; show(speech); }
    });
  } catch { /* 購読できなくても、このページの再生開始では枠を変える */ }
  return {
    follows: () => follows,
    /** 読み上げ ON なのに枠を声に任せられないか。空の枠はすぐ埋め、そこから声を待ち直す。 @param {boolean} empty 枠が空か */
    silent(empty) {
      if (!follows) return false;
      if (empty) { waitFirstVoice(); return true; }
      return now() - waitFrom > PICKUP_VOICE_SILENT_MS;
    },
    /** 声を待つ間に吹き出しが出た。最初の声が鳴らないままなら、待ち終わりに一番新しい発言を枠に出す。 @param {any} speech */
    noteBubble(speech) {
      if (!follows || heard) return;
      unspoken = speech;
      if (unspokenTimer) return;
      unspokenTimer = true;
      setTimeout(() => {
        unspokenTimer = false;
        if (follows && !heard && unspoken) render(unspoken);
      }, Math.max(0, waitFrom + PICKUP_VOICE_SILENT_MS - now()));
    },
    show,
    /** @param {boolean} wanted 読み上げボタンの ON/OFF */
    noteWanted(wanted) {
      if (wanted === true && !follows) waitFirstVoice();
      follows = wanted === true;
    },
    /** このページで声が鳴り始めた。枠をそのコメントにし、同じ配信のもう片方へも知らせる。 */
    onSpoken(/** @type {any} */ speech) {
      if (!follows) return;
      heard = true;
      show(speech);
      publishVoiceNowPlaying(storage, speech, deps.getLiveId(), now);
    }
  };
}

/**
 * 声が鳴り始めたことを保存する(会場もコメビュもここを使う)。
 * @param {{ local?: { set: (v: any) => any } }|null|undefined} storage
 * @param {any} speech
 * @param {unknown} liveId
 * @param {() => number} [now]
 */
export function publishVoiceNowPlaying(storage, speech, liveId, now = () => Date.now()) {
  const rec = buildVoiceNowPlaying(speech, liveId, now());
  if (!rec || !storage?.local || typeof storage.local.set !== 'function') return;
  try {
    const r = storage.local.set({ [KEY_VOICE_NOW_PLAYING]: rec });
    if (r && typeof r.catch === 'function') r.catch(() => {});
  } catch { /* 保存できなくても、鳴っているページの枠は別途変わる */ }
}

// 2026-12-05 聞き分け: 会場の読み上げの部品の入口をここにまとめる(venueBar.js は行数の上限があり、import 行を増やさない)。
//   発言パネルの「この人の読み上げ ふつう/読まない/先に読む」。本体は venueVoicePerson.js。
export { venueVoicePersonHtml } from './venueVoicePerson.js';
