/**
 * マーケHTMLの KPI カード(v0.1.2315)。
 *   大きい数字は数字だけにして、末尾の（時刻）（概数）などの但し書きは下の小さい行へ分ける。
 *   値が無い「—」のカードは、読む人がいちばん見たい数字の前に来ないよう後ろへ回す。
 */

/** 大きい数字として出せる値(数字・約・通貨記号・増減・「—」で始まる) */
const NUMBER_LIKE = /^(?:[約¥$＋+\-−—]|\d)/u;

/**
 * 末尾の全角かっこを、但し書きとして切り出す。かっこが値の途中にあるときはそのまま。
 *   例: 「220万人（10:41）（概数）」→ { value: '220万人', sub: '10:41・概数' }
 *       「—（公式の率が非公開）」→ { value: '—', sub: '公式の率が非公開' }
 * @param {unknown} text
 * @returns {{ value: string, sub: string }}
 */
export function splitKpiText(text) {
  let value = String(text ?? '').trim();
  /** @type {string[]} */
  const notes = [];
  const original = value;
  for (let guard = 0; guard < 4; guard += 1) {
    const m = value.match(/^(.*\S)\s*（([^（）]+)）$/u);
    if (!m) break;
    value = m[1].trim();
    notes.unshift(m[2].trim());
  }
  // 数字のカードだけ分ける。「バラ ×30（30 コイン）、…」のような一覧は、かっこも中身の一部なのでそのまま
  if (!notes.length || !NUMBER_LIKE.test(value) || /[、×,]/u.test(value.replace(/\d,\d/g, ''))) return { value: original, sub: '' };
  return { value, sub: notes.join('・') };
}

/**
 * 値が無いカードか(「—」「-」「確認できず」「未取得」だけ)。
 * @param {unknown} value
 */
export function isEmptyKpiValue(value) {
  const v = String(value ?? '').trim();
  return v === '' || v === '—' || v === '-' || v === '－' || v === '確認できず' || v === '未取得';
}

/**
 * 値のあるカードを先に、値の無いカードを後ろへ。それぞれの中の順番は変えない。
 * @template {{ value: string }} T
 * @param {readonly T[]} cards
 * @returns {T[]}
 */
export function orderKpiCards(cards) {
  const filled = cards.filter((c) => !isEmptyKpiValue(c.value));
  const empty = cards.filter((c) => isEmptyKpiValue(c.value));
  return [...filled, ...empty];
}

/**
 * KPI カード1枚の HTML。escape は呼ぶ側の関数を使う(同じ escape で揃える)。
 * @param {{ value: string, sub?: string, label: string, icon?: string }} card
 * @param {(s: string) => string} esc
 * @param {string} [extraClass]
 */
export function kpiCardHtml(card, esc, extraClass = '') {
  const empty = isEmptyKpiValue(card.value);
  const cls = ['mkt-kpi', extraClass, empty ? 'mkt-kpi--empty' : ''].filter(Boolean).join(' ');
  const icon = card.icon ? `<span class="mkt-kpi__icon">${card.icon}</span>` : '';
  const sub = card.sub ? `<span class="mkt-kpi__sub">${esc(card.sub)}</span>` : '';
  return `<div class="${cls}">${icon}<span class="mkt-kpi__val">${esc(card.value)}</span><span class="mkt-kpi__label">${esc(card.label)}</span>${sub}</div>`;
}
