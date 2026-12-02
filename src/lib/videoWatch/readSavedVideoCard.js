/** 動画別の保存済みカードを読む。共有の最新カードが別タブの動画でも件数を混ぜない。 */
import { videoRecordedCardKey } from './videoRecordedCard.js';
/** @param {string} videoId @param {string} platform @param {any} runtime */
export async function readSavedVideoCard(videoId, platform, runtime) {
  const key = videoRecordedCardKey({ videoId, card: { videoId, platform, kind: 'video' } });
  if (!key) return null;
  try {
    const res = await runtime.sendMessage({ type: 'YT_READ_VIDEO_RECORDED_CARD', key });
    return res?.ok && res.wrap?.videoId === videoId ? res.wrap : null;
  } catch { return null; }
}
