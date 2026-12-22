// 版上げ bot が master に入った【あと】で作り直す生成物の正本(2026-12-05)。
//
// ■ なぜ PR に入れないか
//   地図(docs/repo-tree-map・code-tree・feature-sitemap・feature-map)は git の追跡ファイル一覧から作る。
//   部品の層(docs/layer-map.html)も src/lib のファイル数と行数の真ん中の値から作るので、lib を触る PR どうしがぶつかる(2026-12-22)。
//   どの PR もファイルを足すたびに作り直して持ち込むと、PR 同士が同じ生成物を別々に書き換え、
//   master が1つ進むたびにほかの全 PR が「ぶつかり」になる(#909 は 1 時間に 3 回)。
//   中身は source から機械で決まるので、PR では持たず、master に入ったあと
//   release-on-master.yml がまとめて作り直す。PR が触らなければ、ぶつかりは原理的に起きない。
//
// ■ 守る場所(どれもこの一覧だけを見る)
//   - .husky/pre-commit … ステージから自動で外す(マージ中・bot は除く)
//   - CI(ci.yml) … PR の差分にあれば赤(scripts/check-bot-generated-not-in-pr.mjs)
//   - tree-map:check / feature-map:check / layer-map:check … 古いだけなら注意で止めない(担当ファイル消失・新規断線は従来どおり赤)

/** 完全一致で持つ生成物 */
export const BOT_GENERATED_FILES = [
  'docs/repo-tree-map.md',
  'docs/repo-tree-map.html',
  'docs/code-tree.md',
  'docs/code-tree.html',
  'docs/feature-sitemap.md',
  'docs/feature-sitemap.html',
  'docs/layer-map.html',
];

/** この下はすべて生成物 */
export const BOT_GENERATED_PREFIXES = ['docs/feature-map/'];

/** @param {string} p リポ相対・スラッシュ区切り */
export function isBotGenerated(p) {
  const s = String(p || '').replace(/\\/g, '/').replace(/^\.\//, '');
  return BOT_GENERATED_FILES.includes(s) || BOT_GENERATED_PREFIXES.some((x) => s.startsWith(x));
}
