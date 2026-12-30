// savedRows.js — 保存の中身から、ある配信の記録の行を取り出す。
//   テールから本体へ畳む間(実測 14ms)は同じ行が両方にあり、テールの行には id が無い。
//   本体の1行につきテールの1行だけを重なりとして外す。本物の二重記録は2件のまま残る。

/** @param {any} r */
const sameRowKey = (r) => (r.commentNo ? `no:${r.commentNo}` : `${r.userId}|${r.text}|${r.capturedAt}`);

/**
 * @param {Record<string, unknown>} bag chrome.storage.local.get(null) の中身
 * @param {string} lv
 * @returns {any[]}
 */
export function savedRowsOf(bag, lv) {
  const rowsIn = (/** @type {RegExp} */ re) => Object.entries(bag).flatMap(([k, v]) => (re.test(k) && Array.isArray(v) ? v : []));
  const main = rowsIn(new RegExp(`^nls_(comments_${lv}|cchunk_${lv}_\\d+)$`));
  const unmatched = main.map(sameRowKey);
  const tailOnly = rowsIn(new RegExp(`^nls_ctail_${lv}$`)).filter((r) => {
    const i = unmatched.indexOf(sameRowKey(r));
    if (i >= 0) unmatched.splice(i, 1);
    return i < 0;
  });
  return [...main, ...tailOnly];
}
