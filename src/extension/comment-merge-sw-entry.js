// comment-merge-sw-entry.js — 自動バックアップ(background.js)が IDB の行と chrome.storage の行を重ねるときの決まり。
//   「同じコメント」の決め方を保存の正本(commentRecord.js buildDedupeKey)と POP(mergeCommentDbRowsWithLocal.js)と
//   同じにする。以前 background.js は手書きの写しを持っていて、番号の無い行を「人と vpos」で決める(2026-12-14)が
//   入らず、控えに同じ匿名コメントが2件入ったり、同じ秒の別のコメントが1件消えたりしていた。
//   background.js(直書きクラシック SW)は ES import できないので、IIFE バンドルにして importScripts で読む。
import { mergeCommentDbRowsWithLocal } from '../lib/mergeCommentDbRowsWithLocal.js';

globalThis.__nlsCommentMerge = { mergeCommentDbRowsWithLocal };
