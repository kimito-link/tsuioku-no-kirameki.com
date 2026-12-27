// voiceLagNotice.js — 読み上げが大きく遅れているときの一言(会場・コメビュ共通)。DOM も chrome API も触らない純関数。
//
// 背景(2026-10-22 りんく・計画書 P5「遅れの表示」):
//   ノートPCでは読み上げが数秒遅れても、画面には何も出ないので「壊れた」のか「遅れている」のか分からない。
//   遅れが大きいときだけ、何秒遅れているかと、どう追いつくかを一言出す。
//
// 文言の裏取り(AGENTS.md §12.7):
//   - 秒数 = P1 の計器そのもの(受信→キュー upstreamEmaMs + キュー→声が出る e2eAvgMs)。推定ではない。
//   - 「8秒以上待ったコメントは読まずに飛ばす」= voiceAgeGate.isVoiceItemStale の通常コメントの基準
//     (VOICE_STALE_MS_NORMAL・キュー投入から数える)。原因(PCが重い等)はここでは断定しない。
//
// GPU の一言(2026-10-28・りんくのPCでエンジンが CPU で動いていて遅かった実例):
//   エンジンが GPU を使える(/supported_devices)のに、声づくりが遅い(isWeakVoicePc=P1 計器)ときだけ添える。
//   「今 CPU で動いている」とは断定しない(それを返す API が無い)ので「〜ことがあります」と案内に留める。
//
// 方針: 4秒以上で出し、2.5秒未満に戻るか読み上げ待ちが空になったら消す(出たり消えたりを繰り返さない)。

import { VOICE_STALE_MS_NORMAL } from './voiceAgeGate.js';
import { isWeakVoicePc, VOICE_WEAK_PC_MIN_WARM_SAMPLES } from './voiceNarrowing.js';

/** これ以上遅れたら一言を出す(ms)。 */
export const VOICE_LAG_NOTICE_SHOW_MS = 4000;

/** 出したあと、これ未満に戻ったら消す(ms)。 */
export const VOICE_LAG_NOTICE_HIDE_MS = 2500;

/** 遅れの一言に添える GPU の案内(準備中を過ぎても遅いときだけ)。 */
export const VOICE_GPU_HINT_TEXT = 'ずっと遅いときは、VOICEVOX の「設定」→「オプション」→「エンジンモード」を GPU にすると速くなることがあります';

/**
 * GPU の案内(遅れの一言とは別に、遅いと分かっている間ずっと出す)。2026-11-01 りんく「UIUX に入れておいてほしい」:
 *   以前は遅れの一言(4秒以上遅れたときだけ)の末尾に付けていたので、長い一文に埋もれて見落とされた。
 *   場所は VOICEVOX 0.26 の画面で確認(メニュー「設定」→「オプション」→ 項目「エンジンモード」で CPU/GPU を選ぶ)。
 *   切り替えると VOICEVOX のエンジンが再起動する(その間は読み上げが止まる)ので、それも書く。
 */
export const VOICE_GPU_TIP_TEXT = '⚡ 読み上げを速くするには: VOICEVOX の「設定」→「オプション」→「エンジンモード」を「GPU」に(切り替えると VOICEVOX が再起動します)';

/**
 * 起動直後(声の準備中)の一言。2026-10-31 りんく「ユーザーが理解できるようにするべき」:
 *   VOICEVOX を起動した直後に「約4秒遅れています」とだけ出ても、壊れたのか一時的なのか分からない。
 *   裏取り: 初めて使う声は 1 回目の合成が遅い(レッツノート実測 初回7.7秒→2回目以降0.7秒・coldSynthMaxMs の計器)。
 *   2回目以降の合成(warmSynthSamples)が VOICE_WEAK_PC_MIN_WARM_SAMPLES 件そろうまでを「準備中」とみなす。
 *   何分で終わるかは声の数と PC で変わるので、時間は書かない。
 */
export const VOICE_WARMING_TEXT = 'VOICEVOX を起動した直後は、初めて使う声の準備で遅れます。続けて読むうちに速くなります';

/**
 * 2026-11-03: VOICEVOX が追いつかず、PC の声(Windows の声)で読んでいる間の一言(voiceLightFallback.js)。
 *   声が変わったのを「壊れた」と思わせないために、なぜ変わったか・いつ戻るかを書く。
 */
export const VOICE_LIGHT_ACTIVE_TEXT = 'VOICEVOX が追いつかないので、いまは PC の声で読んでいます。VOICEVOX が速くなったら自動で戻ります';

