/**
 * 顔の img に何を出すかを1か所で決める(PICK UP の顔・応援の段の顔)。
 * 読めた/読めなかった URL の覚えは supportGrowthAvatarLoad.js のページ共有の覚えを使う(別の覚えを作らない)。
 *
 * @module faceImg
 */

import { personFaceUrlOf } from './personDisplayResolver.js';
import { isHttpOrHttpsUrl } from './supportGrowthTileSrc.js';
import { avatarUrlKey, sharedAvatarLoadMemory } from './supportGrowthAvatarLoad.js';

/** 人の覚えの上限。長い配信で増え続けないように、超えたら古い人から忘れる(一度に空にすると、出ていた顔がまとめて仮の絵へ戻る) */
const PERSON_MEMORY_LIMIT = 5000;

/** uid → 一度出せた本物の顔 URL(本物を出した人に仮の絵へ戻さないため) */
const realFaceByUid = new Map();
/** 段で一度本物の顔(data-thumb=1)になった人の鍵 */
const realThumbKeys = new Set();

/**
 * @param {Map<string, string>|Set<string>} store
 * @param {string} key
 * @param {string} [value]
 */
function rememberPerson(store, key, value) {
  store.delete(key); // 最近の人ほど後ろに置く
  if (store.size >= PERSON_MEMORY_LIMIT) store.delete(/** @type {string} */ (store.keys().next().value));
  if (store instanceof Map) store.set(key, String(value));
  else store.add(key);
}

/**
 * 顔に出す src。失敗が覚えられている URL は読みに行かず最初から仮の絵にする。
 * @param {{ uid?: string, avatar?: string, fallbackAvatar?: string }|null|undefined} person
 * @param {{ failedKeys: Map<string, any> }} [memory]
 * @returns {string} '' は出す顔が無い
 */
export function faceSrcFor(person, memory = sharedAvatarLoadMemory()) {
  const avatar = String(person?.avatar || '').trim();
  const fallback = String(person?.fallbackAvatar || '').trim();
  const uid = String(person?.uid || '').trim();
  const usable = (/** @type {string} */ u) => Boolean(u) && !(isHttpOrHttpsUrl(u) && memory.failedKeys.has(avatarUrlKey(u)));
  if (isHttpOrHttpsUrl(avatar) && usable(avatar)) return avatar;
  const real = uid ? realFaceByUid.get(uid) || '' : '';
  if (real && usable(real)) return real;
  const late = personFaceUrlOf(uid); // 発言のあとで届いた本人のアイコン
  if (late && usable(late)) return late;
  return usable(avatar) ? avatar : fallback;
}

/**
 * 顔が読めた。本物の URL なら覚える。
 * @param {string} uid
 * @param {string} src
 * @param {{ failedKeys: Map<string, any>, succeededKeys: Set<string> }} [memory]
 */
export function noteFaceLoaded(uid, src, memory = sharedAvatarLoadMemory()) {
  if (!isHttpOrHttpsUrl(src)) return;
  const key = avatarUrlKey(src);
  memory.succeededKeys.add(key);
  memory.failedKeys.delete(key);
  if (uid) rememberPerson(realFaceByUid, String(uid), src);
}

/**
 * 顔が読めなかった。ガードと同じ形で失敗を覚える(次から読みに行かない)。
 * @param {string} src
 * @param {{ failedKeys: Map<string, any> }} [memory]
 */
export function noteFaceFailed(src, memory = sharedAvatarLoadMemory()) {
  if (!isHttpOrHttpsUrl(src)) return;
  const key = avatarUrlKey(src);
  const prev = memory.failedKeys.get(key);
  memory.failedKeys.set(key, { kind: 'error', failCount: (prev?.failCount || 0) + 1, lastFailAt: Date.now() });
}

/**
 * 応援の段の data-thumb。一度 '1' になった人は '0' に戻さない(顔の大きさが往復しないように)。
 * @param {string} userKey data-user-key
 * @param {string} displaySrc
 * @returns {'1'|'0'}
 */
export function laneThumbFlag(userKey, displaySrc) {
  const key = String(userKey || '');
  if (isHttpOrHttpsUrl(String(displaySrc || ''))) {
    if (key) rememberPerson(realThumbKeys, key);
    return '1';
  }
  return key && realThumbKeys.has(key) ? '1' : '0';
}

/** テスト用: 人の覚えを空にする */
export function resetFaceImgMemoryForTests() {
  realFaceByUid.clear();
  realThumbKeys.clear();
}
