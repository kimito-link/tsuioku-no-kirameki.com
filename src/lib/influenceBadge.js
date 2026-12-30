/**
 * 【層】L0 判定層(札の class と文字を決める純粋関数。要素は呼び出し側の document で作る)
 * 【この箱に入るもの】影響力の人数の札の描き方の正本。どの画面も、札の class と文字はここで作る。
 *   face   … 顔の右下に重ねる札(レーン・席・応援者トップ)。顔の img は作り直さず、隣に重ねる(personTileDom.js が置き場を作る)
 *   bubble … 会場の吹き出しの右下(影響力のある人だけ)
 *   name   … 名前の横(PICK UP・発言パネル・ホバーカード)
 *   line   … コメビュの1行の名前の横
 * 【この箱に入らないもの】人数の読み出し(src/extension/influenceMarks.js)・fetch / storage / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】札の class・文字・置き方はこのファイルのみ
 *
 * 2026-12-24 りんく「コンポーネントの方針」: 札の class と組み立てが7か所に散っていた。ここ1か所にする。
 *   ほかの場所で札の class を書くと single-source-rules の influence-badge が赤になる。
 */

/** @typedef {{ label: string, gold?: boolean }} InfluenceMarkLike */
/** @typedef {'face' | 'bubble' | 'name' | 'line'} InfluenceBadgeKind */

/**
 * @param {InfluenceMarkLike | null | undefined} mark
 * @param {InfluenceBadgeKind} kind
 * @returns {string} 札が無ければ ''
 */
export function influenceBadgeClass(mark, kind) {
  const label = String(mark?.label || '').trim();
  if (!label) return '';
  const gold = mark?.gold === true;
  switch (kind) {
    case 'face': return gold ? 'nl-influence-tag' : 'nl-influence-tag is-quiet';
    case 'bubble': return 'nlsb-influence-tag';
    case 'name': return gold ? 'nlsb-speech-count is-gold' : 'nlsb-speech-count';
    case 'line': return gold ? 'nl-tl-influence is-gold' : 'nl-tl-influence';
    default: return '';
  }
}

/** @param {unknown} s */
function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * HTML の文字列で描く画面用。
 * @param {InfluenceMarkLike | null | undefined} mark
 * @param {InfluenceBadgeKind} kind
 */
export function influenceBadgeHtml(mark, kind) {
  const cls = influenceBadgeClass(mark, kind);
  return cls ? `<span class="${cls}">${esc(String(mark?.label || '').trim())}</span>` : '';
}

/**
 * 札の要素を作る(無ければ null)。
 * @param {Document} doc
 * @param {InfluenceMarkLike | null | undefined} mark
 * @param {InfluenceBadgeKind} kind
 * @returns {HTMLElement | null}
 */
export function createInfluenceBadge(doc, mark, kind) {
  const cls = influenceBadgeClass(mark, kind);
  if (!cls || !doc) return null;
  const el = doc.createElement('span');
  el.className = cls;
  el.textContent = String(mark?.label || '').trim();
  return el;
}

/**
 * 既にある札を、同じ値なら触らずに合わせる。札が無くなったら外す。
 * @param {HTMLElement | null} el 今の札(無ければ null)
 * @param {InfluenceMarkLike | null | undefined} mark
 * @param {InfluenceBadgeKind} kind
 * @param {(el: HTMLElement) => void} place 新しく作った札を置く
 * @param {Document} doc
 * @returns {HTMLElement | null}
 */
export function syncInfluenceBadge(el, mark, kind, place, doc) {
  const cls = influenceBadgeClass(mark, kind);
  if (!cls) {
    if (el) el.remove();
    return null;
  }
  const label = String(mark?.label || '').trim();
  if (el) {
    if (el.className !== cls) el.className = cls;
    if (el.textContent !== label) el.textContent = label;
    return el;
  }
  const made = createInfluenceBadge(doc, mark, kind);
  if (made) place(made);
  return made;
}

/** 名前の後ろに今付いている札(別ウィンドウへ写す)。 @param {Element} nameEl @returns {InfluenceMarkLike | null} */
export function readNameInfluenceBadge(nameEl) {
  const next = nameEl.nextElementSibling;
  return next?.classList.contains('nlsb-speech-count') ? { label: String(next.textContent), gold: next.classList.contains('is-gold') } : null;
}

/**
 * 名前の要素のすぐ後ろに札を合わせる(PICK UP・発言パネル)。
 * @param {Element | null | undefined} nameEl
 * @param {InfluenceMarkLike | null | undefined} mark
 */
export function syncNameInfluenceBadge(nameEl, mark) {
  if (!nameEl || !nameEl.parentElement) return;
  const next = nameEl.nextElementSibling;
  const el = next && next.classList.contains('nlsb-speech-count') ? /** @type {HTMLElement} */ (next) : null;
  syncInfluenceBadge(el, mark, 'name', (made) => nameEl.insertAdjacentElement('afterend', made), nameEl.ownerDocument);
}
