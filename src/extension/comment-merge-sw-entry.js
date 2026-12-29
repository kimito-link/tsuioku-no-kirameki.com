// comment-merge-sw-entry.js — 自動バックアップ(background.js)が控えに入れる行の読み。
//   「同じコメント」の決め方を保存の正本(commentRecord.js buildDedupeKey)と POP(mergeCommentDbRowsWithLocal.js)と
//   同じにする。以前 background.js は手書きの写しを持っていて、番号の無い行を「人と vpos」で決める(2026-12-14)が
//   入らず、控えに同じ匿名コメントが2件入ったり、同じ秒の別のコメントが1件消えたりしていた。
//   background.js(直書きクラシック SW)は ES import できないので、IIFE バンドルにして importScripts で読む。
//   2026-12-28: 同じ番号の印付きの通信の行(ndgrUpgrade)を畳む決まり(foldNdgrUpgradeRows)も、POP の読みと同じ物を置いた。
//   2026-12-29: 控えの行の読み(チャンク+テール+IndexedDB+取り置き)ごと、POP の読みと同じ物(readAllCommentsForBackup・
//   中で mergeCommentDbRowsWithLocal と foldNdgrUpgradeRows を使う)を置く。テールとチャンクの末尾の重なりを畳み、取り置きも入れる。
import { readAllCommentsForBackup } from '../lib/readAllCommentsForLive.js';

globalThis.__nlsCommentMerge = { readAllCommentsForBackup };
