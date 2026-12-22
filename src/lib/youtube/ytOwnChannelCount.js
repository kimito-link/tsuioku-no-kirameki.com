/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube のチャンネル情報のうち、聞いた本人の登録者数だけ
 * 【この箱に入らないもの】おすすめ欄・関連動画の人数、fetch、コメント本文
 * 【書けるstorageキー】なし
 * 【正本宣言】header の本人の欄だけ。数が無ければ null。
 *
 * ytOwnChannelCount.js — ページが使う browse 応答から、そのチャンネル自身の登録者数を読む。
 */

import { parseFollowerCountText } from '../platform/followerCountSample.js';

const UC_RE = /^UC[A-Za-z0-9_-]{22}$/;
const HANDLE_RE = /^@[^\s/?#]{1,100}$/;

/**
 * navigation/resolve_url に渡す本体。@ハンドルから本人の UC... を引く（動画コメント欄 DOM 向け）。
 * @param {unknown} handle
 * @param {unknown} clientVersion
 * @returns {{ context: { client: { clientName: string, clientVersion: string, hl: string, gl: string } }, url: string } | null}
 */
export function ytOwnChannelResolveBody(handle, clientVersion) {
  const raw = String(handle || '').trim();
  const h = raw.startsWith('@') ? raw : (raw ? `@${raw}` : '');
  const version = String(clientVersion || '').trim();
  if (!HANDLE_RE.test(h) || !version || version.length > 40) return null;
  return {
    context: { client: { clientName: 'WEB', clientVersion: version, hl: 'ja', gl: 'JP' } },
    url: `https://www.youtube.com/${encodeURIComponent(h).replace(/^%40/, '@')}`,
  };
}

/**
 * navigation/resolve_url 応答から本人の browseId (UC...) だけを取る。取れなければ ''。
 * @param {unknown} json
 * @returns {string}
 */
export function resolveBrowseIdFromYtResolveUrl(json) {
  if (!json || typeof json !== 'object') return '';
  const root = /** @type {Record<string, any>} */ (json);
  const id = String(root.endpoint?.browseEndpoint?.browseId || '').trim();
  return UC_RE.test(id) ? id : '';
}

/**
 * browse に渡す本体。チャンネル id だけ。コメントは入れない。
 * @param {unknown} browseId
 * @param {unknown} clientVersion
 * @returns {{ context: { client: { clientName: string, clientVersion: string, hl: string, gl: string } }, browseId: string } | null}
 */
export function ytOwnChannelBrowseBody(browseId, clientVersion) {
  const id = String(browseId || '').trim();
  const version = String(clientVersion || '').trim();
  if (!UC_RE.test(id) || !version || version.length > 40) return null;
  return {
    context: { client: { clientName: 'WEB', clientVersion: version, hl: 'ja', gl: 'JP' } },
    browseId: id,
  };
}

/**
 * browse 応答から、聞いたチャンネル自身の登録者数。おすすめや棚の数は見ない。
 * 新しいヘッダは externalId が本人のときだけ。古いヘッダは channelId が本人のときだけ。
 * @param {unknown} json
 * @param {unknown} browseId
 * @returns {number | null}
 */
export function ownChannelSubscriberCount(json, browseId) {
  const want = String(browseId || '').trim();
  if (!UC_RE.test(want) || !json || typeof json !== 'object') return null;
  const root = /** @type {Record<string, any>} */ (json);
  const external = root.metadata?.channelMetadataRenderer?.externalId;
  const header = root.header;
  if (!header || typeof header !== 'object') return null;
  // 新しいヘッダに本人の id は無い。metadata の externalId が聞いた人と一致するときだけ使う。
  const fromPage = external === want ? textsFromPageHeader(header.pageHeaderRenderer) : [];
  const fromC4 = textsFromC4Header(header.c4TabbedHeaderRenderer, want);
  for (const text of [...fromPage, ...fromC4]) {
    if (!/登録者|subscriber/i.test(text)) continue;
    const parsed = parseFollowerCountText(text);
    if (parsed && Number.isInteger(parsed.count) && parsed.count >= 0) return parsed.count;
  }
  return null;
}

/**
 * @param {unknown} pageHeader
 * @returns {string[]}
 */
function textsFromPageHeader(pageHeader) {
  const header = /** @type {any} */ (pageHeader);
  const rows = header?.content?.pageHeaderViewModel?.metadata?.contentMetadataViewModel?.metadataRows;
  if (!Array.isArray(rows)) return [];
  /** @type {string[]} */
  const out = [];
  for (const row of rows) {
    const parts = row?.metadataParts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      // 2026-12-22: 新しい並びは人のアイコン+「41.2万」で、動画数と文字がつながる(「41.2万164」)。
      // 「チャンネル登録者数 41.2万人、164 本の動画」と読める accessibilityLabel を先に見る。
      const label = part?.accessibilityLabel || part?.text?.accessibilityLabel || '';
      if (label) out.push(String(label));
      const text = part?.text?.content || part?.text?.simpleText || '';
      if (text) out.push(String(text));
    }
  }
  return out;
}

/**
 * 古い形のヘッダ。channelId が本人のときだけ。
 * @param {unknown} c4
 * @param {string} browseId
 * @returns {string[]}
 */
function textsFromC4Header(c4, browseId) {
  if (!c4 || typeof c4 !== 'object') return [];
  const row = /** @type {Record<string, any>} */ (c4);
  const id = String(row.channelId || row.navigationEndpoint?.browseEndpoint?.browseId || '');
  if (id !== browseId) return [];
  const sub = row.subscriberCountText;
  const text = sub?.simpleText || (Array.isArray(sub?.runs) ? sub.runs.map((/** @type {any} */ r) => r?.text || '').join('') : '');
  return text ? [String(text)] : [];
}
