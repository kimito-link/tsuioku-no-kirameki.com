/**
 * アプリの /live(app/live.html)の会場。応援ランキングの描画とコメントの受け取りは、先に読み込まれる
 *   live-ranking-entry.js(LP の /live/ と同じ束・公開名 TsuiokuLive)がする。
 *   アプリの中で放送の URL を貼って開いたとき(?lv=)は、PC の拡張が無くても使える会場をすぐ開き、
 *   コメントを受け取り始める。このページ(数字と順位)は、会場の中の数字の箱に入れる
 *   (分け方は拡張と同じ: 会場 = 応援者トップ・席・発言 / 数字の箱 = 数字・場の空気・公式の順位。src/lib/panelPresence.js)。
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
  const page = /** @type {HTMLElement} */ (document.querySelector('.wrap'));
  const topics = page.appendChild(document.createElement('div'));
  topics.className = 'topics';
  const text = (/** @type {string} */ sel) => page.querySelector(`.is-pinned ${sel}`)?.textContent || '—';
  venue.setInfo({
    onClose: () => { location.href = '/phone?change=1'; },
    giftSound: (tier) => void sound.play(effectSoundKindForGiftTier(tier)),
    numbers: {
      el: page,
      topics,
      summary: () => [['コメント', text('.stats > span:nth-of-type(2) b')], ['同接', text('.now b')], ['来場', text('.stats > span b')]]
    }
  });
  watchPinnedLive((live, capturedAt) => {
    const { gift, ad } = supporterRows(live);
    venue.setInfo({ title: live.title });
    venue.onSupporters({ ad });
    directComments.onOfficialGifts(gift, capturedAt);
  });
  directComments.openVenue(venue);
  sound.wake();
  // 音を鳴らし始めるのにタップが要る端末・別のアプリから戻って止まったとき。
  document.addEventListener('pointerdown', () => {
    if (!sound.isReady()) sound.wake();
    directComments.voice?.wake();
  });
}
