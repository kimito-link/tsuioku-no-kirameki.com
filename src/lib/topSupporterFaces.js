/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場の応援者トップの帯を描き直す決め手(順位・名前・アイコンの有無)と、一度分かったアイコンの控え
 * 【この箱に入らないもの】帯の DOM(venueBar.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】応援者トップの帯を描き直すかどうかはこのファイルのみ
 *
 * 帯は順位が動くまで描き直さないので、あとから届いたアイコンが席にだけ出て、帯は頭文字の丸のままだった(2026-12-24 Kick 実ページ)。
 * 番号から組み立てただけの URL(ニコ生以外の人では絵が無い)は、本人のアイコンが分かったことにしない。
 * アイコンが一瞬だけ取れなくなっても丸に戻さないよう、分かったアイコンは覚えておく。
 */

import { deriveAvatarUrlFromUid } from './deriveAvatarUrlFromUid.js';

/** @template {{ rank: number, sig?: string, participant?: any, likes?: number }} T */
export function createTopSupporterFaces() {
  /** @type {Map<string, string>} */
  const known = new Map();
  return {
    /**
     * @param {T[]} list
     * @returns {{ sig: string, list: T[] }} sig が前と同じなら描き直さない
     */
    resolve(list) {
      const out = list.map((x) => {
        const p = x.participant || {};
        const key = String(p.key || '');
        if (/^https?:/i.test(p.avatar || '') && p.avatar !== deriveAvatarUrlFromUid(p.userId)) {
          if (key) known.set(key, p.avatar);
          return x;
        }
        const avatar = known.get(key);
        return avatar ? { ...x, participant: { ...p, avatar } } : x;
      });
      return {
        sig: out.map((x) => `${x.rank}:${x.participant?.key || ''}:${x.participant?.name || ''}:${known.has(String(x.participant?.key || '')) ? 1 : 0}:${x.sig || ''}`).join('|'),
        list: out
      };
    },
    /** 配信が変わったら忘れる */
    reset() { known.clear(); }
  };
}
