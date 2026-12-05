// ytCommentFeedTabSignal.js — 「コメントを全部読む/続き/止める」の合図を、その動画を開いている YouTube のタブへ送る(v0.1.2308)。
// 【この箱に入るもの】タブを探して1通送ることだけ。別窓の会場(ytVenueStandaloneCommentFeed.js)と横の欄(viewerBehaviorBoardPaint.js)が同じ関数を使う。
// 【この箱に入らないもの】件数・状態(保存済みの動画のカードの commentFeed が正本)・通信(合図を受けた視聴ページが YouTube 自身の応答の続きを読む)。
// 別窓の会場・横の欄では ytNicoShim.js が tab.url をニコ生の形に写す。本当の住所は __ytUrl に残っている。
import { YT_COMMENT_FEED_TAB_MSG } from './ytCommentFeedStore.js';
import { youtubeVideoIdFromUrl } from './youtubeExportTabMatch.js';

/**
 * @param {any} c chrome
 * @param {string} videoId 11 文字の動画 id
 * @param {'more' | 'all' | 'stop'} mode
 * @returns {Promise<number>} 送ったタブの数
 */
export async function sendYtCommentFeedSignal(c, videoId, mode) {
  const vid = String(videoId || '');
  if (!/^[A-Za-z0-9_-]{11}$/.test(vid) || !['more', 'all', 'stop'].includes(mode)) return 0;
  if (!c?.tabs?.query || !c?.tabs?.sendMessage) return 0;
  let sent = 0;
  try {
    const tabs = await c.tabs.query({});
    for (const t of tabs || []) {
      if (!t || typeof t.id !== 'number') continue;
      let u;
      try {
        u = new URL(String(t.__ytUrl || t.url || ''));
      } catch {
        continue;
      }
      // /watch に加え /shorts/ と /live/、m.youtube.com も同じ動画 id のときだけ。別の動画や YouTube 以外には送らない
      const host = u.hostname.toLowerCase();
      if (host !== 'www.youtube.com' && host !== 'm.youtube.com') continue;
      if (youtubeVideoIdFromUrl(u.href) !== vid) continue;
      try {
        await c.tabs.sendMessage(t.id, { type: YT_COMMENT_FEED_TAB_MSG, detail: `${mode}:${vid}` }, { frameId: 0 });
        sent += 1;
      } catch {
        /* そのタブに届かなくても次のタブへ */
      }
    }
  } catch {
    /* 合図が送れなくても画面は止めない */
  }
  return sent;
}
