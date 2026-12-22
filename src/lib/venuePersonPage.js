/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場で人を押したときの行き先(その人のアカウントのページ)の決め方と、発言パネルの「チャンネルを開く」の HTML・見た目
 * 【この箱に入らないもの】DOM の読み書き・storage・サービスごとの URL の組み立て(streamPlatform.js・personDisplayResolver.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】会場の席・応援者トップ・PICK UP から開く発言パネルの行き先はこのファイルだけで決める
 *
 * 2026-12-23(りんく「会場モードのリスナーのアカウントからそのチャンネルにとべない」):
 *   席を押すと発言パネルだけが開き、行き先は見出しの名前の下線だけだった。動画では名前もリンクになっていなかった。
 *   数字だけの @ハンドルの人は、ニコニコの同じ番号の別人へ飛んでいた。
 */
import { escapeAttr } from './htmlEscape.js';
import { isNumericNicoUserId } from '../domain/user/identity.js';
import { nicoUserPageUrl } from './nicoUserPage.js';
import { getPersonDisplayResolver, isSafeForeignProfileUrl, resolvePersonDisplay } from './personDisplayResolver.js';

/** @param {string} platformId */
const isForeignScreen = (platformId) => (platformId ? platformId !== 'niconico' : getPersonDisplayResolver() !== null);

/**
 * 記録の行が自分で持っている住所(動画のコメントの人)。タイルを作るときに渡す。
 * ニコ生の画面は undefined(=数値 ID から作る今までの決まり)。ほかのサービスは住所か ''(数字だけの ID をニコニコの番号と読まない)。
 * @param {unknown} channelUrl
 * @param {string} [platformId]
 * @returns {string | undefined}
 */
export function venueRowPageUrl(channelUrl, platformId = '') {
  if (!isForeignScreen(platformId)) return undefined;
  const url = String(channelUrl || '').trim();
  return isSafeForeignProfileUrl(url, platformId || 'youtube') ? url : '';
}

/**
 * その人のアカウントのページ。無い人(匿名・ページの無いサービス)は ''。
 * @param {{ uid?: unknown, channelUrl?: unknown, platformId?: string }} who
 * @returns {string}
 */
export function venuePersonPageUrl(who) {
  const uid = String(who?.uid || '').trim();
  const known = resolvePersonDisplay(uid);
  if (known) return known.href;
  const own = venueRowPageUrl(who?.channelUrl, who?.platformId);
  if (own !== undefined) return own;
  return isNumericNicoUserId(uid) ? nicoUserPageUrl(uid) : '';
}

/** ページの呼び名(行き先のサービスの言い方) @param {string} href */
function pageWord(href) {
  const host = new URL(href).hostname;
  if (/(^|\.)nicovideo\.jp$/.test(host)) return 'ユーザーページ';
  return /(^|\.)(youtube\.com|twitch\.tv|kick\.com)$/.test(host) ? 'チャンネル' : 'プロフィール';
}

/**
 * 発言パネルの見出しに置く、その人のページを開くボタン。行き先が無い人には出さない。
 * @param {string} href venuePersonPageUrl の結果
 * @returns {string} HTML
 */
export function venuePersonPageLinkHtml(href) {
  return href ? `<a class="nlsb-person-page" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${pageWord(href)}を開く</a>` : '';
}

export const VENUE_PERSON_PAGE_CSS = `
  .nlsb-person-page {
    flex: none;
    display: inline-flex;
    align-items: center;
    min-height: 36px;
    box-sizing: border-box;
    padding: 2px 12px;
    border: 1px solid #93c5fd;
    border-radius: 8px;
    color: #dbeafe;
    font-size: 13px;
    font-weight: 700;
    text-decoration: none;
    white-space: nowrap;
  }
  .nlsb-person-page:hover { background: rgb(147 197 253 / 20%); }
  .nlsb-person-page:focus-visible { outline: 2px solid #8dc8ff; outline-offset: 2px; }
`;
