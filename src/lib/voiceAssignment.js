// voiceAssignment.js — コメント者ごとに読み上げ声(styleId/ピッチ/速度オフセット)を決定論的に割り当てる純ロジック。
const DEFAULT_VOICE = Object.freeze({
  styleId: 3,
  pitchOffset: 0,
  speedOffset: 0
});

const PITCH_OFFSETS = Object.freeze([-0.06, -0.03, 0, 0.03, 0.06]);
const SPEED_OFFSETS = Object.freeze([0, 0.05, 0.1]);

/**
 * UTF-8 bytes over FNV-1a 32-bit.
 * @param {unknown} value
 * @returns {number}
 */
function fnv1a32(value) {
  const bytes = new TextEncoder().encode(String(value ?? ''));
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * @param {unknown} styleIds
 * @returns {number[]}
 */
function normalizeStyleIds(styleIds) {
  if (!Array.isArray(styleIds)) return [];
  return styleIds
    .map((styleId) => Number(styleId))
    .filter((styleId) => Number.isInteger(styleId) && styleId >= 0);
}

/**
 * userKey から端末を跨いで安定する声パラメータを導出する。
 * @param {unknown} userKey
 * @param {unknown} styleIds
 * @returns {{ styleId: number, pitchOffset: number, speedOffset: number }}
 */
export function assignVoiceForUser(userKey, styleIds) {
  const styles = normalizeStyleIds(styleIds);
  if (!styles.length) return { ...DEFAULT_VOICE };

  const hash = fnv1a32(userKey);
  const styleBits = hash & 0xffff;
  const pitchBits = (hash >>> 16) & 0xff;
  const speedBits = (hash >>> 24) & 0xff;

  return {
    styleId: styles[styleBits % styles.length],
    pitchOffset: PITCH_OFFSETS[pitchBits % PITCH_OFFSETS.length],
    speedOffset: SPEED_OFFSETS[speedBits % SPEED_OFFSETS.length]
  };
}

/**
 * 2026-12-05: 声を決める「人のキー」の正本(会場・コメビュ・スマホへ送る声で同じ人=同じ声にする)。
 *   以前は会場が uid そのまま、コメビュとスマホが「u:uid」で、同じ人でも開く画面で声が変わっていた
 *   (読む役が会場⇔コメビュで入れ替わると途中で声が変わる)。uid → 呼び名 → コメント番号 の順。
 * @param {{ userId?: unknown, userKey?: unknown, nickname?: unknown, name?: unknown, key?: unknown }|null|undefined} item
 * @returns {string}
 */
export function voiceSpeakerKeyForItem(item) {
  const o = item && typeof item === 'object' ? item : {};
  const userId = String(o.userId ?? '').trim();
  if (userId) return userId;
  const userKey = String(o.userKey ?? '').trim();
  if (userKey) return userKey;
  const name = String(o.nickname ?? o.name ?? '').trim();
  if (name) return name;
  return String(o.key ?? '').trim() || 'anon';
}

/**
 * 保存済みの手動上書きを優先し、無ければ決定論割り当てを返す。
 * @param {unknown} userKey
 * @param {unknown} overrides
 * @param {unknown} styleIds
 * @returns {{ styleId: number, pitchOffset: number, speedOffset: number }}
 */
export function resolveVoiceForUser(userKey, overrides, styleIds) {
  const key = String(userKey ?? '');
  if (
    overrides &&
    typeof overrides === 'object' &&
    Object.prototype.hasOwnProperty.call(overrides, key)
  ) {
    const raw = /** @type {Record<string, any>} */ (overrides)[key];
    if (raw && typeof raw === 'object') {
      const fallback = assignVoiceForUser(key, styleIds);
      const styleId = Number(raw.styleId);
      const pitchOffset = Number(raw.pitchOffset);
      const speedOffset = Number(raw.speedOffset);
      return {
        styleId: Number.isFinite(styleId) ? styleId : fallback.styleId,
        pitchOffset: Number.isFinite(pitchOffset) ? pitchOffset : 0,
        speedOffset: Number.isFinite(speedOffset) ? speedOffset : 0
      };
    }
  }
  return assignVoiceForUser(key, styleIds);
}

/**
 * この人に手動で指定した声(KEY_VOICE_ASSIGNMENTS の有効な styleId)があるか。
 * @param {unknown} userKey
 * @param {unknown} overrides
 * @returns {boolean}
 */
export function hasExplicitVoiceAssignment(userKey, overrides) {
  const key = String(userKey ?? '');
  if (!overrides || typeof overrides !== 'object' || !Object.prototype.hasOwnProperty.call(overrides, key)) {
    return false;
  }
  const raw = /** @type {Record<string, any>} */ (overrides)[key];
  return Boolean(raw && typeof raw === 'object' && Number.isFinite(Number(raw.styleId)));
}

/**
 * 保存してある「人ごとの声」(KEY_VOICE_ASSIGNMENTS)を、そのまま使える形にする。
 * 無い・壊れている(配列や文字列)ときは「割り当て無し」= {}。会場の起動時と変更追従の両方で同じ扱いにする。
 * @param {unknown} raw
 * @returns {Record<string, any>}
 */
export function voiceAssignmentMap(raw) {
  return (!raw || typeof raw !== 'object' || Array.isArray(raw)) ? {} : /** @type {Record<string, any>} */ (raw);
}
