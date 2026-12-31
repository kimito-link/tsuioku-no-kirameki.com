// ytVenueStandaloneSources.js — 別窓の会場(yt-venue.html?lv=疑似lv)へ渡す、動画の席の材料と数字の帯の材料。
// v0.1.2294: 視聴ページの中の会場(venue-inline-entry.js)は getVideoBoard / getStatCardsSource を渡していたが、
//   別窓の会場(venue-nico-entry.js → mountVenueStandalone)は何も渡していなかった。そのため YouTube の通常動画では
//   動画の席(本文の吹き出し・気持ちの色・空気の帯)が出ず、ライブ用の段に名前と顔だけが並んでいた。
//   読むのは保存済みの動画のカード(横の欄と同じ正本)だけ。新しい取得・タイマー・Observer・権限は無い。
//   ライブ(動画のカードが無い・種類が live)は、今までどおり視聴タブに数字を聞く(requestWatchSnapshotViaTabs)。
import { ytSummaryToNicoSnapshot } from './ytNicoShim.js';
import { VIDEO_WATCH_CARD_KEYS } from '../../src/lib/storageKeys.js';
import { requestWatchSnapshotViaTabs } from '../../src/lib/venueStatCardsSelf.js';
import { videoCardWrapForPseudoLv, videoBoardFromWatchCard } from '../../src/lib/youtube/ytVenueStandaloneVideo.js';
import { createVideoBoardArchiveHydrator, readVideoArchiveViaRuntime, countVideoArchiveViaRuntime } from '../../src/lib/videoWatch/videoBoardArchiveHydrate.js';
import { readPlatformEventBoards } from './ytVenueEventBoards.js';
import { createYtVenueStandaloneCommentFeed } from './ytVenueStandaloneCommentFeed.js';

/**
 * @param {string} lv 別窓の会場の ?lv=(疑似 lv)
 * @returns {{ getVideoBoard: () => Promise<any>, getStatCardsSource: () => Promise<any>, readEventBoards: typeof readPlatformEventBoards, videoCommentFeed: ReturnType<typeof createYtVenueStandaloneCommentFeed> }}
 */
export function ytVenueStandaloneOptions(lv) {
  const want = String(lv || '').trim().toLowerCase();
  // 動画のカードの置き場は「いま見ている動画」の1つだけ。別窓を開いたまま元のタブで別の動画へ移ると、
  //   この窓の動画のカードは置き場から消える。そのときは最後に読めたこの動画の席を出し続ける(席が空にならない)。
  //   覚えるのはこの窓のこの動画の分だけ(別の動画の席は出さない)。
  /** @type {any} */
  let lastBoard = null;
  const hydrate = createVideoBoardArchiveHydrator({ readArchive: readVideoArchiveViaRuntime(chrome), countArchive: countVideoArchiveViaRuntime(chrome) });
  /** この窓の動画のカード。共有の置き場が別のタブの動画に替わっていたら、動画別の控えを読む @param {any} bag */
  const cardOf = async (bag) => {
    const wrap = videoCardWrapForPseudoLv(VIDEO_WATCH_CARD_KEYS.map((k) => bag?.[k]), want);
    if (wrap) return wrap;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'YT_READ_VIDEO_RECORDED_CARD', key: `vrec:${want}` });
      return res?.ok ? videoCardWrapForPseudoLv([res.wrap], want) : null;
    } catch {
      return null;
    }
  };
  return {
    // v0.1.2304: 別窓でも「全 N 件のうち M 件」と「コメントを全部読む」を出す(視聴ページの中の会場と同じ行)
    videoCommentFeed: createYtVenueStandaloneCommentFeed(want),
    readEventBoards: readPlatformEventBoards,
    // 会場は種類が 'video' のときだけ呼ぶ(venueVideoGrid.js)。一度も合うカードが無ければ null=席は出さない
    getVideoBoard: async () => {
      const bag = await chrome.storage.local.get([...VIDEO_WATCH_CARD_KEYS]); // v0.1.2322: ニコ動のカードも
      // v0.1.2329: 81 人目からは記録の箱にある(横の欄と同じ箱から戻す・80 人で止めない)
      const wrap = await cardOf(bag);
      const board = await hydrate(wrap, videoBoardFromWatchCard);
      if (board) lastBoard = board;
      return board || lastBoard;
    },
    // 数字の帯: 動画のカードがあれば、視聴ページの中の会場と同じ形(ytSummaryToNicoSnapshot)。無ければ今までどおり視聴タブに聞く
    getStatCardsSource: async () => {
      const bag = await chrome.storage.local.get(['yt_stream_summaries', ...VIDEO_WATCH_CARD_KEYS]);
      const wrap = await cardOf(bag);
      const all = (bag && bag.yt_stream_summaries) || {};
      const vid = wrap ? String(wrap.videoId || '') : '';
      const sum = vid ? all[vid] : null;
      // ライブ・ライブの録画は動画の材料を使わない(視聴ページの中の会場と同じ決まり)
      if (!wrap || wrap.card?.kind !== 'video' || sum?.contentKind === 'live' || sum?.contentKind === 'live_replay' || sum?.isLive === true) {
        return requestWatchSnapshotViaTabs(chrome, want);
      }
      return { snapshot: ytSummaryToNicoSnapshot(sum || { contentKind: 'video', isLive: false }, vid, '', all, wrap) };
    },
  };
}
