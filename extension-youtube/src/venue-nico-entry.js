// venue-nico-entry.js — ニコ生版の会場モード(本物 venueBar.js の mountVenueStandalone)を YouTube の記録で動かす入口。
// comeview-nico-entry.js と同じ型: 先に ytNicoShim(データの入口の差し替え)、次にニコ生版の本物。
// ytVenueOverlayPrep: 視聴ページの上に重ねて開くとき(?vid=…&overlay=1)の下ごしらえ(会場を出すより先)。
// v0.1.2294: 起動はニコ生版の venue-entry.js と同じ(?lv= があれば出す)。違うのは、別窓でも通常動画・録画の
//   席の材料(本文の吹き出し・気持ちの色)と数字の帯の材料を渡すことだけ(ytVenueStandaloneSources.js)。
import './ytNicoShim.js';
import { YT_VENUE_OVERLAY } from './ytVenueOverlayPrep.js';
import '../../src/lib/extDocBusyCensusBoot.js';
import { mountVenueStandalone } from '../../src/extension/venueBar.js';
import { ytVenueStandaloneOptions } from './ytVenueStandaloneSources.js';
import { ytVenueStandaloneComposeOptions } from './ytVenueStandaloneCompose.js';
import { ytVenueWindowPage } from './ytVenueWindowPage.js';
import { venueStandalonePlatform } from '../../src/lib/platform/venuePagePlatform.js';

const sp = new URLSearchParams(location.search);
const liveId = sp.get('lv');
if (liveId) {
  const statPlatform = venueStandalonePlatform(sp);
  // 視聴ページに重ねた会場では、真ん中の場所にページの本物のプレーヤーが映る
  mountVenueStandalone(liveId, { ...ytVenueStandaloneOptions(liveId), ...(statPlatform ? { statPlatform } : {}), ...ytVenueStandaloneComposeOptions(liveId, sp, statPlatform), ...(YT_VENUE_OVERLAY ? {} : { windowPage: ytVenueWindowPage(liveId) }) });
}
