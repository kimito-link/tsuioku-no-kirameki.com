// igHomeVenueList.js — Instagram のホームの一覧で「🏟 会場モード」を押したら、いま画面に見えている投稿を開いて会場を始める(L1)。
//   一覧にはコメントが届いていないので、その場では会場を作れない。ページのリンクを押すだけで、拡張から Instagram へは取りに行かない。
import { igPostLinkInView, isIgHomeUrl } from '../lib/instagram/igHomePost.js';
import { parseInstagramPostFromUrl } from '../lib/videoWatch/vodWatchUrl.js';

/** 押して開いた投稿。ページごと読み込み直しても、開いた先で会場を始められるように残す */
const OPENED_KEY = 'nlsb-ig-opened';
const MOVE_WAIT_MS = 1500;
const OPENED_TTL_MS = 20_000;

/** @type {import('./venueEntryBoot.js').VenueList} */
export const igHomeVenueList = {
  here: () => isIgHomeUrl(location.href),
  open: () => {
    const link = igPostLinkInView(document);
    if (!link) return false;
    const code = parseInstagramPostFromUrl(link.href)?.videoId;
    sessionStorage.setItem(OPENED_KEY, JSON.stringify({ code, at: Date.now() }));
    const { href } = link;
    link.click();
    // 控えが残っている=まだ投稿へ移っていない(開いてすぐホームへ戻った人を、もう一度投稿へ飛ばさない)
    setTimeout(() => { if (sessionStorage.getItem(OPENED_KEY) && isIgHomeUrl(location.href)) location.assign(href); }, MOVE_WAIT_MS);
    return true;
  },
  takeOpened: () => {
    const raw = sessionStorage.getItem(OPENED_KEY);
    if (!raw) return false;
    sessionStorage.removeItem(OPENED_KEY);
    const { code, at } = JSON.parse(raw);
    return code === parseInstagramPostFromUrl(location.href)?.videoId && Date.now() - at < OPENED_TTL_MS;
  },
  empty: '投稿が見えてから押してください',
};
