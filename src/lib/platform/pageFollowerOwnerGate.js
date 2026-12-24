// pageFollowerOwnerGate.js — ページの欄から読んだフォロワー数(サポーター数)を、いまの配信者の数として受け取ってよいかを決める小さな門
// @layer L0 — 純粋計算
//
// ★ページ内の移動(SPA)で配信者 A → B へ移った直後は、ページの欄がまだ A の数を出していることがある。
//   そのあいだに読んだ数を B の記録に入れると、B の開始の数・推移・終わりの1回(force)が A の数になる(#2035 の逆向き)。
//   ツイキャスと ABEMA はどちらもページの欄の数を読むので、同じ決まりを使う:
//   1. 欄のそばの印(配信者のリンク・名前)が別の配信者を指していたら受け取らない
//   2. 別の配信者で最後に受け取った数と同じあいだは受け取らない(欄がまだ前の配信者のまま)。違う数になったら受け取る
//   ふつうにページを開いたとき(まだ何も受け取っていない)と、同じ配信者の次の配信は、今までどおり受け取る。
//   2 は、A と B のサポーター数がたまたま同じだと B の数が変わるまで入らない(前の配信者の数を入れるよりよい)。

const norm = (/** @type {unknown} */ s) => String(s ?? '').trim().replace(/^@/, '').toLowerCase();

export function createPageFollowerOwnerGate() {
  /** @type {{ owner: string, count: number } | null} */
  let last = null;
  return {
    /**
     * @template {{ count: number }} S
     * @param {S | null | undefined} sample ページの欄から読んだ数
     * @param {string} owner いま記録している配信者(URL から分かる id)
     * @param {readonly string[]} [marks] 欄のそばに出ている配信者の id(無ければ空)
     * @returns {S | null}
     */
    accept(sample, owner, marks = []) {
      if (!sample) return null;
      const who = norm(owner);
      if (!who) return sample;
      if (marks.some((m) => norm(m) && norm(m) !== who)) return null;
      if (last && last.owner !== who && last.count === sample.count) return null;
      last = { owner: who, count: sample.count };
      return sample;
    },
  };
}
