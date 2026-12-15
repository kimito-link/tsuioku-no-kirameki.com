/**
 * countRowReads — 速さのテストを「時間」ではなく「行を読んだ回数」で固定するための道具。
 *
 * ★なぜ要るか(2026-12-15)
 *   「4万件のうしろに足す分は50ms以内」のような時間の上限は、テスト全体を走らせて
 *   CPU が混んでいると普段 10ms の処理が 56ms になって落ちた(単独なら通る)。
 *   守りたいのは「総当たり(O(N²))にしない」「足した分だけ見る」という仕事の量なので、
 *   行のプロパティを読んだ回数を数え、それに上限をかける。回数は CPU の混み具合で変わらない。
 *
 * 行を Proxy で包み、文字列のキーを読むたびに数える(無いキーを読んでも1回)。
 * 本番コードには手を入れない。
 *
 * @module countRowReads
 */

/**
 * @template {object} T
 * @param {readonly T[]} rows
 * @returns {{ rows: T[], total: () => number, readsOf: (index: number) => number, reset: () => void }}
 */
export function countRowReads(rows) {
  const perRow = new Array(rows.length).fill(0);
  let total = 0;
  const wrapped = rows.map(
    (row, index) =>
      new Proxy(row, {
        get(target, key, receiver) {
          if (typeof key === 'string') {
            perRow[index] += 1;
            total += 1;
          }
          return Reflect.get(target, key, receiver);
        }
      })
  );
  return {
    rows: wrapped,
    total: () => total,
    readsOf: (index) => perRow[index] ?? 0,
    reset: () => {
      perRow.fill(0);
      total = 0;
    }
  };
}
