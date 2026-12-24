/**
 * 部品の見た目を、その画面に1回だけ足す。
 * @param {Document} doc
 * @param {string} id
 * @param {string} css
 */
export function installStyleOnce(doc, id, css) {
  if (doc.getElementById(id)) return;
  const style = doc.createElement('style');
  style.id = id;
  style.textContent = css;
  doc.head.append(style);
}
