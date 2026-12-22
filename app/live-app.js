/**
 * アプリの /live(app/live.html)の会場。応援ランキングの描画とコメントの受け取りは、先に読み込まれる
 *   live-ranking-entry.js(LP の /live/ と同じ束・公開名 TsuiokuLive)がする。
 *   アプリの中で放送の URL を貼って開いたとき(?lv=)は、PC の拡張が無くても使える会場をすぐ開き、
 *   コメントを受け取り始める。会場と、数字と順位のページ(このページ)は、どちらも右上のボタンで行き来する。
 *
 * @module live-app
 */
import { supporterRows } from '../src/lib/liveRankingView.js';
import { effectSoundKindForGiftTier } from '../src/lib/effectSoundPlayer.js';
import { createPhoneSoundPlayer } from './live-view-sound.js';
import { createPhoneVenue } from './live-view-venue.js';
import { mountWideLayout } from './live-view-wide.js';

/** @type {typeof import('../src/extension/live-ranking-entry.js')} */
const { directComments, watchPinnedLive } = /** @type {any} */ (globalThis).TsuiokuLive;

if (directComments) {
  const venue = createPhoneVenue();
  const sound = createPhoneSoundPlayer({ isOn: () => Boolean(directComments.voice?.isOn()) });
  mountWideLayout();
  const toVenue = /** @type {HTMLButtonElement} */ (document.getElementById('toVenue'));
  /** @type {HTMLElement} */ (toVenue.previousElementSibling).hidden = true;
  /** @type {HTMLElement} */ (document.getElementById('pageTitle')).textContent = '数字と順位';
  toVenue.hidden = false;
  toVenue.addEventListener('click', () => { directComments.voice?.wake(); venue.open(); });
  venue.setInfo({ closeLabel: '数字と順位', giftSound: (tier) => void sound.play(effectSoundKindForGiftTier(tier)) });
  watchPinnedLive((live, capturedAt) => {
    const { gift, ad } = supporterRows(live);
    venue.setInfo({ title: live.title });
    venue.onSupporters({ ad });
    directComments.onOfficialGifts(gift, capturedAt);
  });
  directComments.openVenue(venue);
  sound.wake();
  // 音を鳴らし始めるのにタップが要る端末・別のアプリから戻って止まったとき。
  document.addEventListener('pointerdown', () => { if (!sound.isReady()) sound.wake(); });
}
