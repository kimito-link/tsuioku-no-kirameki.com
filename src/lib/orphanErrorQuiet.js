import { isContextInvalidatedError } from './reportSilentError.js';

/**
 * 拡張の版が替わったあと、開いたままのページに残った古い読み取りが投げる「Extension context invalidated」だけを、
 * 拡張のエラー欄に積まない。ページは orphanTabAutoReload.js が自分で読み込み直す。ほかのエラーには触らない。
 *
 * 同じページに入る追憶の読み取りは1つの世界(window)を分け合うので、付けるのはページに1回でよい。
 * @param {any} [target]
 * @returns {boolean} 今回付けたか
 */
export function installOrphanErrorQuiet(target = globalThis) {
  if (typeof target?.addEventListener !== 'function' || target.__nlOrphanErrorQuiet) return false;
  target.__nlOrphanErrorQuiet = true;
  target.addEventListener('error', (/** @type {any} */ e) => {
    if (isContextInvalidatedError(e?.error || e?.message)) e.preventDefault();
  });
  target.addEventListener('unhandledrejection', (/** @type {any} */ e) => {
    if (isContextInvalidatedError(e?.reason)) e.preventDefault();
  });
  return true;
}
