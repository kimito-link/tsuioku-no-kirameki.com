import { firstGrapheme, noteFaceName } from '../letterFace.js';
import { anonymousIdenticonDataUrl } from '../anonymousIdenticon.js';
import { faceOnErrorAttr } from '../faceOnError.js';
import { isSiteDefaultSilhouetteUrl } from '../avatarFallbackFromUrl.js';
import { isSafeForeignProfileUrl } from '../personDisplayResolver.js';
import { igProfileUrl } from '../instagram/igParse.js';
import { videoReplyDedupeKey } from './videoReplyTally.js';
import { influenceBadgeHtml, syncInfluenceBadge } from '../influenceBadge.js';
import { influenceFaceAttr } from '../personTileDom.js';

/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画・録画のコメントの「返信」の扱い: 返信した人の顔・名前・@ハンドル・確認済み・投稿者の1行と、
 *   親コメントへぶら下げるための返信の集め方
 * 【この箱に入らないもの】fetch / storage / DOM の読み取り / chrome.* / Observer / タイマー
 * 【書けるstorageキー】なし
 * 【正本宣言】返信の1行(誰が返したか)の出し方と、「返信だけの人は席を作らず親の下に出す」決まりはこのファイル。
 *   横の欄の会場(nicoVideoVenueHtml.js)・横の欄の人ごとの詳しく(videoCommentDetail.js)・会場の席(venueVideoGrid.js)が同じものを使う
 *
 * 2026-12-09(りんく「本人のサムネ・アカウント情報もいれてほしい」「返信の場合、最新順じゃなくてぶらさげるべき」「全体のバランスみて」):
 *   返信は親コメントの下にだけ出す。返信の行は YouTube のコメント欄と同じく、顔・名前(@ハンドル)・✓・投稿者の札を並べる。
 *   ページにある項目だけを出す(無い項目は出さない・作らない)。
 */

/** @param {unknown} s */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * @typedef {{ name: string, handle: string, avatarUrl: string, verified: boolean, artist: boolean, isCreator: boolean, href: string }} VideoReplyAuthor
 */

/**
 * 返信した人のアカウントの住所。サービスごとに安全な住所だけ(ライブの席と同じ isSafeForeignProfileUrl)。
 * @param {any} r
 * @param {string} platform
 */
