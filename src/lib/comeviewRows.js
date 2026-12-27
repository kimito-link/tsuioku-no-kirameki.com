// comeviewRows.js
// v0.1.652: 独自コメビュ「KIRAMEKI Comment View」の表示行ロジック(純関数)。
//
// 設計(会議 wf_66d21f13-078 + ユーザー指摘): わんコメの「飲みやすさ=普段ずっと開いていられる
//   落ち着いた読みやすさ」をまず土台にする(弾幕/キャラ演出はその上に後から乗せる)。
//   切り離し可能な独立ウィンドウで、アイコン+名前+コメントが1行ずつゆったり流れる。
//
// このファイルは、生コメント行(IDBサマリ recent / tail の生フィールド)を表示用に正規化する純関数だけ。
// 同じコメントの写しを1行にまとめる決まりは storedCommentDedupeKey.js(コメビュは comeviewCanonicalRead.js から使う)。

import { copyPersonIdentityFields } from './influentialViewer.js';

/**
 * v0.1.671: 「匿名」「名無し」等の汎用プレースホルダ名。これは個人の名前ではないので、
 *   ユーザー識別キー(NG/名前付け)にも表示名の優先にも使わない(全匿名が1人扱いになる事故と、
 *   匿名番号が出ない事故の両方を防ぐ)。
 * @type {ReadonlySet<string>}
 */
export const GENERIC_ANON_NAMES = new Set(['匿名', '名無し', '名無しさん', '匿名さん']);

/**
 * 名前が汎用プレースホルダ(=個人を識別しない)かどうか。
 * @param {string|null|undefined} name
 * @returns {boolean}
 */
export function isGenericComeviewName(name) {
  return GENERIC_ANON_NAMES.has(String(name || '').trim());
}

/**
 * 生コメント行(IDBサマリ recent / tail / PopupCommentEntry いずれの形でも可)から
 * 表示に使う最小フィールドへ正規化する純関数。
 *
 * @param {Record<string, unknown>} raw
 * @returns {{ id: string, no: number|null, name: string, text: string, userId: string, avatar: string, selfPosted: boolean, capturedAt: number|null, ytChannelId?: string, channelId?: string, login?: string, ytKind?: string, ytPlatform?: string }|null}
 */
export function normalizeComeviewRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const r = /** @type {Record<string, unknown>} */ (raw);
  const text = String(r.text ?? '').trim();
  if (!text) return null;
  const noRaw = r.commentNo ?? r.no;
  const no = Number.isFinite(Number(noRaw)) ? Number(noRaw) : null;
  const capRaw = r.capturedAt;
  const capturedAt = Number.isFinite(Number(capRaw)) ? Number(capRaw) : null;
  // 一意キー: commentNo 優先、無ければ id、無ければ userId+text+capturedAt の合成。
  const id =
    no != null
      ? `no:${no}`
      : r.id
        ? `id:${String(r.id)}`
        : `c:${String(r.userId ?? '')}:${text}:${capturedAt ?? ''}`;
  /** @type {{ id: string, no: number|null, name: string, text: string, userId: string, avatar: string, selfPosted: boolean, capturedAt: number|null, ytChannelId?: string, channelId?: string, login?: string, ytKind?: string, ytPlatform?: string }} */
  const row = {
    id,
    no,
    name: String(r.name ?? r.nickname ?? '').trim(),
    text,
    userId: String(r.userId ?? '').trim(),
    avatar: String(r.avatar ?? r.avatarUrl ?? '').trim(),
    selfPosted: !!r.selfPosted,
    capturedAt
  };
  return copyPersonIdentityFields(row, r);
}
