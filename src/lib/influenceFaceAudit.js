import { influenceKeysForPerson, readInfluenceCount } from './influentialViewer.js';

/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】「人数の控えがあるのに札が出ていない顔」を数える規則
 * 【この箱に入らないもの】DOM の走査・storage の読み(呼び出し側が渡す)
 *
 * 2026-12-23 TikTok 実配信で、控えに人数がある人の顔に札が無いこと(『カワ』など)を目でしか見つけられなかった。
 * 顔ごとにその人の人数の鍵を覚え(personTileDom.js)、控えと突き合わせて、場所ごとの抜けを数える。
 */

/** 顔の札として数える要素(influenceBadge.js の face・bubble・name・line の4種)。 */
export const INFLUENCE_FACE_BADGE_SELECTOR = '.nl-influence-tag, .nlsb-influence-tag, .nlsb-speech-count, .nl-tl-influence';

/**
 * 配信中の画面(横の欄・POP・会場・コメビュ)で、コメントした人の顔を描く画像の class。
 * ここにある顔は、札の部品を通して(noteInfluenceFace / influenceFaceAttr)描く。通っていない顔は計器の unregistered で赤になる。
 */
export const PERSON_FACE_IMG_CLASSES = Object.freeze([
  'nl-story-userlane-avatar', // 横の欄・会場の席・応援者トップ(personTileDom.js)
  'nl-top-support-rank__thumb', // 横の欄の応援順位
  'nl-ticker-latest__avatar', // 横の欄の最新コメント・部屋カード
  'nl-tl-row__avatar', 'nl-tl-gift__avatar', // コメビュの行
  'nl-reply-author__face', // 動画の返信した人
  'nlsb-nvv__face', // 動画の会場の席
  'nlsb-roster-avatar', // 会場の発言一覧の見出し
  'nlsb-pickup__face', // PICK UP
  'nlsb-hover-card__avatar', // 会場のホバーカード
  'nlsb-topbar-official-face', // 会場の公式ボード
  'cv-detail-avatar', // コメビュのその人の詳細
]);

/**
 * 人の顔ではない(キャラの絵・ギフトの絵・動画の絵)か、配信中の画面ではない(レポート・サイト)画像の class。
 * 新しい画像の class を足したら、PERSON_FACE_IMG_CLASSES かこちらのどちらかに入れる(influenceFaceAudit.test.js が見る)。
 */
export const NOT_PERSON_FACE_IMG_CLASSES = Object.freeze([
  // 配信者の顔(人数はカードの文字で出す)
  'nl-caster-banner__icon', 'nl-top-support-rank__caster-thumb', 'nl-reputation__avatar', 'mkt-bcaster__avatar', 'nlsb-topbar-event-face',
  // キャラ・飾り・ギフトや動画の絵
  'nl-story-userlane-guide__face', 'nl-story-growth-icon', 'nl-live-stat-icon', 'nl-evb__guide-face', 'nl-evb__brand-mark', 'nl-event-self__rinku', 'nl-mic-face',
  'nl-manga-face', 'nl-yukkuri-face', 'nlcl-chara__img', 'nls-inline-loading__char', 'nlsb-charframe-tile', 'nlsb-resident-img', 'nlsb-stat__face',
  'nlsb-gift-proj-img', 'nlsb-speech-gifts__img', 'nl-celebration-drop', 'nl-gift-bahamut__img', 'nlsb-related__thumb', 'yt-venue-video-fallback__thumb', 'thumbnail',
  'nl-gift-ledger-thumb', 'nl-gift-ledger-row__thumb', 'mkt-gift-thumb', 'mkt-gift-ledger-item__thumb', 'mkt-gift-ledger-row__thumb', 'mkt-cf-thumb', 'mkt-spd-thumb',
  // 配信が終わってから見るレポート・サイト・コメビュの NG 一覧
  'mkt-departed-thumb', 'mkt-event-rank__thumb', 'mkt-op-av', 'mkt-rank-av', 'mkt-supporter-avatar', 'mkt-thumb-grid__avatar', 'mkt-vr__av', 'ig-report-avatar', 'avatar',
  'event-rank__thumb', 'kirameki-award__avatar', 'report-comment-av', 'report-room-av', 'report-thumb-grid__avatar', 'yukkuri-avatar-img',
  'ava', 'face', 'direct-icon', 'pulse-dot-avatar', 'shotimg', 'sicon', 'tava', 'tava-identicon', 'cv-ng-avatar',
]);

export const PERSON_FACE_IMG_SELECTOR = PERSON_FACE_IMG_CLASSES.map((c) => `img.${c}`).join(', ');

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
 * @typedef {{ where: string, keys: string, hasBadge: boolean, kind?: string }} InfluenceFace
 * @typedef {{ faces: number, withCount: number, noCount: number, missing: number, unread: number, noKeys: number, unregistered: number }} InfluenceFaceTally
 */

