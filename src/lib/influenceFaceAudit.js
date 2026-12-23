import { influenceKeysForPerson, readInfluenceCount } from './influentialViewer.js';

/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】「人数の控えがあるのに札が出ていない顔」を数える規則
 * 【この箱に入らないもの】DOM の走査・storage の読み(呼び出し側が渡す)
 *
 * 2026-12-23 TikTok 実配信で、控えに人数がある人の顔に札が無いこと(『カワ』など)を目でしか見つけられなかった。
 * 顔ごとにその人の人数の鍵を覚え(personTileDom.js)、控えと突き合わせて、場所ごとの抜けを数える。
 */

/** 顔の札として数える要素(レーン・タイル・会場の席)。 */
export const INFLUENCE_FACE_BADGE_SELECTOR = '.nl-influence-tag, .nlsb-influence-tag';

/**
 * 顔の人数の鍵の文字列(空白区切り)。行(entry を持つ)でも人そのものでもよい。
 * @param {unknown} person
 */
export function influenceFaceKeysValue(person) {
  const row = person && typeof person === 'object' ? /** @type {{ entry?: unknown }} */ (person) : null;
  const source = row && row.entry && typeof row.entry === 'object' ? row.entry : person;
  return influenceKeysForPerson(source).join(' ');
}

/**
 * @typedef {{ where: string, keys: string, hasBadge: boolean }} InfluenceFace
 * @typedef {{ faces: number, withCount: number, missing: number }} InfluenceFaceTally
 */

/**
 * 顔ごとに、控えに人数があるのに札が無いかを数える。
 * 人数が「無い」(null)と分かっている人・まだ読んでいない人は抜けに数えない。
 * @param {InfluenceFace[]} faces
 * @param {unknown} map nls_influence_v1 の中身
 * @param {number} now
 * @returns {{ faces: number, withCount: number, missing: number, byWhere: Record<string, InfluenceFaceTally>, missingKeys: string[] }}
 */
export function auditInfluenceFaces(faces, map, now) {
  /** @type {Record<string, InfluenceFaceTally>} */
  const byWhere = {};
  /** @type {string[]} */
  const missingKeys = [];
  let total = 0;
  let withCount = 0;
  let missing = 0;
  for (const face of Array.isArray(faces) ? faces : []) {
    if (!face) continue;
    const where = String(face.where || 'unknown');
    const tally = byWhere[where] || (byWhere[where] = { faces: 0, withCount: 0, missing: 0 });
    tally.faces += 1;
    total += 1;
    const keys = String(face.keys || '').split(/\s+/).filter(Boolean);
    const key = keys.find((k) => typeof readInfluenceCount(map, k, now) === 'number');
    if (!key) continue;
    tally.withCount += 1;
    withCount += 1;
    if (face.hasBadge) continue;
    tally.missing += 1;
    missing += 1;
    if (missingKeys.length < 20) missingKeys.push(key);
  }
  return { faces: total, withCount, missing, byWhere, missingKeys };
}
