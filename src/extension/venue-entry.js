// venue-entry.js — 会場モード(standalone)のエントリ。venueBar をページに mount するだけの薄い起動点。
// v0.1.1580: 拡張プロセスの忙しさ台帳(文書別・ページを開かなくても犯人を名指しする)。import するだけで起動。
import '../lib/extDocBusyCensusBoot.js';
// 匿名の「匿名N」番号の台帳(放送ごと・登場順)を読む。import するだけで起動。
import './anonNumberClientBoot.js';
import { mountVenueStandalone } from './venueBar.js';
import { focusOrOpenWatchTab } from './venueWindowVideo.js';
import { postCommentToLiveTab } from './phonePostRelay.js';
import { watchUrlForLive } from '../lib/watchLink.js';
import { watchUrlMatchesBroadcastId } from '../lib/broadcastUrl.js';
import { KEY_CH_PROGRAM_ALIAS } from '../lib/storageKeys.js';
import { shouldShowStandaloneCompose, formatStandaloneNicoPostResult } from '../lib/venueStandaloneCompose.js';

function main() {
  const searchParams = new URLSearchParams(location.search);
  const liveId = searchParams.get('lv');
  if (liveId) {
    const allowCompose = shouldShowStandaloneCompose(searchParams, window.name);
    // ニコ生の公式の埋め込みは番組の案内カードだけで映像が無いので、枠は出さない
    mountVenueStandalone(liveId, {
      ...(allowCompose ? { postComment: async (/** @type {string} */ text) => formatStandaloneNicoPostResult(await postCommentToLiveTab(text, liveId)) } : {}),
      windowPage: {
        openWatch: async () => {
          const alias = (await chrome.storage.local.get(KEY_CH_PROGRAM_ALIAS))[KEY_CH_PROGRAM_ALIAS];
          await focusOrOpenWatchTab(watchUrlForLive(liveId) || '', (url) => watchUrlMatchesBroadcastId(url, liveId, alias, Date.now()));
        }
      }
    });
  }
}

main();
