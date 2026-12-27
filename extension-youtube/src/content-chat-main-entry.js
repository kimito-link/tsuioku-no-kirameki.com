// content-chat-main-entry.js — ページ自身の世界に入る束の入口。
// チャット欄の顔の印（content-chat-main.js）と、同時視聴者数（ytPageViewerReader.js）を同じ束にする。
import '../content-chat-main.js';
import { startYtPageViewerReader } from '../../src/lib/youtube/ytPageViewerReader.js';
import { installYtCommentPhotoTagger } from '../../src/lib/youtube/ytCommentPhotoTag.js';
import { installYtChatRemovalRelay } from '../../src/lib/youtube/ytChatRemoval.js';
import { installYtChatHiddenRowsRelay } from '../../src/lib/youtube/ytChatHiddenRows.js';

startYtPageViewerReader();
// v0.1.2247: 動画のコメント欄の、まだ読み込まれていない顔の URL を属性に写す(合図が来たときだけ・ytCommentPhotoTag.js)
installYtCommentPhotoTagger(typeof window !== 'undefined' ? window : null);
// チャット欄で行ごと取り除かれたコメント(モデレーターの削除・人ごとの削除)を YouTube 自身の知らせから読んで渡す(ytChatRemoval.js)
installYtChatRemovalRelay(typeof window !== 'undefined' ? window : null);
// タブが隠れて YouTube が行を足さない間のコメントを記録係へ渡す(ytChatHiddenRows.js)
if (typeof window !== 'undefined') installYtChatHiddenRowsRelay(window);
