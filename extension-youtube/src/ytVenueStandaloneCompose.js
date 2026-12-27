// ytVenueStandaloneCompose.js — 別窓の会場(yt-venue.html)のコメント入力欄オプション。
import { videoIdForPseudoLv } from './ytNicoShim.js';
import { venuePlatformOfLiveId } from '../../src/lib/platform/venuePagePlatform.js';
import { ytCommentSendReasonText } from '../../src/lib/youtube/ytCommentSendReason.js';
import { shouldShowStandaloneCompose, canPostStandaloneStreamKey } from '../../src/lib/venueStandaloneCompose.js';

/**
 * 別窓の会場(yt-venue.html)へ渡すコメント送信オプション。
 * OBS 用ウィンドウ・?nocompose=1・公式コメント欄の無い録画では空オブジェクトを返す。
 * @param {string} liveId 疑似 lv
 * @param {URLSearchParams} sp
 * @param {string} statPlatform
 */
export function ytVenueStandaloneComposeOptions(liveId, sp, statPlatform) {
  const explicitVid = String(sp.get('vid') || '').trim();
  if (!shouldShowStandaloneCompose(sp, window.name, explicitVid || videoIdForPseudoLv(liveId))) return {};
  const resolveStreamKey = async () => {
    if (explicitVid) return explicitVid;
    for (let i = 0; i < 20 && !videoIdForPseudoLv(liveId); i += 1) {
      await new Promise((r) => { setTimeout(r, 150); });
    }
    return videoIdForPseudoLv(liveId);
  };
  return {
    canPostComment: () => canPostStandaloneStreamKey(explicitVid || videoIdForPseudoLv(liveId)),
    /** @param {string} text */
    postComment: async (text) => {
      const key = await resolveStreamKey();
      if (!key) return { ok: false, reason: 'no-tab' };
      if (!canPostStandaloneStreamKey(key)) return { ok: false, reason: 'video-no-comment-box' };
      return chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text });
    },
    /** @param {string} reason @param {string} [note] */
    postReasonText: (reason, note) => ytCommentSendReasonText(reason, note, statPlatform || venuePlatformOfLiveId(liveId)),
  };
}
