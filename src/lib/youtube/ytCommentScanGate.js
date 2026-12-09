/**
 * v0.1.2249: YouTube 動画のコメント欄の読み直し(既存の 5 秒ごとの sendMeta)を、変わっていないときは省く。
 *
 * - 新しいタイマー・見張り・通信は持たない。呼び出し側の既存の間隔の中で、1回ぶんの重い読み取り
 *   (ページの世界への顔の合図 + 投稿者 + コメント)を、前回と同じなら前回の結果で済ませるだけ。
 * - 省く条件: (1) 同じ動画で、タブが裏にある(document.hidden) (2) 同じ動画で、コメントの並びの印が前回と同じ。
 * - 印 = スレッド数 / 返信を含むコメント数 / コメント id の並び(lc= または comment-id) / 顔の img に src が入った数 / 本文(#content-text)が入った数。
 *   スクロールで新しいスレッドや返信が出る・顔が読み込まれる・本文が後から入る・並びが入れ替わると印が変わり、従来どおり読み直す。
 * - 投稿者はいるのに本文がまだ1件も無いときは、印が同じでも既存の 5 秒周期で読み直す(本文が遅れて入る・印に本文が無いとき)。
 *   ただし前回の空本文の読み取りから 5 秒未満なら省く(起動の 1.5 秒/4 秒や移動の 0.8 秒/2.5 秒で連続して重くしない)。
 * - 動画が変わったとき・まだ1回も読んでいないときは必ず読む。
 */

import { ytCommentDomMark } from './ytVideoWatchMeta.js';

/** 空本文の読み直しを省く間隔。新しいタイマーは持たない(前回の時刻を覚えるだけ)。 */
export const YT_EMPTY_TEXT_REREAD_GAP_MS = 5000;

/**
 * スレッド(なければコメント)から、画面の順のコメント id を集める。
 * @param {any} doc
 * @returns {string[]}
 */
export function ytCommentIdsInDomOrder(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return [];
  const threads = doc.querySelectorAll('ytd-comment-thread-renderer');
  const list = threads.length ? threads : doc.querySelectorAll('ytd-comment-view-model, ytd-comment-renderer, yt-comment-view-model');
  /** @type {string[]} */
  const ids = [];
  for (let i = 0; i < list.length; i += 1) {
    const el = list[i];
    if (!el || typeof el.querySelector !== 'function') {
      ids.push('');
      continue;
    }
    const a = el.querySelector('a[href*="lc="]');
    const href = String(a?.getAttribute?.('href') || '');
    const m = href.match(/[?&]lc=([^&#]+)/);
    if (m) {
      ids.push(m[1]);
      continue;
    }
    const idEl = el.querySelector('[comment-id], [data-comment-id]');
    ids.push(String(idEl?.getAttribute?.('comment-id') || idEl?.getAttribute?.('data-comment-id') || ''));
  }
  return ids;
}

/**
 * @param {any} doc
 * @returns {string}
 */
export function ytCommentScanSignature(doc) {
  try {
    if (!doc || typeof doc.querySelectorAll !== 'function') return '';
    const threads = doc.querySelectorAll('ytd-comment-thread-renderer');
    const all = doc.querySelectorAll('ytd-comment-view-model, ytd-comment-renderer, yt-comment-view-model');
    const ids = ytCommentIdsInDomOrder(doc).join(',');
    const withSrc = doc.querySelectorAll('ytd-comment-thread-renderer #author-thumbnail img[src]').length;
    // v0.1.2273: 本文は顔より後から入ることがある。#content-text に字が入った数を印に含め、入ったら既存の 5 秒周期で読み直す。
    let withText = 0;
    const texts = doc.querySelectorAll('#content-text');
    for (let i = 0; i < texts.length; i += 1) {
      if (String(texts[i].textContent || '').trim()) withText += 1;
    }
    return `${threads.length}|${all.length}|${ids}|${withSrc}|${withText}|${ytCommentDomMark(doc)}`;
  } catch {
    return '';
  }
}

/**
 * 前回の読み取りに投稿者はいるが、本文が1件も無いとき真。
 * @param {any} value
 * @returns {boolean}
 */
export function ytScanValueMissingCommentText(value) {
  const authors = value && Array.isArray(value.videoAuthors) ? value.videoAuthors : null;
  if (!authors || authors.length === 0) return false;
  const comments = value && Array.isArray(value.videoComments) ? value.videoComments : [];
  return !comments.some((/** @type {any} */ c) => String(c?.text || '').trim());
}

/**
 * @template T
 * @param {{ now?: () => number }} [opts]
 * @returns {{ read: (doc: any, videoId: string, readFn: () => T) => T, stats: { reads: number, skips: number } }}
 */
export function createYtCommentScanGate(opts = {}) {
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  /** @type {{ videoId: string, sig: string, value: T, emptyReadAt: number } | null} */
  let last = null;
  const stats = { reads: 0, skips: 0 };
  return {
    stats,
    read(doc, videoId, readFn) {
      const vid = String(videoId || '');
      if (last && vid && last.videoId === vid) {
        if (doc?.hidden === true) {
          stats.skips += 1;
          return last.value;
        }
        const sig = ytCommentScanSignature(doc);
        if (sig && sig === last.sig) {
          const missing = ytScanValueMissingCommentText(last.value);
          if (!missing) {
            stats.skips += 1;
            return last.value;
          }
          // 本文が空の読み直しは、前回の空読みから 5 秒未満なら省く
          if (last.emptyReadAt >= 0 && now() - last.emptyReadAt < YT_EMPTY_TEXT_REREAD_GAP_MS) {
            stats.skips += 1;
            return last.value;
          }
        }
      }
      const value = readFn();
      stats.reads += 1;
      const emptyReadAt = ytScanValueMissingCommentText(value) ? now() : -1;
      // 読んだ直後の印を覚える(合図で属性が付いたあとの状態)
      last = { videoId: vid, sig: ytCommentScanSignature(doc), value, emptyReadAt };
      return value;
    },
  };
}
