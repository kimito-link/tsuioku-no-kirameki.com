/**
 * HTML に書いた onerror を、ブラウザと同じく文字列から関数にして動かす(happy-dom は実行しない)。
 * @param {Element | null} img
 */
export function failInlineImg(img) {
  new Function(img?.getAttribute('onerror') || '').call(img);
}
