/**
 * updateReady.js — 「新しい版の用意ができました」の判定(拡張・スマホアプリ共通・純関数)。
 *
 * 決まり(docs/policies/UPDATE-NOTICE.md):
 *   ・ストアで実際に入手できる版だけを案内する(審査中の版は出さない)
 *   ・「あとで」を押した版は、もう出さない。次の版ではまた出す
 *   ・一言(note)が読めなくても案内は出す。版が読めないときは何も出さない
 */
import { compareSemver } from './changelog.js';

/** 一言の正本。拡張とアプリの両方がここを読む。 */
export const UPDATE_NOTES_PATH = '/update-notes.json';

const SEMVER_RE = /^\d+\.\d+\.\d+$/;
/** @param {unknown} v @returns {v is string} */
const isVersion = (v) => typeof v === 'string' && SEMVER_RE.test(v);

/**
 * @param {{ running?: unknown, ready?: unknown, dismissed?: unknown }} x
 *   running=動いている版 / ready=入手できる版 / dismissed=「あとで」を押した版
 * @returns {boolean}
 */
export function shouldShowUpdateReady({ running, ready, dismissed }) {
  if (!isVersion(running) || !isVersion(ready)) return false;
  return compareSemver(ready, running) > 0 && dismissed !== ready;
}

/**
 * 動いている版より新しく、入手できる版までの中で、いちばん新しい一言。無ければ ''。
 * 入手できる版より新しい一言(次の版のために先に書いたもの)は出さない。
 * @param {unknown} entries update-notes.json の extension / app
 * @param {{ running?: unknown, ready?: unknown }} x
 * @returns {string}
 */
export function pickUpdateNote(entries, { running, ready }) {
  if (!Array.isArray(entries) || !isVersion(running) || !isVersion(ready)) return '';
  const hits = entries.filter(
    (e) => isVersion(e?.version) && typeof e.note === 'string' && compareSemver(e.version, running) > 0 && compareSemver(e.version, ready) <= 0
  );
  hits.sort((a, b) => compareSemver(b.version, a.version));
  return hits.length ? hits[0].note.trim() : '';
}
