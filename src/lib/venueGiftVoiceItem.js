/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ニコ生の会場で、届いたギフト(NDGR のギフトの知らせ)を読み上げの1件にすること
 * 【この箱に入らないもの】storage / DOM / chrome.* / 読み上げの再生
 *
 * 2026-12-05 りんく「全部OK」: ニコ生の会場でもギフトのお知らせを声で読む(コメビュと同じ「ギフト、○○を贈りました。」・
 *   文は VoicePlayer.enqueue の kind:'gift')。それまで会場は効果音だけで、コメビュだけが読んでいた。
 *   - 開く前の古いギフトは読まない(届いてから VENUE_GIFT_VOICE_FRESH_MS 以内だけ)
 *   - YouTube 等の会場はギフトがコメントの行として届いて読まれるので、そちらでは作らない(二重に読まない)
 */

import { ageMsOf, toEpochMs } from './timeAuthority.js';

/** 届いてからこの時間までのギフトだけ読む(開いた瞬間に過去のギフトをまとめて読まない)。 */
export const VENUE_GIFT_VOICE_FRESH_MS = 20_000;

/**
 * @param {Record<string, any> | null | undefined} ev 保存されたギフトの知らせ(giftEventStore.js の StoredGiftEvent)
 * @param {{ key: string, liveId: string, now: number, otherPlatformBuild?: boolean }} ctx
 *   otherPlatformBuild: 省略時はビルドの印(YouTube 系だけ NL_YT_MERGED が定義される・scripts/youtube-build.mjs)で決める
 * @returns {Record<string, any> | null} 読み上げの1件。読まないなら null
 */
export function buildVenueGiftVoiceItem(ev, ctx) {
  // YouTube 系のビルドだけ esbuild の define で NL_YT_MERGED が入る(型の上では無い名前)
  // @ts-ignore
  const otherBuild = typeof ctx?.otherPlatformBuild === 'boolean' ? ctx.otherPlatformBuild : typeof NL_YT_MERGED !== 'undefined';
  if (!ev || typeof ev !== 'object' || otherBuild) return null;
  // 時点の読み方は timeAuthority に任せる(独自に解釈しない・timeAuthorityRegistry.test.js)
  const age = ageMsOf(ev.capturedAt, ctx.now);
  if (age == null || age > VENUE_GIFT_VOICE_FRESH_MS) return null;
  const at = toEpochMs(ev.capturedAt) || 0;
  const name = String(ev.itemName ?? '').trim();
  if (!name) return null;
  return {
    kind: 'gift',
    key: `gift:${String(ctx.key || '')}`,
    userId: String(ev.userId ?? '').trim(),
    nickname: String(ev.nickname ?? '').trim(),
    gift: { name, count: 1, message: String(ev.message ?? '').trim() },
    liveId: String(ctx.liveId || ''),
    receivedAt: at
  };
}