/**
 * 2026-12-05: VOICEVOX が見つからない(起動していない・入っていない)ので PC の声で読んでいる間の一言。
 *   初めて入れた人が「声が出た」まま、より良い声への道(VOICEVOX)と、起動すれば勝手に切り替わることを知れるように。
 *   裏取り: voicePlayer._connect が生存確認に失敗し、shouldFallbackToLightWhenEngineMissing が true のときだけ diag.engineMissingLight=true。
 */
export const VOICE_ENGINE_MISSING_LIGHT_TEXT = 'いまは PC の声で読んでいます';

/** 2026-12-27: PC の声が続けて鳴らなかった間(createLightVoiceHealth.silent)。休みながら試し直し、鳴れば上の一言に戻る。 */
export const VOICE_LIGHT_SILENT_TEXT = 'PC の声が鳴っていません。少し待って自動で試し直します';

/**
 * 2026-12-15: 上の一言の隣に出す、VOICEVOX の入手案内。
 *   出す条件は voicevoxGuide.js（engineMissingLight のあいだだけ。混雑の lightVoiceActive では出さない）。
 *   「8秒以内」の裏取り: voicePlayer.VOICE_ENGINE_RETRY_MS は 8000。見つからない間は
 *   _scheduleEngineRetry がその間隔で生存確認し、つながったら _setEngineMissing(false) で VOICEVOX の声へ戻る
 *   （コメビュの scheduleVoiceEngineRetry も同じ定数）。起動ボタンは置かない。
 *   2026-12-27: 隣の一言(VOICE_ENGINE_MISSING_LIGHT_TEXT)は今の声だけを言い、VOICEVOX の話はここだけに置く(同じ話を2回しない)。
 */
/* 2026-12-27 りんく「立ち上げるメリットがわかったほうがいい」。PC の声(入っている数種を高さだけ変える)との実際の違いだけを書く。 */
export const VOICEVOX_GUIDE_TEXT = 'VOICEVOX（無料）を起動すると自動で切り替わり、ずんだもんなど声の種類が増えます。人ごとに好きな声も選べます';
/** コメビュで、押した人にだけ上の説明を開く見出し(会場は「PCの声 ?」がその役)。VOICEVOX なしで使えるので勧めて見せない。 */
export const VOICEVOX_GUIDE_SUMMARY = 'VOICEVOX の声も使えます';
/** 入手先のリンク文言。飛び先は voicevoxGuide.VOICEVOX_OFFICIAL_URL だけ。 */
export const VOICEVOX_GUIDE_LINK_LABEL = '公式サイトから入手';
/** 一度押したら案内を出さない。 */
export const VOICEVOX_GUIDE_CLOSE_LABEL = '閉じる';

/**
 * 2026-11-09 りんく「この注意書きかいたほうがいい」: PC の声が Chrome に止められている間の一言。
 *   裏取り: speechSynthesis の失敗理由が 'not-allowed'(voiceLightSpeaker.lastError)のときだけ出す。
 *   Chrome は読み込み直したあと一度もクリックしていないページでは声を鳴らさない(自動再生の決まり)。
 *   りんくの PC で無音→配信ページを1回クリックで鳴り始めた(2026-11-09 16:5x JST)。
 */
export const VOICE_LIGHT_BLOCKED_TEXT = '🔈 PC の声で読み上げるには、この配信ページを1回クリックしてください(Chrome は読み込み直したあと、クリックするまで声を鳴らしません)';

/**
 * まだ声の準備中か(2回目以降の合成が十分に測れていない)。
 * @param {{ warmSynthSamples?: number, warmRtfSamples?: number }} diag
 */
export function isVoiceWarmingUp(diag) {
  const samples = Math.max(Number(diag?.warmSynthSamples) || 0, Number(diag?.warmRtfSamples) || 0);
  return samples < VOICE_WEAK_PC_MIN_WARM_SAMPLES;
}

/**
 * GPU の案内を添えるか。エンジンが GPU を使えると分かっていて、声づくりが遅いと測れたときだけ。
 * @param {Parameters<typeof isWeakVoicePc>[0] & { voiceOverloaded?: boolean }} diag
 * @param {boolean|null|undefined} gpuCapable probeVoicevoxGpuCapable の結果
 * @returns {boolean}
 */
export function shouldHintVoiceGpu(diag, gpuCapable) {
  // 2026-10-31: 時間切れが続いた「混雑中」(voiceEngineOverload.js)も遅い証拠。成功した合成が無いと
  //   isWeakVoicePc は測れないため、ここを見ないと一番遅いときに案内が出なかった。
  return gpuCapable === true && (isWeakVoicePc(diag) || diag?.voiceOverloaded === true);
}

