/**
 * v0.1.1740: status.html?publisher=1 の「スマホへ声を送る係」の配線(本物の VOICEVOX・WebCodecs・chrome.storage・fetch)。
 *   判定と順番は src/lib/phoneVoiceSender.js。ここは部品を差し込むだけ。
 */
import { publishQuotaId } from '../lib/devicePublishCredentials.js';
import { createPhoneVoiceSender, readVoicePostReply } from '../lib/phoneVoiceSender.js';
import { encodeWavToOggOpus } from '../lib/phoneVoiceEncode.js';
import { listVoicevoxStyleIds, probeVoicevoxStreaming, synthesizeVoice } from '../lib/voicevoxClient.js';
import { KEY_VOICE_ASSIGNMENTS, KEY_VOICE_NARROW_MODE, KEY_VOICE_READ_NAME_ENABLED, KEY_VOICE_SKIP_SYMBOLS, KEY_VOICE_WEAK_PC } from '../lib/voiceKeys.js';
import { KEY_VOICE_PERSON_MODES, voicePersonModeMap } from '../lib/voicePersonMode.js';
import { prepareVoiceStyleIds } from '../lib/voiceNarrowing.js';
import { COMEVIEW_NG_STORAGE_KEY, voiceNgKeySet } from '../lib/voiceNgMute.js';
import { wireVoiceQualitySetting } from './voiceQualitySetting.js';

/**
 * @param {() => { creds: { mode: string, viewToken: string, headers: Record<string, string> }, ingestUrl: string }|null} getTarget
 *   送り先(送信のたびに最新の鍵と URL を返す)。null なら送らない。
 */
export function createPcPhoneVoice(getTarget) {
  wireVoiceQualitySetting(); // 2026-10-29: 会場・コメビュと同じ音質で作る
  return createPhoneVoiceSender({
    // v0.1.1796: 会場・コメビュと同じ声の組から選ぶ(全部の声を使うと VOICEVOX のメモリが最大14GB に膨らみ、
    //   スマホとPCで同じ人の声も変わっていた)。少しずつ受け取りに対応していればそれで受け取る(メモリ半分)。
    listStyleIds: async () => {
      const all = await listVoicevoxStyleIds();
      if (!all.length) return all;
      await probeVoicevoxStreaming().catch(() => false);
      return (await prepareVoiceStyleIds(all, {
        readSettings: async () => {
          const b = await chrome.storage.local.get([KEY_VOICE_NARROW_MODE, KEY_VOICE_WEAK_PC]);
          return { mode: b?.[KEY_VOICE_NARROW_MODE], weak: b?.[KEY_VOICE_WEAK_PC] };
        }
      })).styleIds;
    },
    loadSettings: async () => {
      const bag = await chrome.storage.local.get([KEY_VOICE_ASSIGNMENTS, KEY_VOICE_READ_NAME_ENABLED, COMEVIEW_NG_STORAGE_KEY, KEY_VOICE_PERSON_MODES, KEY_VOICE_SKIP_SYMBOLS]);
      return {
        assignments: bag?.[KEY_VOICE_ASSIGNMENTS],
        readName: bag?.[KEY_VOICE_READ_NAME_ENABLED] === true,
        ngKeys: voiceNgKeySet(bag?.[COMEVIEW_NG_STORAGE_KEY]),
        personModes: voicePersonModeMap(bag?.[KEY_VOICE_PERSON_MODES]),
        skipSymbols: bag?.[KEY_VOICE_SKIP_SYMBOLS]
      };
    },
    // stream を渡さないので必ず丸ごとの WAV(または null)が返る。
    synth: async (text, voice) => /** @type {ArrayBuffer|null} */ (await synthesizeVoice(text, voice)),
    encode: (wav) => encodeWavToOggOpus(wav),
    quotaId: () => publishQuotaId(getTarget()?.creds),
    post: async (clip) => {
      const t = getTarget();
      if (!t) return false;
      const body = t.creds.mode === 'shared' ? { ...clip, v: t.creds.viewToken } : clip;
      const res = await fetch(`${t.ingestUrl}?action=voice`, { method: 'POST', headers: t.creds.headers, body: JSON.stringify(body) });
      return readVoicePostReply({ status: res.status, json: res.ok ? null : await res.json().catch(() => /** @type {any} */ (null)) });
    }
  });
}