/**
 * 顔ごとに数える。
 *   missing: 控えに人数があるのに札が無い(描く側の抜け)
 *   unread : 人数の鍵はあるのに、控えに何も無い(人数を取りに行けていない・まだ読んでいない)
 *   noKeys : 人数の鍵が作れない顔(匿名・たぬ姉など。札を付けない決まりの人)
 *   noCount: 人数が「無い」(null)と分かっている顔(登録者数を出していない人など)
 *   unregistered: 札の部品を通らずに描かれた顔の画像(札が出るかどうかも分からない=描く側の抜け)
 * @param {InfluenceFace[]} faces
 * @param {unknown} map nls_influence_v1 の中身
 * @param {number} now
 * @param {Array<{ where: string, cls: string }>} [unregisteredFaces]
 * @param {{ badged: Set<string>, counted: Set<string> }} [memory] 前に数えたときの記憶(同じ画面で使い回す)。
 *   dropped: 前は札が付いていた人の顔に、いま札が無い(2026-12-25 りんく「一度付いた数字がまた消えた」)
 *   lost   : 前は控えに人数があった人が、いま控えに無い(控えから人が消えた)
 * @returns {{ faces: number, withCount: number, noCount: number, missing: number, unread: number, noKeys: number, unregistered: number, dropped: number, lost: number, byWhere: Record<string, InfluenceFaceTally>, missingKeys: string[], missingAt: string[], unreadKeys: string[], unregisteredAt: string[], droppedAt: string[] }}
 */
export function auditInfluenceFaces(faces, map, now, unregisteredFaces = [], memory = undefined) {
  /** @type {Record<string, InfluenceFaceTally>} */
  const byWhere = {};
  /** @type {string[]} */
  const missingKeys = [];
  /** @type {string[]} */
  const unreadKeys = [];
  /** @type {string[]} 札の無い顔の場所と箱の class(どの部品の抜けか) */
  const missingAt = [];
  let total = 0;
  let unread = 0;
  let noKeys = 0;
  let withCount = 0;
  let missing = 0;
  let noCount = 0;
  let dropped = 0;
  let lost = 0;
  /** @type {string[]} */
  const droppedAt = [];
  const tallyOf = (/** @type {string} */ where) => byWhere[where] || (byWhere[where] = { faces: 0, withCount: 0, noCount: 0, missing: 0, unread: 0, noKeys: 0, unregistered: 0 });
  for (const face of Array.isArray(faces) ? faces : []) {
    if (!face) continue;
    const where = String(face.where || 'unknown');
    const tally = tallyOf(where);
    tally.faces += 1;
    total += 1;
    const keys = String(face.keys || '').split(/\s+/).filter(Boolean);
    if (!keys.length) {
      tally.noKeys += 1;
      noKeys += 1;
      continue;
    }
    const key = keys.find((k) => typeof readInfluenceCount(map, k, now) === 'number');
    if (memory) {
      const had = keys.find((k) => memory.badged.has(k));
      if (had && !face.hasBadge) {
        dropped += 1;
        if (droppedAt.length < 20) droppedAt.push(`${where} ${had}`);
      }
      if (!key && keys.some((k) => memory.counted.has(k))) lost += 1;
      if (key) memory.counted.add(key);
      if (face.hasBadge) for (const k of keys) memory.badged.add(k);
    }
    if (!key) {
      if (keys.every((k) => readInfluenceCount(map, k, now) === undefined)) {
        tally.unread += 1;
        unread += 1;
        if (unreadKeys.length < 20 && !unreadKeys.includes(keys[0])) unreadKeys.push(keys[0]);
      } else {
        tally.noCount += 1;
        noCount += 1;
      }
      continue;
    }
    tally.withCount += 1;
    withCount += 1;
    if (face.hasBadge) continue;
    tally.missing += 1;
    missing += 1;
    if (missingKeys.length < 20) missingKeys.push(key);
    const at = `${where} ${face.kind || ''}`.trim();
    if (missingAt.length < 20 && !missingAt.includes(at)) missingAt.push(at);
  }
  /** @type {string[]} */
  const unregisteredAt = [];
  for (const u of Array.isArray(unregisteredFaces) ? unregisteredFaces : []) {
    if (!u) continue;
    const where = String(u.where || 'unknown');
    const tally = tallyOf(where);
    tally.faces += 1;
    tally.unregistered += 1;
    total += 1;
    const at = `${where} ${String(u.cls || '')}`;
    if (unregisteredAt.length < 20 && !unregisteredAt.includes(at)) unregisteredAt.push(at);
  }
  const unregistered = Array.isArray(unregisteredFaces) ? unregisteredFaces.filter(Boolean).length : 0;
  return { faces: total, withCount, noCount, missing, unread, noKeys, unregistered, dropped, lost, byWhere, missingKeys, missingAt, unreadKeys, unregisteredAt, droppedAt };
}
