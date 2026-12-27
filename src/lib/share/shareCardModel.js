/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】みんなにシェアするカードに載せる中身(数字の選び方・応援者・投稿の文・リンク)
 * 【この箱に入らないもの】絵の描き方(shareCardDraw.js)・画面とボタン(extension/popup/wireShareCard.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】シェアの文とカードの中身はこのファイルのみ(全サービス・ライブ/動画/録画で同じ)
 */
import { buildXIntentUrl } from '../xIntentUrl.js';
import { trimToCodePoints } from '../liveRankingView.js';
import { FOLLOWER_NOUN } from '../platform/followerCountSample.js';
import { platformOfHostname } from '../platform/streamPlatform.js';

export const SHARE_CARD_HASHTAG = '追憶のきらめき';
export const SHARE_CARD_STATS_MAX = 6;
export const SHARE_CARD_SUPPORTERS_MAX = 5;

/** @typedef {{ label: string, value: string, unit: string }} ShareStat */
/** @typedef {{ place: number, name: string, count: string, faceSrc: string, faceKey: string }} ShareSupporter */
/**
 * @typedef {{
 *   tag: string, kind: 'live' | 'video', title: string, url: string, at: string,
 *   caster: { name: string, count: string, iconSrc: string },
 *   stats: ShareStat[], supporters: ShareSupporter[], supportersTitle: string
 * }} ShareCardModel
 */

const clean = (/** @type {unknown} */ v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** @type {Set<string>} */
const FOLLOWER_LABELS = new Set(Object.values(FOLLOWER_NOUN));

/**
 * 横の欄に出ている札から、カードに載せる数を選ぶ。まだ無い数(「—」・0)は載せない。
 * コメントの数は1つだけ: 公式の件数があればそれ、無ければこのPCで記録した件数。
 * @param {Array<{ label?: unknown, value?: unknown, unit?: unknown }>} cards 大きい札
 * @param {Array<{ label?: unknown, value?: unknown, unit?: unknown }>} chips 小さい札
 * @param {string} [casterCount] 配信者の名前の横に出すフォロワー数。あれば、同じ数の札は載せない
 * @returns {ShareStat[]}
 */
export function pickShareStats(cards, chips, casterCount = '') {
  const read = (/** @type {typeof cards} */ list) =>
    list
      .map((x) => ({ label: clean(x.label), value: clean(x.value), unit: clean(x.unit) }))
      .filter((x) => !casterCount || !FOLLOWER_LABELS.has(x.label))
      .filter((x) => x.label && /[1-9]/.test(x.value) && !/^(?:関連|記録の開始)/.test(x.label)); // 配信の様子ではない札
  const big = read(cards);
  const small = read(chips);
  const recorded = big.filter((x) => x.label === '記録').map((x) => ({ label: '記録したコメント', value: x.value, unit: '件' }));
  const official = small.filter((x) => /コメント$/.test(x.label)).map((x) => ({ ...x, unit: x.unit || '件' }));
  const comments = [...official, ...recorded].slice(0, 1);
  return [...big.filter((x) => x.label !== '記録'), ...comments, ...small.filter((x) => !/コメント$/.test(x.label))].slice(0, SHARE_CARD_STATS_MAX);
}

/**
 * 画像に入る分だけにしたカードの中身。絵と、画像を見ない人への説明の両方がこれを使う。
 * @param {ShareCardModel} m
 * @param {{ frame: boolean, names: boolean }} use 配信の画面・応援者の名前を載せるか
 * @returns {ShareCardModel}
 */
export function shareCardShown(m, use) {
  const supporters = use.names ? m.supporters : [];
  return { ...m, supporters, stats: use.frame && supporters.length ? m.stats.slice(0, 4) : m.stats };
}

/**
 * 画像を読むのに要る、画像置き場の許可だけを選ぶ。関係の無いサービスの許可は頼まない。
 * @param {string[]} srcs 読みたい画像の場所
 * @param {string[]} patterns manifest の optional_host_permissions(https://ホスト/* か https://*.ホスト/*)
 */
export function shareFaceOrigins(srcs, patterns) {
  const hosts = srcs.map((src) => new URL(src).host);
  return patterns.filter((pattern) => {
    const want = pattern.replace(/^https:\/\/(\*\.)?|\/\*$/g, '');
    return hosts.some((host) => host === want || (pattern.includes('://*.') && host.endsWith(`.${want}`)));
  });
}

/**
 * カードの右上の札。「YouTube ライブ」「Twitch 動画」。
 * @param {string} url
 * @param {'live' | 'video'} kind
 */
export function shareCardTag(url, kind) {
  const host = URL.canParse(url) ? new URL(url).hostname : '';
  if (/(^|\.)nicovideo\.jp$/.test(host)) return kind === 'video' ? 'ニコニコ動画' : 'ニコニコ生放送';
  const name = /(^|\.)youtube\.com$/.test(host) ? 'YouTube' : platformOfHostname(host)?.name || '';
  return `${name} ${kind === 'video' ? '動画' : 'ライブ'}`.trim();
}

/** 動画の番号や部屋の番号のように、無いとページが開けない ? の後ろ */
const NEEDED_QUERY = ['v', 'room_id'];

/**
 * みんなに渡すリンク。見ている人の手がかり(流入元・再生位置など)を外し、ページが開くのに要る所だけ残す。
 * @param {unknown} raw
 * @returns {string} https のページでなければ ''
 */
export function shareLinkOf(raw) {
  if (!URL.canParse(String(raw ?? ''))) return '';
  const u = new URL(String(raw));
  if (u.protocol !== 'https:') return '';
  const kept = NEEDED_QUERY.flatMap((k) => (u.searchParams.has(k) ? [`${k}=${encodeURIComponent(u.searchParams.get(k) || '')}`] : []));
  return `${u.origin}${u.pathname}${kept.length ? `?${kept.join('&')}` : ''}`;
}

/** 投稿の文の初めの形。数は投稿した後に古くなるので文には書かず、時刻つきのカードにだけ載せる。 @param {ShareCardModel} m */
export function shareCardText(m) {
  const title = trimToCodePoints(m.title, 60);
  const name = trimToCodePoints(m.caster.name, 24);
  return [title, name && `${name} の${m.kind === 'video' ? '動画' : '配信'}`].filter(Boolean).join('\n');
}

/** 画像の中身を文字で。画面を見ない人への説明で、試験もこれで中身を確かめる。 @param {ShareCardModel} m */
export function shareCardSpoken(m) {
  const stats = m.stats.map((s) => `${s.label} ${s.value}${s.unit}`);
  const people = m.supporters.map((p) => `${p.place}位 ${p.name} ${p.count}`);
  return [m.tag, m.caster.name, m.title, ...stats, ...people, `${m.at} 時点`].filter(Boolean).join('、');
}

/** @param {string} text @param {string} url */
export function shareCardXUrl(text, url) {
  return buildXIntentUrl({ text, url, hashtags: SHARE_CARD_HASHTAG });
}

/** 「2026/12/26 9:05」。 @param {Date} d */
export function shareCardTime(d) {
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
