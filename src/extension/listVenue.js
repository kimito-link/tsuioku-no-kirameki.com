// listVenue.js — 一覧のページで「🏟 会場モード」を押したら、いま見えている1本を開いて会場を始める(L1・全サービス共通)。
//   一覧にはコメントが届いていないので、その場では会場を作れない。ページのリンクを押すだけで、拡張から取りには行かない。
import { igPostLinkInView, isIgHomeUrl } from '../lib/instagram/igHomePost.js';
import { isTopWithLive, topLiveId, topLiveInView } from '../lib/platform/topLiveLink.js';
import { parseInstagramPostFromUrl } from '../lib/videoWatch/vodWatchUrl.js';

/** 押して開いた1本。ページごと読み込み直しても、開いた先で会場を始められるように残す */
const OPENED_KEY = 'nlsb-list-opened';
const MOVE_WAIT_MS = 1500;
const OPENED_TTL_MS = 60_000;

/**
 * @param {{ here: () => boolean, find: () => { href: string, link: HTMLAnchorElement | null } | null, idOf: (href: string) => string | undefined, empty: string }} o
 *   find=いま見えている1本 / idOf=住所からその1本の番号
 * @returns {import('./venueEntryBoot.js').VenueList}
 */
function listVenue({ here, find, idOf, empty }) {
  let moveTimer = 0;
  let reloading = false;
  return {
    here,
    empty,
    open: () => {
      const found = find();
      if (!found) return false;
      const { href, link } = found;
      sessionStorage.setItem(OPENED_KEY, JSON.stringify({ id: idOf(href), at: Date.now() }));
      clearTimeout(moveTimer);
      if (!link) {
        location.assign(href);
        return true;
      }
      link.click();
      // 控えが残っている=まだ移っていない(開いてすぐ一覧へ戻った人を、もう一度飛ばさない)
      moveTimer = window.setTimeout(() => {
        if (!sessionStorage.getItem(OPENED_KEY) || !here()) return;
        reloading = true;
        location.assign(href);
      }, MOVE_WAIT_MS);
      return true;
    },
    takeOpened: () => {
      const raw = sessionStorage.getItem(OPENED_KEY);
      if (!raw) return false;
      // 読み込み直しを始めたあとにページの中の移動が追いつくことがある。控えは、読み込み直した先のページのために残す
      if (!reloading) sessionStorage.removeItem(OPENED_KEY);
      const { id, at } = JSON.parse(raw);
      return id === idOf(location.href) && Date.now() - at < OPENED_TTL_MS;
    },
  };
}

const igHome = listVenue({
  here: () => isIgHomeUrl(location.href),
  find: () => {
    const link = igPostLinkInView(document);
    return link && { href: link.href, link };
  },
  idOf: (href) => parseInstagramPostFromUrl(href)?.videoId,
  empty: '投稿が見えてから押してください',
});

const liveTop = listVenue({
  here: () => isTopWithLive(location.href),
  find: () => topLiveInView(document),
  idOf: topLiveId,
  empty: '配信が流れてから押してください',
});

/** このサイトの一覧。無いサイトでは here() がいつも false */
export const pageVenueList = location.hostname === 'www.instagram.com' ? igHome : liveTop;
