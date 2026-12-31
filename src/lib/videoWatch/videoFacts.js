/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画ページのカードに足す「動画の数字」(コメント総数・投稿日・長さ)の正規化と1行の HTML
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー
 * 【書けるstorageキー】なし
 * 【正本宣言】動画カードの「再生 ・ コメント ・ 投稿 ・ 長さ」の並びと書き方はこのファイル
 *
 * v0.1.2263(りんく 11-27「動画ページは動画の数字で」): ページが既に持っている値だけを使う(作らない・通信しない)。
 *   いいね(動画そのもの)は正確な数が読める YouTube・TikTok だけ。コメントへのいいねで代わりにしない。読めないサービスは出さない(0 にしない)。
 *   配信の開始時刻を投稿日に、経過を長さに使わない。
 */

import { JST_OFFSET_MS } from '../kouhaku/time.js';

/** @param {unknown} v @returns {number | null} */
export function videoMetricCount(v) {
  if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/**
 * ISO 8601 の長さ(PT1H2M3S)か秒数を秒にする。分からなければ null。
 * @param {unknown} v
 * @returns {number | null}
 */
export function videoLengthSeconds(v) {
  if (typeof v === 'number' || /^\d+$/.test(String(v ?? '').trim())) {
    const n = videoMetricCount(v);
    return n != null && n > 0 ? n : null;
  }
  const m = String(v ?? '').trim().match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!m || !(m[1] || m[2] || m[3] || m[4])) return null;
  const s = (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Math.floor(Number(m[4] || 0));
  return s > 0 ? s : null;
}

/** @param {number} sec */
function lengthText(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * 投稿日(YYYY-MM-DD か ISO の日時)を「2026/11/13」にする。読めなければ ''。日時に時差があれば、その日付のまま(ページの表示どおり)。
 * UTC(Z)の日時は日本時間の日付にする(そのままだと、日本の朝9時より前の投稿が1日前になる)。
 * @param {unknown} v
 */
export function videoPublishedText(v) {
  const s = String(v ?? '').trim();
  const utcMs = /T.*Z$/.test(s) ? Date.parse(s) : NaN;
  const m = (Number.isNaN(utcMs) ? s : new Date(utcMs + JST_OFFSET_MS).toISOString()).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}/${m[2]}/${m[3]}` : '';
}

/**
 * likes は動画そのもののいいね(正確な数: YouTube の player の likeCount・TikTok の diggCount だけ)。
 * v0.1.2287: 広告(ads)・アイテム(items)・お茶爆(teaBombs)も落とさずに残す(マーケHTML の動画の章まで届ける)。
 *   読めていなければ null(0 にしない)。
 * v0.1.2291: 横の欄の1行(videoFactsLineHtml)にも、読めた広告・アイテム・お茶爆を出す。
 * @param {{ commentTotal?: unknown, publishDate?: unknown, length?: unknown, likes?: unknown, hype?: unknown, hypeRank?: unknown, bookmarks?: unknown, mylist?: unknown, bookmarkCount?: unknown, gifts?: unknown, giftCount?: unknown, shares?: unknown, shareCount?: unknown, reposts?: unknown, fbComments?: unknown, supporters?: unknown, ads?: unknown, adCount?: unknown, items?: unknown, itemCount?: unknown, teaBombs?: unknown, mp?: unknown, moviePoint?: unknown, followers?: unknown, followerCount?: unknown, extras?: Record<string, unknown> }} src
 * @returns {{ likes: number | null, hype: number | null, hypeRank: number | null, bookmarks: number | null, gifts: number | null, shares: number | null, reposts: number | null, fbComments: number | null, supporters: number | null, ads: number | null, items: number | null, teaBombs: number | null, mp: number | null, followers: number | null, commentTotal: number | null, publishedText: string, lengthText: string }}
 */
export function normalizeVideoFacts(src) {
  const s = src && typeof src === 'object' ? src : {};
  const sec = videoLengthSeconds(s.length);
  const extras = s.extras && typeof s.extras === 'object' ? s.extras : {};
  return {
    likes: videoMetricCount(s.likes),
    hype: videoMetricCount(s.hype),
    // v0.1.2375: 公式のハイプ ランク(1 以上の順位だけ。0 や読めないときは null)
    hypeRank: (() => { const r = videoMetricCount(s.hypeRank); return r != null && r >= 1 ? r : null; })(),
    bookmarks: videoMetricCount(s.bookmarks ?? s.bookmarkCount ?? s.mylist),
    gifts: videoMetricCount(s.gifts ?? s.giftCount),
    shares: videoMetricCount(s.shares ?? s.shareCount ?? extras.shares),
    // Instagram: 再投稿と、公式のコメント数に入っているのにページでは読めない Facebook の分
    reposts: videoMetricCount(s.reposts),
    fbComments: videoMetricCount(s.fbComments),
    supporters: videoMetricCount(s.supporters ?? extras.supporters),
    ads: videoMetricCount(s.ads ?? s.adCount ?? extras.ads),
    items: videoMetricCount(s.items ?? s.itemCount ?? extras.items),
    teaBombs: videoMetricCount(s.teaBombs ?? extras.teaBombs ?? extras.ochabaku),
    mp: videoMetricCount(s.mp ?? s.moviePoint ?? extras.mp),
    followers: videoMetricCount(s.followers ?? s.followerCount ?? extras.followers),
    commentTotal: videoMetricCount(s.commentTotal),
    publishedText: videoPublishedText(s.publishDate),
    lengthText: sec != null ? lengthText(sec) : '',
  };
}

/**
 * 「コメント 2,506 件 ・ 投稿 2026/11/13 ・ 長さ 12:34」。どれも無ければ ''。
 * v0.1.2291: 読めた広告・アイテム・お茶爆も同じ1行に出す。単位は公式指標(OFFICIAL_METRIC_UNITS)に合わせ、pt は付けない。
 *   お茶爆はアイテムの内訳なので、アイテムもあるときは「うちお茶爆」、アイテムが無いときだけ「お茶爆」。
 *   読めていない項目(null / undefined)は出さない(0 件と混ぜない)。0 は読めた数として出す。
 * @param {{ likes?: number | null, hype?: number | null, bookmarks?: number | null, gifts?: number | null, ads?: number | null, shares?: number | null, reposts?: number | null, supporters?: number | null, items?: number | null, teaBombs?: number | null, commentTotal?: number | null, publishedText?: string, lengthText?: string } | null | undefined} facts
 * @param {string} [likesLabel] ページに書いてある呼び方
 * @returns {string} HTML(エスケープ済み)
 */
export function videoFactsLineHtml(facts, likesLabel = '高評価') {
  const f = facts || {};
  const parts = [];
  if (f.likes != null) parts.push(`${likesLabel} ${Number(f.likes).toLocaleString('ja-JP')}`);
  if (f.hype != null) parts.push(`ハイプポイント ${Number(f.hype).toLocaleString('ja-JP')}`);
  if (f.bookmarks != null) parts.push(`マイリスト ${Number(f.bookmarks).toLocaleString('ja-JP')}`);
  if (f.gifts != null) parts.push(`ギフト ${Number(f.gifts).toLocaleString('ja-JP')}`);
  // 表記は OFFICIAL_METRIC_UNITS.ads が空(件数)。ライブ帯の「広告 Npt」とは別(動画の公式の数)。
  // 呼び方は抽出ラベルと同じ「ニコニ広告」(OFFICIAL_METRIC_LABELS.ads の短い「広告」より具体的)。
  if (f.ads != null) parts.push(`ニコニ広告 ${Number(f.ads).toLocaleString('ja-JP')}`);
  if (f.shares != null) parts.push(`シェア ${Number(f.shares).toLocaleString('ja-JP')}`);
  if (f.reposts != null) parts.push(`再投稿 ${Number(f.reposts).toLocaleString('ja-JP')}`);
  if (f.supporters != null) parts.push(`サポーター ${Number(f.supporters).toLocaleString('ja-JP')}`);
  if (f.items != null) parts.push(`アイテム ${Number(f.items).toLocaleString('ja-JP')}`);
  if (f.teaBombs != null) parts.push(`${f.items != null ? 'うちお茶爆' : 'お茶爆'} ${Number(f.teaBombs).toLocaleString('ja-JP')}`);
  if (f.commentTotal != null) parts.push(`コメント ${Number(f.commentTotal).toLocaleString('ja-JP')} 件`);
  if (f.publishedText) parts.push(`投稿 ${f.publishedText}`);
  if (f.lengthText) parts.push(`長さ ${f.lengthText}`);
  if (!parts.length) return '';
  const esc = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<p class="nlsb-video-watch-card__facts">${parts.map(esc).join(' ・ ')}</p>`;
}
