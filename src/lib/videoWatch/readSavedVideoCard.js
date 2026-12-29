/** 動画別の保存済みカードを読む。共有の最新カードが別タブの動画でも件数を混ぜない。 */
import { videoRecordedCardKey } from './videoRecordedCard.js';
import { vodIdentityFromPageKey } from './vodWatchUrl.js';
import { videoCardWrapForKey } from '../youtube/ytVideoWatchCard.js';
/** @param {string} videoId @param {string} platform @param {any} runtime */
export async function readSavedVideoCard(videoId, platform, runtime) {
  // サービス名が無いと、鍵に / の入る Kick・ツイキャス・TikTok は保存した鍵と合わず、何も読めない
  const of = platform || vodIdentityFromPageKey(videoId)?.platform || '';
  const key = videoRecordedCardKey({ videoId, card: { videoId, platform: of, kind: 'video' } });
  if (!key) return null;
  try {
    const res = await runtime.sendMessage({ type: 'YT_READ_VIDEO_RECORDED_CARD', key });
    return res?.ok && res.wrap?.videoId === videoId ? res.wrap : null;
  } catch { return null; }
}

/**
 * この動画のカード。共有の置き場は「最後に書いたタブ」の1つだけなので、別のタブの動画に替わっていたら動画別の控えを読む。
 * (2026-12-29 本物の Instagram: 別のタブを開くと、会場の再生・いいね・コメントの数字の段が丸ごと消えた)
 * @param {any[]} wraps 共有の置き場のカード @param {string} videoId @param {any} runtime
 */
export async function readVideoCardOf(wraps, videoId, runtime) {
  return videoCardWrapForKey(wraps, videoId) || readSavedVideoCard(videoId, '', runtime);
}
