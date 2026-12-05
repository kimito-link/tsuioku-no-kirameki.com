/**
 * 「値が同じなら DOM に書かない」小さな書き込み部品(純粋寄り・DOM 要素を引数で受け取る)。v0.1.1688
 *
 * ■ なぜ要るか(2026-10-19・実機の速報)
 *   サイドパネルの応援マス(.nl-story-growth-cell / -icon)は、描き直しのたびに className の全面代入・classList の
 *   add/remove/toggle・属性の setAttribute を【同じ値のまま】毎回行っていた(4秒で約1,000回ずつ)。
 *   classList の操作と setAttribute は、値が変わらなくても属性の「更新手順」が走って変更記録(MutationObserver)と
 *   スタイル無効化の確認を起こす。ギフト履歴も、同じ HTML を毎回 innerHTML へ入れ直し、約180個の子を作り直していた。
 *   → 値が同じなら何もしない。見た目は変わらない。
 *
 * ■ 守ること: 値が違うときは必ず従来どおり書く(書き漏らさない)。
 */

/** @param {Element|null|undefined} el @param {string} name @param {string} value @returns {boolean} 書いたら true */
export function setAttrIfChanged(el, name, value) {
  if (!el) return false;
  if (el.getAttribute(name) === value) return false;
  el.setAttribute(name, value);
  return true;
}

/** @type {WeakMap<Element, Map<string, string>>} */
const lastSourceAttr = new WeakMap();

/**
 * 属性を「こちらが渡した元の値」が前回と同じなら書かない(0.1.2129)。
 * ★なぜ setAttrIfChanged では足りないか: ニコ生以外の横の欄では、書いた後に言い換え(ytNicoShim の fixTitleAttr)が
 *   title / aria-label を各サービスの言葉へ直す。次の描き直しで「今の値(言い換え後) ≠ 渡す値(言い換え前)」となり、
 *   元の値を書く→また言い換え…が応援マス全員分で毎回起きていた(Kick 実機: コメントが流れる間 5秒で約2万回)。
 *   元の値で比べれば、言い換え後の値はそのまま残る。属性が消えていたら書き直す。
 * @param {Element|null|undefined} el @param {string} name @param {string} value @returns {boolean} 書いたら true
 */
export function setAttrFromSourceIfChanged(el, name, value) {
  if (!el) return false;
  let m = lastSourceAttr.get(el);
  if (!m) {
    m = new Map();
    lastSourceAttr.set(el, m);
  }
  if (m.get(name) === value && el.hasAttribute(name)) return false;
  m.set(name, value);
  if (el.getAttribute(name) === value) return false;
  el.setAttribute(name, value);
  return true;
}

/** @param {Element|null|undefined} el @param {string} name @returns {boolean} 外したら true */
export function removeAttrIfPresent(el, name) {
  if (!el || !el.hasAttribute(name)) return false;
  el.removeAttribute(name);
  return true;
}

/** @param {Element|null|undefined} el @param {string} token @param {boolean} on @returns {boolean} 変えたら true */
export function setClassFlag(el, token, on) {
  if (!el) return false;
  if (el.classList.contains(token) === Boolean(on)) return false;
  el.classList.toggle(token, Boolean(on));
  return true;
}

/** @param {HTMLElement|null|undefined} el @param {string} prop CSS カスタムプロパティ名 @returns {boolean} 外したら true */
export function removeStylePropIfSet(el, prop) {
  if (!el || !el.style || el.style.getPropertyValue(prop) === '') return false;
  el.style.removeProperty(prop);
  return true;
}

/** @type {WeakMap<Element, string>} */
const lastHtml = new WeakMap();

/**
 * innerHTML を、前回この関数で入れた HTML と同じなら入れ直さない。
 * ★ほかの経路が同じ要素を書いた場合は noteHtmlWrittenElsewhere で覚えを捨てる(古い覚えで書き漏らさない)。
 * @param {HTMLElement|null|undefined} el @param {string} html @returns {boolean} 書いたら true
 */
export function setInnerHtmlIfChanged(el, html) {
  if (!el) return false;
  if (lastHtml.get(el) === html && el.childNodes.length > 0) return false;
  el.innerHTML = html;
  lastHtml.set(el, html);
  return true;
}

/** @param {Element|null|undefined} el */
export function noteHtmlWrittenElsewhere(el) {
  if (el) lastHtml.delete(el);
}

/**
 * 文字を、前回と同じなら書かない(v0.1.2308)。会場の件数の行・横の欄の題/配信者など、
 * 数秒おきの見回りで同じ文字を毎回 textContent へ入れ直していた(90秒で約400回・ちらつきの元)。
 * @param {Node|null|undefined} el @param {string} text @returns {boolean} 書いたら true
 */
export function setTextIfChanged(el, text) {
  if (!el) return false;
  // textContent と同じく null/undefined は空・数は文字にしてから比べる(数を渡すと毎回書いていた・0.1.2375)
  const t = text == null ? '' : String(text);
  // ★中身が「文字1つだけ」(または空)のときだけ同じとみなす。<b>12</b> のように形が違えば従来どおり書く
  //   (textContent だけで比べると、別の経路が入れた子要素が残ってしまう)。
  const kids = el.childNodes;
  if (t === '' ? kids.length === 0 : (kids.length === 1 && kids[0].nodeType === 3 && /** @type {Text} */ (kids[0]).data === t)) return false;
  el.textContent = t;
  return true;
}

/** @type {WeakMap<Node, string>} */
const lastSourceText = new WeakMap();

/**
 * 文字を「こちらが渡した元の文」が前回と同じなら書かない(0.1.2375・setAttrFromSourceIfChanged の文字版)。
 * ★ニコ生以外の横の欄では、書いた後に言い換え(各サービスの言葉へ直す)が文字を変える。今の文と比べると
 *   言い換えのたびに元の文を書き戻し→また言い換え…が描き直しのたびに起きる。元の文で比べれば言い換え後の文は残る。
 *   中身が空になっていたら(ほかの経路が消した)書き直す。
 * @param {Node|null|undefined} el @param {string} text @returns {boolean} 書いたら true
 */
export function setTextFromSourceIfChanged(el, text) {
  if (!el) return false;
  const t = text == null ? '' : String(text);
  if (lastSourceText.get(el) === t && (t === '' || el.childNodes.length > 0)) return false;
  lastSourceText.set(el, t);
  return setTextIfChanged(el, t);
}

/**
 * 要素のプロパティ(disabled・checked など、書くと属性も書き直すもの)を、同じなら書かない(0.1.2375)。
 * ★disabled = true を毎回入れると、値が同じでも属性の変更記録が出る(横の欄で1秒に2〜3回×数十か所)。
 * @param {Element|null|undefined} el @param {string} prop @param {unknown} value @returns {boolean} 書いたら true
 */
export function setPropIfChanged(el, prop, value) {
  if (!el) return false;
  const anyEl = /** @type {any} */ (el);
  if (anyEl[prop] === value) return false;
  anyEl[prop] = value;
  return true;
}

/**
 * hidden を、同じなら触らない(v0.1.2308)。
 * @param {HTMLElement|null|undefined} el @param {boolean} hide @returns {boolean} 変えたら true
 */
export function setHiddenIfChanged(el, hide) {
  if (!el) return false;
  if (el.hidden === Boolean(hide)) return false;
  el.hidden = Boolean(hide);
  return true;
}
