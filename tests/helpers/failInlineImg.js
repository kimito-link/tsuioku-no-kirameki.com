import { faceOnErrorScriptHtml } from '../../src/lib/faceOnError.js';

/** @type {WeakSet<object>} */
const installed = new WeakSet();

/**
 * 書き出したレポートと同じく、head の script を動かしたうえで画像の読み込みを失敗させる(happy-dom は書いた script を実行しない)。
 * @param {any} img 文書に入っている <img>
 */
export function failInlineImg(img) {
  const doc = img.ownerDocument;
  if (!installed.has(doc)) new Function('document', faceOnErrorScriptHtml().replace(/^<script>|<\/script>$/g, ''))(doc);
  installed.add(doc);
  img.dispatchEvent(new doc.defaultView.Event('error'));
}
