/**
 * 画面にそのまま出してよいエラー(こちらで日本語で書いたもの)と、出してはいけないエラー
 * (fetch の「Failed to fetch」「Load failed」など、ブラウザが付ける英語)を分ける。
 *
 * @module shownError
 */

/** こちらで書いた、画面に出してよい文言のエラー。 */
export class ShownError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'ShownError';
  }
}

/**
 * 画面に出す文言。ShownError ならその文言、それ以外(通信の失敗など)は fallback。
 * @param {unknown} e
 * @param {string} fallback
 */
export function shownErrorMessage(e, fallback) {
  return e instanceof ShownError && e.message ? e.message : fallback;
}
