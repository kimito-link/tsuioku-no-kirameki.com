/**
 * アプリの /live(app/live.html)の会場。応援ランキングの描画とコメントの受け取りは、先に読み込まれる
 *   live-ranking-entry.js(LP の /live/ と同じ束・公開名 TsuiokuLive)がする。
 *   アプリの中で放送の URL を貼って開いたとき(?lv=)は、PC の拡張が無くても使える会場をすぐ開き、
 *   コメントを受け取り始める。会場を閉じるとランキングのページに戻る。
 *
 * @module live-app
 */
import { supporterRows } from '../src/lib/liveRankingView.js';
import { createPhoneVenue } from './live-view-venue.js';
import { mountWideLayout } from './live-view-wide.js';

/** @type {typeof import('../src/extension/live-ranking-entry.js')} */
const { directComments, watchPinnedLive } = /** @type {any} */ (globalThis).TsuiokuLive;

if (directComments) {
  const venue = createPhoneVenue();
  mountWideLayout();
  venue.onSupporters({ gift: null, ad: null });
  watchPinnedLive((live) => {
    venue.setInfo({ title: live.title });
    venue.onSupporters(supporterRows(live));
  });
  directComments.openVenue(venue);
}
