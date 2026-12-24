/**
 * 【層】L0 判定層(ブラウザI/Oは呼び出し側へ委譲)
 * 【この箱に入るもの】閉じた会場で音声へ渡すコメントの正規化
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* の直接操作
 * 【書けるstorageキー】なし
 * 【正本宣言】閉じた会場で音声へ渡すコメントの正規化 の判断根拠はこのファイルのみ
 */
import { toEpochMs } from './timeAuthority.js';

/** 閉会場の音声経路へ渡す1件。描画状態と無関係に broadcaster context を保持する。 */
/**
 * @param {Record<string, any>} speech
 * @param {{ receivedAt?: number, liveId?: string, broadcasterUid?: string }} context
 */
export function buildVenueHeadlessVoiceItem(speech, context) {
  return {
    kind: 'comment',
    userId: speech?.userId,
    nickname: speech?.name,
    key: speech?.key,
    text: typeof speech?.voiceText === 'string' ? speech.voiceText : speech?.text,
    receivedAt: toEpochMs(speech?.capturedAt) || toEpochMs(context?.receivedAt) || Date.now(),
    liveId: String(context?.liveId || ''),
    broadcasterUid: String(context?.broadcasterUid || ''),
    ...(speech?.notice === true ? { notice: true } : {})
  };
}

/**
 * 閉じた会場で声に回す発言を選ぶ。
 *   配信を開いた直後・ページの中で配信を移った直後のまとめ届き(primeBurst=pickNewVenueSpeech の primeEmit の直近3件)は
 *   開く前のコメントなので読まない。開いた会場(venueBubbleVoiceSync.js)と裏のタブ(createVenueHiddenSpeechBuffer)と同じ決まり。
 *   読む文字が空(絵文字だけ等で voiceText が '')の発言も外す。
 * @param {ReadonlyArray<Record<string, any>>|null|undefined} speeches
 * @param {{ primeBurst?: boolean }} opts
 * @returns {Array<Record<string, any>>}
 */
export function pickVenueHeadlessVoiceSpeeches(speeches, opts) {
  if (opts?.primeBurst === true || !Array.isArray(speeches)) return [];
  return speeches.filter((s) => s && typeof s === 'object' && !(typeof s.voiceText === 'string' && !s.voiceText.trim()));
}
