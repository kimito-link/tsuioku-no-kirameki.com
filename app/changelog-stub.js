/**
 * 純Web版 応援ライブビュー用の changelog の代わり(scripts/build.mjs の liveViewChangelogStub が差し替える)。
 *
 * 拡張の更新履歴(src/lib/changelog.js・約25KB)は、スマホで見る人には関係なく、
 * 版を上げるたびに live-view の束(約2MB)が変わって Vercel のビルドを呼んでいた。
 * 束に入れないことで、拡張だけの版上げでは Web アプリを作り直さない。
 * 更新履歴の一覧は空になり、「最新」のラベルは「-」のままになる(お知らせは受動ビューでは出さない)。
 */
import { compareSemver } from '../src/lib/semverCompare.js';

/** @type {readonly never[]} */
export const EXTENSION_CHANGELOG = Object.freeze([]);

/** @returns {undefined} */
export function getLatestChangelogEntry() {
  return undefined;
}

export { compareSemver };
