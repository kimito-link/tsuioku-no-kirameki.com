/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画・録画にコメントした人の、本人のページの住所を決めること(全サービス)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / サービスごとの住所の形(streamPlatform.js・ytChannelUrl.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】動画・録画の人の行き先はこのファイルだけで決める。人の一覧(viewerBehavior.js の buildViewerBehaviorBoard)と
 *   返信の1行(videoReplyAuthor.js)が呼ぶ。一覧を作る側が住所を渡し忘れても、席・応援者トップ・発言パネルのリンクは消えない
 *
 * 2026-12-25: 住所はカードを作るときだけ付けていたので、人が80人を超えて記録の箱から戻した一覧では、全員のリンクが消えていた。
 */
import { STREAM_PLATFORMS } from '../platform/streamPlatform.js';
import { isSafeForeignProfileUrl } from '../personDisplayResolver.js';
import { nicoUserPageUrl } from '../nicoUserPage.js';
import { buildYtChannelUrl } from '../youtube/ytChannelUrl.js';
import { vodHandleOfId } from './vodHandle.js';

/**
 * 録画の人のログイン名。id が数字だけの Twitch・TikTok はログイン名ではない(内部の番号)ので使わない。
 * @param {any} person
 * @param {string} id
 */
function vodLoginOf(person, id) {
  const known = String(person?.login || '').trim() || vodHandleOfId(id) || String(person?.handle || '').trim().replace(/^@/, '');
  if (known) return known;
  const own = /^(?:tw|tt):(\S+)$/.exec(id);
  return own && !/^\d+$/.test(own[1]) ? own[1] : '';
}

/**
 * @param {unknown} platform 'youtube' | 'niconico' | streamPlatform.js の id
 * @param {any} person 人の行(id・channelId・handle・login・channelUrl のうち、あるもの)
 * @returns {string} 行き先が分からない人は ''
 */
export function videoPersonPageUrl(platform, person) {
  const service = String(platform || '');
  const id = String(person?.id || '').trim();
  if (service === 'niconico') {
    const uid = String(person?.userId || id).trim();
    return /^\d+$/.test(uid) ? nicoUserPageUrl(uid) : '';
  }
  const own = String(person?.channelUrl || '').trim();
  if (isSafeForeignProfileUrl(own, service)) return own;
  if (service === 'youtube') {
    return buildYtChannelUrl(person?.channelId) || buildYtChannelUrl(id) || buildYtChannelUrl(person?.handle);
  }
  const p = /** @type {Record<string, any>} */ (STREAM_PLATFORMS)[service];
  if (!p) return '';
  const login = vodLoginOf(person, id);
  const url = p.personUrl ? p.personUrl(login, id.startsWith(p.personHead) ? id.slice(p.personHead.length) : '') : p.channelUrl(login);
  return isSafeForeignProfileUrl(url, service) ? url : '';
}