/**
 * GPU の案内を出すか(出すなら文言・出さないなら空文字)。遅れの大きさには関係なく、遅いと測れている間ずっと出す。
 * @param {Parameters<typeof shouldHintVoiceGpu>[0]} diag
 * @param {boolean|null|undefined} gpuCapable
 * @returns {string}
 */
export function decideVoiceGpuTip(diag, gpuCapable) {
  // 起動直後(初めての声の準備)はどの PC でも遅いので出さない。ただし時間切れが続く混雑中は準備中でも出す。
  if (isVoiceWarmingUp(diag) && diag?.voiceOverloaded !== true) return '';
  return shouldHintVoiceGpu(diag, gpuCapable) ? VOICE_GPU_TIP_TEXT : '';
}

/**
 * @param {boolean} prevShown 直前に出していたか
 * @param {{ e2eAvgMs?: number, upstreamEmaMs?: number, queueNow?: number, warmSynthEmaMs?: number, warmSynthSamples?: number, coldSynthMaxMs?: number, voiceOverloaded?: boolean, lightVoiceActive?: boolean, lightVoiceBlocked?: boolean, lightVoiceSilent?: boolean, engineMissingLight?: boolean }} diag
 * @param {{ gpuCapable?: boolean|null }} [_opts] 2026-11-01 から GPU の案内は decideVoiceGpuTip へ移した(呼び出し側の互換のため受け取るだけ)
 * @returns {{ shown: boolean, lagMs: number, text: string }}
 */
export function decideVoiceLagNotice(prevShown, diag, _opts = {}) {
  // 2026-11-09: Chrome に止められて無音のときは、何をすれば鳴るかを最優先で出す(声の切り替えより先)。
  if (diag?.lightVoiceBlocked === true) return { shown: true, lagMs: -1, text: VOICE_LIGHT_BLOCKED_TEXT };
  // 2026-12-27: PC の声も鳴っていないのに「PC の声で読んでいます」と出さない。
  if (diag?.engineMissingLight === true && diag?.lightVoiceSilent === true) return { shown: true, lagMs: -1, text: VOICE_LIGHT_SILENT_TEXT };
  // 2026-12-05: VOICEVOX が居ないので PC の声で読んでいる(混雑とは理由が違うので文言を分ける)。
  if (diag?.engineMissingLight === true) return { shown: true, lagMs: -1, text: VOICE_ENGINE_MISSING_LIGHT_TEXT };
  // 2026-11-03: 軽い声で読んでいる間は、遅れではなく「声を切り替えた」ことを伝える(遅れの平均は VOICEVOX の頃の値)。
  if (diag?.lightVoiceActive === true) return { shown: true, lagMs: -1, text: VOICE_LIGHT_ACTIVE_TEXT };
  const e2e = Number(diag?.e2eAvgMs);
  const up = Number(diag?.upstreamEmaMs);
  const queueNow = Number(diag?.queueNow);
  if (!Number.isFinite(e2e) || e2e < 0) return { shown: false, lagMs: -1, text: '' };
  const lagMs = Math.round(e2e + (Number.isFinite(up) && up > 0 ? up : 0));
  // 待ちが空になった=もう追いついている。古い平均で出し続けない。
  // v0.1.1866: 前に出していなくても待ち0なら出さない(開き直した直後に古い平均だけで「約19秒遅れ」が出ていた・YouTube 版 0.1.102 で確認)。
  if (Number.isFinite(queueNow) && queueNow <= 0) return { shown: false, lagMs, text: '' };
  const shown = prevShown ? lagMs >= VOICE_LAG_NOTICE_HIDE_MS : lagMs >= VOICE_LAG_NOTICE_SHOW_MS;
  if (!shown) return { shown: false, lagMs, text: '' };
  const sec = Math.round(lagMs / 1000);
  const staleSec = Math.round(VOICE_STALE_MS_NORMAL / 1000);
  return {
    shown: true,
    lagMs,
    text: `読み上げが約${sec}秒遅れています。追いつくまで、${staleSec}秒より前のコメントは読まずに飛ばします`
      // GPU の案内は decideVoiceGpuTip で別の行に出す(2026-11-01)。ここに足すと二重になる。
      + (isVoiceWarmingUp(diag) && diag?.voiceOverloaded !== true
        ? `。${VOICE_WARMING_TEXT}`
        : '')
  };
}
