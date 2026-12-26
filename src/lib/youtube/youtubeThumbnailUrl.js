/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube の公式サムネ URL を「YouTube の正当な動画 ID のときだけ」作ること
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 他サービスのサムネ取得
 * 【書けるstorageキー】なし
 * 【正本宣言】横の欄・会場・マーケ画面が YouTube のサムネ URL（i.ytimg.com / img.youtube.com）を
 *   組み立てるときは、この関数だけを使う。他サービスの鍵や ID を渡しても住所は返さない（404 を起こさない）。
 *
 * なぜ 1 か所にするか(v0.1.2293):
 *   横の欄は配信のまとめをニコ生版の形に写すとき、サービスが分からないと YouTube のサムネ住所を作っていた。
 *   ツイキャスの録画の鍵(tcmov:…)やニコ動の sm / ニコ生の lv、Twitch / Kick の録画の鍵まで
 *   i.ytimg.com に投げ、見つからない画像（404）になっていた。
 */

/** YouTube の動画 ID（watch / ライブ / ショート共通の 11 文字） */
export const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * 他サービスと分かっているとき、YouTube のサムネは作らない。
 * いま使う 10 サービスに加え、今後足すサービス名が来ても YouTube 以外なら拒否する。
 * @param {string} platform
 */
function isKnownNonYoutubePlatform(platform) {
  const p = String(platform || '').trim().toLowerCase();
  if (!p || p === 'youtube' || p === 'all') return false;
  return true;
}

/**
 * 11 文字でも、他サービスの鍵の形なら YouTube の動画 ID として扱わない。
 * 例: ニコ生 lv345195632（ちょうど 11 文字）、ニコ動 sm123456789。
 * @param {string} id
 * @param {{ allowAllDigit?: boolean }} [opts] サービスが YouTube と明示されたときだけ、数字のみの 11 文字を許す
 * @returns {boolean}
 */
export function looksLikeNonYoutubeMediaKey(id, opts) {
  const s = String(id || '').trim();
  if (!s) return false;
  if (/^(sm|so|nm|lv)\d+$/i.test(s)) return true;
  if (/^(twvod|kkvod|tcmov|abep|ttvid|srpl|mxarc|mxoff|mxmov|wwarc|igpost|ytlive):/i.test(s)) return true;
  if (/^(tw|kk|sr|mx|tt|ab|ww|tc)\./i.test(s)) return true;
  // 数字だけの 11 文字は、ツイキャスの録画 ID などを YouTube と取り違えやすい。
  if (/^\d{11}$/.test(s) && !opts?.allowAllDigit) return true;
  return false;
}

/**
 * YouTube の動画 ID（11 文字）か。他サービスの鍵の形は除く。
 * @param {unknown} raw
 * @returns {boolean}
 */
export function isYoutubeVideoId(raw) {
  const id = String(raw || '').trim();
  return YOUTUBE_VIDEO_ID_RE.test(id) && !looksLikeNonYoutubeMediaKey(id);
}

/**
 * YouTube かつ正当な 11 文字の動画 ID のときだけ、公式のサムネ URL を返す。
 * それ以外（ツイキャス録画・ニコ動・ニコ生・Twitch / Kick 録画・他サービスの配信キー、空、仮キー）は ''。
 * 本物の YouTube 動画・ライブ・ショート（いずれも 11 文字 ID）では、これまでどおりの住所を返す。
 *
 * @param {unknown} videoId
 * @param {{ platform?: unknown } | null | undefined} [opts]
 * @returns {string} `https://i.ytimg.com/vi/<id>/hqdefault.jpg` または ''
 */
export function youtubeHqThumbnailUrl(videoId, opts) {
  const id = String(videoId || '').trim();
  const platform = String(opts?.platform ?? '').trim().toLowerCase();
  if (isKnownNonYoutubePlatform(platform)) return '';
  // 他サービスの鍵の形（ニコ生 lv・ニコ動 sm など）は、platform が誤って youtube でも作らない。
  if (looksLikeNonYoutubeMediaKey(id, { allowAllDigit: platform === 'youtube' })) return '';
  if (!YOUTUBE_VIDEO_ID_RE.test(id)) return '';
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}