function replyAuthorHref(r, platform) {
  if (platform === 'niconico') {
    const uid = String(r?.userId || r?.id || '').trim();
    return /^\d+$/.test(uid) ? `https://www.nicovideo.jp/user/${uid}` : '';
  }
  let url = String(r?.channelUrl || '').trim();
  if (!url && platform === 'youtube') {
    const uc = [r?.channelId, r?.id].map((x) => String(x || '').trim()).find((x) => /^UC[A-Za-z0-9_-]{22}$/.test(x));
    const handle = String(r?.handle || '').trim();
    if (uc) url = `https://www.youtube.com/channel/${uc}`;
    else if (/^@[^\s/?#]+$/.test(handle)) url = `https://www.youtube.com/${encodeURI(handle)}`;
  }
  if (!url && platform === 'instagram') url = igProfileUrl(r?.handle);
  return isSafeForeignProfileUrl(url, platform) ? url : '';
}

/**
 * 返信1件の「だれが」をそろえる。
 * @param {any} raw
 * @param {string} [platform]
 * @returns {VideoReplyAuthor}
 */
export function videoReplyAuthorOf(raw, platform = 'youtube') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const handleRaw = String(r.handle || '').trim();
  const handle = handleRaw ? (handleRaw.startsWith('@') ? handleRaw : `@${handleRaw}`) : '';
  const name = String(r.name || r.displayName || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const avatar = String(r.avatarUrl || r.iconUrl || '');
  return {
    name,
    handle: handle.slice(0, 80),
    avatarUrl: /^https:\/\//i.test(avatar) && !isSiteDefaultSilhouetteUrl(avatar) ? avatar : '',
    verified: r.verified === true,
    artist: r.artist === true,
    isCreator: r.isCreator === true || r.kind === 'creator',
    href: replyAuthorHref(r, platform),
  };
}

/**
 * 顔の絵が無い・読めないときに丸に出す頭文字(先頭の @ は外す)。
 * 2026-12-13: `slice(0, 1)` は絵文字(2つで1文字)の半分だけを残し、「🍓いちご」さんの顔が「�」に化けていた。
 *   文字の区切り(firstGrapheme)で最初の1文字を取る。空なら「?」。
 * @param {unknown} name
 * @returns {string}
 */
export function videoAuthorFaceInitial(name) {
  const t = String(name ?? '').trim().replace(/^@/, '').trim();
  return firstGrapheme(t) || '?';
}

/**
 * 動画の欄の顔の <img> の src と、読めなかったときの印。絵が無い人・読めない人は、席・段・コメビュと同じ頭文字の丸(letterFace.js)。
 * @param {string} avatarUrl
 * @param {unknown} personId チャンネル・利用者の ID(無ければ名前で決める)
 * @param {unknown} name
 * @returns {string} 属性の文字列
 */
export function videoFaceImgAttrs(avatarUrl, personId, name) {
  const key = String(personId || '').trim() || `name:${String(name || '').trim()}`;
  noteFaceName(key, name);
  const src = avatarUrl || anonymousIdenticonDataUrl(key);
  return `src="${esc(src)}" ${faceOnErrorAttr(src, key)}`;
}

/** @type {((person: any) => { label: string, gold?: boolean } | null) | null} */
let videoInfluenceOf = null;

/**
 * 動画の席・返信者の名前の横に出す影響力の人数を引く関数を渡す(人数の控えを持つ画面だけが渡す)。
 * @param {((person: any) => { label: string, gold?: boolean } | null) | null} fn
 */
export function setVideoInfluenceOf(fn) {
  videoInfluenceOf = typeof fn === 'function' ? fn : null;
}

/** @param {any} person */
function videoInfluenceMarkOf(person) {
  try { return videoInfluenceOf ? videoInfluenceOf(person) : null; } catch { return null; }
}

/**
 * @param {any} person
 * @returns {string} HTML(人数が無ければ空)
 */
export function videoInfluenceTagHtml(person) {
  return influenceBadgeHtml(videoInfluenceMarkOf(person), 'line');
}

/** 返信した人の行の顔の番号(data-nl-face)→ その人。人数が後から届いたときに札を付け直すのに使う */
const authorByFace = new Map();

/**
 * 返信した人の行(videoAuthorLineHtml)の札を、いまの人数に合わせる。行は作り直さない。
 * 2026-12-25 りんく「影響力の数字が今まで出ていなかったけど急に付いた」: 返信した人の札は行を描いた時にしか付かず、
 *   人数が後から届いても、動画の席が全部作り直されるまで出なかった(会社PC の計器で札なし 8)。
 * @param {ParentNode | null | undefined} root
 */
export function refreshVideoAuthorInfluence(root) {
  if (!root || typeof root.querySelectorAll !== 'function' || !videoInfluenceOf) return;
  for (const el of root.querySelectorAll('.nl-reply-author[data-nl-face]')) {
    const person = authorByFace.get(el.getAttribute('data-nl-face'));
    if (!person) continue;
    const name = el.querySelector('.nl-reply-author__name');
    const now = /** @type {HTMLElement | null} */ (el.querySelector(':scope > .nl-tl-influence'));
    syncInfluenceBadge(now, videoInfluenceMarkOf(person), 'line', (made) => {
      if (name) name.insertAdjacentElement('afterend', made);
      else el.appendChild(made);
    }, el.ownerDocument);
  }
}

/**
 * 返信した人の1行(顔・名前・@ハンドル・✓・投稿者)。名前が @ハンドルと同じなら @ハンドルを1回だけ出す。
 * 顔が読めない(404)ときは wireVideoLanePersonDetail / venueVideoGrid が頭文字の丸に差し替える。
 * @param {any} raw
 * @param {string} [platform]
 * @returns {string} HTML
 */
export function videoAuthorLineHtml(raw, platform = 'youtube') {
  const a = videoReplyAuthorOf(raw, platform);
  const label = a.name || a.handle.replace(/^@/, '') || '視聴者';
  const sameAsHandle = !!a.handle && label.replace(/^@/, '') === a.handle.replace(/^@/, '');
  const shown = sameAsHandle ? a.handle : label;
  const faceInner = `<img class="nl-reply-author__face" ${videoFaceImgAttrs(a.avatarUrl, raw?.channelId || raw?.id || a.handle, a.name || a.handle)} alt="" width="18" height="18" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  // 2026-12-19(りんく「会場モードみたいにそのアカウントにとべるように」): 顔も名前と同じ住所へ(席の顔と同じ)。
  //   名前のリンクと同じ行き先なので、キーボードで2回止まらないよう顔の方は tabindex="-1"
  const face = a.href
    ? `<a class="nl-reply-author__face-link" href="${esc(a.href)}" target="_blank" rel="noopener noreferrer" tabindex="-1">${faceInner}</a>`
    : faceInner;
  const nameHtml = a.href
    ? `<a class="nl-reply-author__name" href="${esc(a.href)}" target="_blank" rel="noopener noreferrer">${esc(shown)}</a>`
    : `<span class="nl-reply-author__name">${esc(shown)}</span>`;
  const faceAttr = influenceFaceAttr(raw);
  const faceId = (faceAttr.match(/"(\d+)"/) || [])[1];
  if (faceId) authorByFace.set(faceId, raw);
  return (
    `<span class="nl-reply-author${a.isCreator ? ' nl-reply-author--owner' : ''}"${faceAttr}>` +
    face +
    nameHtml +
    videoInfluenceTagHtml(raw) +
    (a.verified ? `<span class="nl-reply-author__mark" title="確認済み">✓</span>` : '') +
    (a.artist ? `<span class="nl-reply-author__mark" title="公式アーティスト">♪</span>` : '') +
    (a.handle && !sameAsHandle ? `<span class="nl-reply-author__handle">${esc(a.handle)}</span>` : '') +
    (a.isCreator ? `<span class="nl-reply-author__owner">投稿者</span>` : '') +
    `</span>`
  );
}

/** 返信の1行の見た目(横の欄・会場で同じ)。投稿者は YouTube と同じく名前を灰色の札にする。
 *  2026-12-10(りんく「このみずらさは」): 返信の文字色は明るい地の前提なので、返信の箱は必ず .nl-reply-surface で
 *  自分の明るい地を持つ(灰色の席は吹き出しが透明で、下の暗い欄に暗い文字が溶けていた)。地と文字色はここだけで決める。 */
export const VIDEO_REPLY_AUTHOR_CSS = `
.nl-tl-influence{display:inline-block;margin-left:6px;padding:0 4px;border-radius:3px;background:#3c4450;color:#f4f6f8;font-size:10px;font-weight:500;line-height:1.5;vertical-align:1px}
.nl-tl-influence.is-gold{background:#8a6410;color:#fff8e6;font-weight:700}
.nl-reply-surface{background:#eef4fb;color:#1f2937;border-radius:6px}
.nl-reply-surface .nl-reply-more{color:#475569}
.nl-reply-author{display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:100%;vertical-align:middle}
.nl-reply-author__face{flex:none;width:18px;height:18px;border-radius:50%;object-fit:cover;background:#cbd5e1;color:#334155;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;line-height:1}
.nl-reply-author__face-link{flex:none;display:inline-flex;border-radius:50%}
.nl-reply-author__name{font-weight:700;font-size:11px;color:#334155;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
a.nl-reply-author__name:hover{text-decoration:underline}
.nl-reply-author--owner .nl-reply-author__name{padding:0 6px;border-radius:99px;background:#606060;color:#fff}
.nl-reply-author__mark{flex:none;font-size:10px;color:#606060}
.nl-reply-author__handle{font-size:10px;color:#475569;white-space:nowrap}
.nl-reply-author__owner{flex:none;padding:0 4px;border-radius:4px;background:#dbeafe;color:#1e40af;font-size: 10px;font-weight:700}
`;

/**
 * 人(behavior.rows の1行)が、自分のコメントへ受けた返信を、古い順で1つの一覧にする。
 *   creatorReplies / viewerReplies(attachRepliesToPeople)と、コメントごとの replies(attachVideoCommentsToPeople)の両方を見る。
 *   記録の箱から戻した横の欄では片方しか無いことがある(2026-12-09 実画面: 「返信 1 件」だけで中身が空)。
 * @param {any} row
 * @returns {any[]}
 */
export function videoRepliesReceivedBy(row) {
  const fromComments = (Array.isArray(row?.comments) ? row.comments : [])
    .flatMap((/** @type {any} */ c) => (Array.isArray(c?.replies) ? c.replies : []));
  const all = [
    ...(Array.isArray(row?.creatorReplies) ? row.creatorReplies : []),
    ...(Array.isArray(row?.viewerReplies) ? row.viewerReplies : []),
    ...fromComments,
  ];
  /** @type {Map<string, any>} */
  const byKey = new Map();
  for (const r of all) {
    // 2026-12-22: 鍵は横の欄の札と同じ(videoReplyTally.js)。人ごとの返信は本文が 180 字で切れているので、長い返信も1件にまとまる
    const key = videoReplyDedupeKey(r);
    if (!key) continue;
    const prev = byKey.get(key);
    // 同じ返信が2か所から来たら、項目の多い方に足す(顔・@ハンドル・✓)
    byKey.set(key, prev ? { ...r, ...Object.fromEntries(Object.entries(prev).filter(([, v]) => v != null && v !== '' && v !== false)) } : r);
  }
  const list = [...byKey.values()];
  const at = (/** @type {any} */ r) => Number(r.at || r.postedAtMs) || 0;
  // 返信は会話なので古い順(YouTube のコメント欄と同じ)。時刻が分からないものは来た順のまま
  return list.map((r, i) => ({ r, i })).sort((x, y) => (at(x.r) && at(y.r) ? at(x.r) - at(y.r) : x.i - y.i)).map((x) => x.r);
}

/**
 * 書いたものが全部「親コメントにつながった返信」の人か。そういう人は会場・横の欄の席を作らず、親コメントの下に出す。
 *   親と子がつながるのは、返信の行に親の番号(parentId)と、読めた親の名前(replyTo・attachVideoCommentsToPeople が付ける)の両方があるときだけ
 *   (今は YouTube)。ニコ動の >>番号・Kick の「〇〇に返信」は親の行が分からないので、今までどおり自分の席に ↩ つきで出す。
 * @param {any} row
 */
export function isVideoReplyOnlyAuthor(row) {
  const comments = (Array.isArray(row?.comments) ? row.comments : []).filter((/** @type {any} */ c) => String(c?.text || '').trim());
  return comments.length > 0 && comments.every((/** @type {any} */ c) => String(c?.parentId || '').trim() && String(c?.replyTo || '').trim());
}
