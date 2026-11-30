/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ツイキャスの「アイテム」と「お茶爆」の数え方(既に受け取っている行だけから)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー / 新しいソケット
 * 【書けるstorageキー】なし
 * 【正本宣言】ツイキャスのアイテム・お茶爆の件数の決まりはこのファイル。
 *
 * 決まり(v0.1.2288):
 *   ・アイテムは「アイテムが付いた行」の件数(お茶ｘ10 のような個数の表記は1件と数える。🍡 の点数は数えない)。
 *   ・お茶爆はアイテムの一種。アイテムの件数に含まれ、お茶爆はその内訳(二重に数えない: teaBombs <= items)。
 *   ・「読めたが0件」と「読めなかった」を分ける。行の一覧が全部そろっている(complete)ときだけ 0 を 0 として出す。
 *     録画のページは画面に出ている一覧の一部しか無いので complete ではない(アイテムの行が無くても 0 とは言わない)。
 */

/**
 * @typedef {{ value: number | null, state: 'ok' | 'unread' }} TcTallyMetric
 */

/** @param {any} row */
function giftNameOf(row) {
  return String(row?.giftName ?? row?.ytGiftName ?? '').trim();
}

/**
 * アイテムが付いた行か(録画の行の hasGift / 記録の行の giftName・ytGiftName)。
 * @param {any} row
 */
export function isTcItemRow(row) {
  if (!row || typeof row !== 'object') return false;
  return row.hasGift === true || !!giftNameOf(row);
}

/**
 * お茶爆の行か(アイテムの行のうち、お茶爆・極茶爆・Tea Bomb)。お茶(お茶ｘ10 など)は入らない。
 * @param {any} row
 */
export function isTcTeaBombRow(row) {
  if (!isTcItemRow(row)) return false;
  if (row.teaBomb === true) return true;
  return /お茶爆|極茶爆|Tea\s*Bomb/i.test(giftNameOf(row));
}

/**
 * @param {readonly any[] | null | undefined} rows  コメントの行(録画: readVodWatchDom の行 / 記録: parseTcEvent の行)
 * @param {{ complete?: boolean }} [opts]
 * @returns {{ items: TcTallyMetric, teaBombs: TcTallyMetric }}
 */
export function tcItemTally(rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  let items = 0;
  let teaBombs = 0;
  for (const r of list) {
    if (!isTcItemRow(r)) continue;
    items += 1;
    if (isTcTeaBombRow(r)) teaBombs += 1;
  }
  const complete = opts.complete === true && list.length > 0;
  /** @param {number} n @returns {TcTallyMetric} */
  const metric = (n) => (n > 0 || complete ? { value: n, state: 'ok' } : { value: null, state: 'unread' });
  return { items: metric(items), teaBombs: metric(teaBombs) };
}
