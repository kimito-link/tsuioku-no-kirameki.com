/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】別窓の会場(yt-venue.html?lv=疑似lv)で、どの動画のカードを使うか決めること・元の動画のページの住所
 * 【この箱に入らないもの】fetch / storage / chrome.* / DOM / Observer / タイマー
 * 【書けるstorageキー】なし
 * 【正本宣言】別窓の会場の「疑似 lv → 動画のカード」の対応はこのファイル
 *
 * v0.1.2294: 別窓の会場は、視聴ページの中の会場(venue-inline-entry.js)と違って動画の席の材料(getVideoBoard)を
 *   受け取っていなかった。そのため YouTube の通常動画で、席が名前と顔だけになり、本文の吹き出しも気持ちの色も出なかった。
 *   別窓は ?lv=疑似lv しか知らないので、保存済みの動画のカードの鍵から同じ疑似 lv を作って照らし合わせる
 *   (疑似 lv の作り方は ytPseudoLv.js の1つだけ。記録のまとめを読み終わるのを待たない)。
 */
import { computePseudoLvForVideoId } from './ytPseudoLv.js';
import { isYoutubeVideoId } from './youtubeThumbnailUrl.js';
import { videoGridEmptyHint, VIDEO_GRID_EMPTY_HINT, VIDEO_GRID_EMPTY_HINT_LEGACY_SCROLL, VIDEO_GRID_EMPTY_HINT_SHORTS } from '../videoVenueGrid.js';

/**
 * 置き場の動画のカード(YouTube・録画/動画のサービス)から、疑似 lv が合うものを返す。
 * @param {readonly any[]} wraps 置き場の値の並び(無いものは null)
 * @param {string} lv 疑似 lv(lv9…)
 * @returns {any | null} { videoId, card, ... } か null
 */
export function videoCardWrapForPseudoLv(wraps, lv) {
  const want = String(lv || '').trim().toLowerCase();
  if (!want || !Array.isArray(wraps)) return null;
  for (const w of wraps) {
    if (!w || typeof w !== 'object') continue;
    const key = String(w.videoId || '').trim();
    if (key && computePseudoLvForVideoId(key) === want) return w;
  }
  return null;
}

/**
 * 動画のカードの席の材料(会場の venueVideoGrid が読む形)。動画でなければ null。
 * @param {any} wrap
 * @returns {any | null}
 */
export function videoBoardOfCardWrap(wrap) {
  const card = wrap && typeof wrap === 'object' ? wrap.card : null;
  return videoBoardFromWatchCard(card);
}

/**
 * 動画のカードから会場グリッド用のボードを作る。Shorts の空案内をボードに載せる。
 * @param {any} card
 * @returns {any | null}
 */
export function videoBoardFromWatchCard(card) {
  if (!card || card.kind !== 'video') return null;
  const behavior = card.behavior && card.behavior.contentKind === 'video' ? card.behavior : null;
  if (!behavior) return null;
  const sourceUrl = String(card.sourceUrl || '').trim();
  const storedHint = String(card.emptyHint || '').trim();
  const emptyHint = (storedHint === VIDEO_GRID_EMPTY_HINT_LEGACY_SCROLL ? VIDEO_GRID_EMPTY_HINT : storedHint) || videoGridEmptyHint({ sourceUrl, isShorts: card.isShorts === true });
  const isShorts = card.isShorts === true || emptyHint === VIDEO_GRID_EMPTY_HINT_SHORTS;
  // 通常動画は behavior をそのまま返す（別窓の同一性の回帰を守る）。Shorts だけ空案内を載せる。
  if (!isShorts && emptyHint === VIDEO_GRID_EMPTY_HINT) return behavior;
  return { ...behavior, sourceUrl, isShorts, emptyHint };
}

/**
 * YouTube の動画 id(11文字)なら、元の動画のページの住所。ほかのサービスの鍵(twvod: 等)は '' 。
 * @param {string} videoId
 * @returns {string}
 */
export function ytWatchUrlForVideoId(videoId) {
  const id = String(videoId || '').trim();
  // 形の判定は横の欄のサムネと同じ1つ(youtubeThumbnailUrl.js)。ニコ生 lv・ツイキャスの数字だけの id は YouTube にしない
  return isYoutubeVideoId(id) ? `https://www.youtube.com/watch?v=${id}` : '';
}

/**
 * 開いているタブのうち、その動画のページ(www/m の /watch?v=id・/live/id・/shorts/id)のもの。無ければ null。
 * @param {readonly any[]} tabs chrome.tabs.query の結果
 * @param {string} videoId
 * @returns {any | null}
 */
export function pickYtWatchTabForVideoId(tabs, videoId) {
  const id = String(videoId || '').trim();
  if (!ytWatchUrlForVideoId(id) || !Array.isArray(tabs)) return null;
  for (const t of tabs) {
    let u;
    try {
      u = new URL(String(t?.url || ''));
    } catch {
      continue;
    }
    if (!/^(?:www\.|m\.)?youtube\.com$/i.test(u.hostname)) continue;
    const pathId = (u.pathname.match(/^\/(?:live|shorts)\/([A-Za-z0-9_-]{11})/) || [])[1] || '';
    if ((u.pathname === '/watch' && u.searchParams.get('v') === id) || pathId === id) return t;
  }
  return null;
}
