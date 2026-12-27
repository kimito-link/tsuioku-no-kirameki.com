// unbuilt-edits.mjs — 「どの束にも入らないファイルだけを直した PR」を見つける純関数(I/O なし)。
//   使う所: scripts/check-unbuilt-edits.mjs(CI の PR だけ)
//
// 2026-12-15: #1473 は横の欄の「💾 HTML」「📊 マーケ」を直したつもりで、どの束にも入っていない
//   extension-youtube/src/sidepanel-entry.js と src/lib/youtube/ytReportHtml.js だけを書き換えていた
//   (利用者には何も届かなかった。本物の経路は #1489 で直した)。#1276 も同じ ytReportHtml.js だけの修正だった。
//   入口1つを見張る ytUnbuiltEntryGuard.test.js を、src/ ・extension/ ・extension-youtube/src の全部へ広げる。

/** 見張るフォルダ。ここのプログラムは、どれかの束(拡張・サイト・api・Node のスクリプト)に入っているはず */
export const GUARDED_PREFIXES = Object.freeze(['src/', 'extension/', 'extension-youtube/src/']);

const CODE_RE = /\.(?:m?js|cjs|jsx|ts|tsx)$/;
const TEST_LIKE_RE = /\.(?:test|spec)\.|\/__tests__\/|\/fixtures\/|\.kit-test\.|\.d\.ts$/;

/** @param {string} p */
export const normPath = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '');

/** テストとテストの部品(fixtures・型の宣言)。束に入らなくてよい。 @param {string} p */
export function isTestLikePath(p) {
  return TEST_LIKE_RE.test(normPath(p));
}

/** 見張る対象のプログラムか(テスト・dist は除く)。 @param {string} p */
export function isGuardedCodePath(p) {
  const s = normPath(p);
  if (!CODE_RE.test(s) || isTestLikePath(s)) return false;
  if (s.startsWith('extension/dist/')) return false;
  return GUARDED_PREFIXES.some((pre) => s.startsWith(pre));
}

/**
 * extension/ に手で置いて、束を通さずに読ませているプログラム(manifest・画面の <script>・裏方の importScripts)。
 * @param {{ manifest: any, htmlTexts: string[], backgroundText: string }} input
 * @returns {Set<string>} `extension/<相対パス>` の集まり
 */
export function extensionHandScripts({ manifest, htmlTexts, backgroundText }) {
  /** @type {Set<string>} */
  const out = new Set();
  const add = (/** @type {unknown} */ rel) => {
    const s = normPath(String(rel || '').trim()).replace(/^\//, '');
    if (!s || /^[a-z]+:/i.test(s)) return; // http: 等の外のものは数えない
    out.add(`extension/${s}`);
  };
  add(manifest?.background?.service_worker);
  for (const cs of Array.isArray(manifest?.content_scripts) ? manifest.content_scripts : []) {
    for (const js of Array.isArray(cs?.js) ? cs.js : []) add(js);
  }
  for (const html of htmlTexts || []) {
    for (const m of String(html).matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) add(m[1]);
  }
  for (const m of String(backgroundText || '').matchAll(/importScripts\(\s*['"]([^'"]+)['"]\s*\)/g)) add(m[1]);
  return out;
}

/**
 * PR で足した・直したファイルのうち、見張る対象なのにどの束にも入っていないもの。
 * @param {{ changed: string[], reachable: Set<string>, allow: Record<string, string> }} input
 * @returns {string[]}
 */
export function findUnbuiltEdits({ changed, reachable, allow }) {
  return [...new Set((changed || []).map(normPath))]
    .filter((p) => isGuardedCodePath(p) && !reachable.has(p) && !Object.prototype.hasOwnProperty.call(allow, p))
    .sort();
}

/**
 * どの束にも入っていないのに、一覧(allow・known)に載っていないファイル。PR の差分に関係なく見る。
 *   前は書き換えたときだけ止めていたので、使われなくなった画面と部品がテストだけに守られて残っていた(2026-12-28)。
 *   テストが読む本体はここで必ず束に入っている物になる(入っていなければ、そのファイルがここで赤になる)。
 * @param {{ all: string[], reachable: Set<string>, allow: Record<string, string>, known: readonly string[] }} input
 * @returns {string[]}
 */
export function findStrayUnbuilt({ all, reachable, allow, known }) {
  const listed = new Set([...Object.keys(allow), ...known]);
  return all.map(normPath).filter((p) => isGuardedCodePath(p) && !reachable.has(p) && !listed.has(p)).sort();
}

/**
 * 製品のプログラムのどこからも呼ばれていない export 関数(テストだけが呼ぶ・誰も呼ばない)。名前で数えるので、
 *   同じ名前がほかにあると見逃す。見つけたら消すか、使う所から呼ぶ。テスト用と名前で分かる物(…ForTest)は除く。
 * @param {Record<string, string>} sources ファイル → 中身(束に入っている物だけ・テストは含めない)
 * @returns {Array<{ path: string, name: string }>}
 */
export function findUncalledExports(sources) {
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Array<{ path: string, name: string }>} */
  const exported = [];
  for (const [path, text] of Object.entries(sources)) {
    const code = String(text).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
    for (const m of code.matchAll(/[A-Za-z_$][\w$]*/g)) seen.set(m[0], (seen.get(m[0]) || 0) + 1);
    for (const m of code.matchAll(/^export (?:async )?function\*? ([A-Za-z_$][\w$]*)/gm)) exported.push({ path, name: m[1] });
  }
  return exported.filter(({ name }) => seen.get(name) === 1 && !/ForTests?$/.test(name));
}

/**
 * 許可一覧の古い行(束に入った・消えた・理由が無い)。一覧は減らすだけにするため、古い行は消させる。
 * @param {{ allow: Record<string, string>, reachable: Set<string>, exists: Set<string> }} input
 * @returns {Array<{ path: string, why: string }>}
 */
export function staleAllowEntries({ allow, reachable, exists }) {
  /** @type {Array<{ path: string, why: string }>} */
  const out = [];
  for (const [p, reason] of Object.entries(allow)) {
    if (!exists.has(p)) out.push({ path: p, why: 'ファイルが無い' });
    else if (reachable.has(p)) out.push({ path: p, why: '束に入った' });
    else if (!String(reason || '').trim()) out.push({ path: p, why: '理由が空' });
  }
  return out;
}

/**
 * 赤のときの説明(日本語)。
 * @param {string[]} bad
 * @returns {string}
 */
export function formatUnbuiltReport(bad) {
  return [
    `[check-unbuilt-edits] どの束にも入っていないファイルを書き換えています(${bad.length} 件):`,
    ...bad.map((p) => `  - ${p}`),
    '',
    '  このファイルは拡張・サイト・api・Node のスクリプトのどれからも読まれていません。直しても利用者には何も届きません。',
    '  - 画面や動きを直したいなら、本物の経路を直す(例: YouTube の横の欄は sidepanel-nico-entry.js = popup-entry.js + ytNicoShim.js)。',
    '  - 新しく作った部品なら、使う所から import してから出す。',
    '  - 使っていないファイルなら、書き換えずに消す。',
    '  - どうしても束の外のまま直す必要があるなら、scripts/check-unbuilt-edits.mjs の ALLOW に理由つきで書く。',
  ].join('\n');
}
