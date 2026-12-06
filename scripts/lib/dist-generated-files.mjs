// master へマージしたあと release-on-master.yml が作り直すビルド生成物の正本。
//
// ■ なぜ PR に入れないか
//   extension/dist/*・app/dist/*・.dist-fingerprint.json 等はソースから機械で決まる。
//   PR ごとに再生成して持ち込むと、master が 1 つ進むたびにほかの全 PR が dist 差分で競合する。
//   PR ではソースだけを扱い、マージ後に release bot が build して master へ取り込む。
//
// ■ 守る場所(どれもこの正本を参照する)
//   - .husky/pre-commit … ステージにあれば自動で外す(RELEASE_BOT=1・マージ中は除く)
//   - .husky/pre-push   … PR ブランチでは持ち込み禁止、master/release/* では鮮度一致を検査
//   - CI(ci.yml)        … PR 差分にあれば赤、build 後は作業ツリーの鮮度と動作を検証

/** 完全一致で生成物とみなすファイル */
export const DIST_GENERATED_FILES = Object.freeze([
  '.dist-fingerprint.json',
  'scripts/vercel-site-inputs.json',
  'tsuioku-no-kirameki/changelog.html'
]);

/** この配下はすべてビルド生成物(下の例外を除く) */
export const DIST_GENERATED_PREFIXES = Object.freeze([
  'extension/dist/',
  'app/dist/'
]);

/** 正規表現で生成物とみなすファイル(scripts/youtube-build.mjs の生成 HTML) */
export const DIST_GENERATED_PATTERNS = Object.freeze([
  /^extension\/yt-[^/]+\.html$/
]);

/** 生成物配下でも手管理として除外するファイル */
export const DIST_GENERATED_EXCEPTIONS = Object.freeze([
  'extension/dist/.gitkeep'
]);

/** build.mjs が指紋行だけを書き換える手編集ソースファイル */
export const SW_STAMP_FILE = 'extension/background.js';

const SW_STAMP_LINE_RE = /^\/\/ nls-sw-fingerprint: [0-9a-z]*\r?$/im;

/** @param {string} p */
export function normalizeRepoPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\.\//, '');
}

/** @param {string} p リポ相対パス */
export function isDistGenerated(p) {
  const s = normalizeRepoPath(p);
  if (!s || DIST_GENERATED_EXCEPTIONS.includes(s)) return false;
  if (DIST_GENERATED_FILES.includes(s)) return true;
  if (DIST_GENERATED_PREFIXES.some((prefix) => s.startsWith(prefix))) return true;
  return DIST_GENERATED_PATTERNS.some((re) => re.test(s));
}

/** @param {string} text */
export function extractSwStampLine(text) {
  const m = SW_STAMP_LINE_RE.exec(String(text ?? ''));
  return m ? m[0].replace(/\r$/, '') : '';
}

/** @param {string} text */
export function stripSwStampLine(text) {
  return String(text ?? '').replace(/^\/\/ nls-sw-fingerprint: [0-9a-z]*\r?\n?/im, '');
}

/**
 * extension/background.js の差分が nls-sw-fingerprint 行だけか判定する。
 * @param {string} baseText
 * @param {string} headText
 */
export function isSwStampOnlyDiff(baseText, headText) {
  if (baseText === headText) return false;
  return stripSwStampLine(baseText) === stripSwStampLine(headText);
}

/**
 * extension/background.js の nls-sw-fingerprint 行が base から変わっているか判定する。
 * @param {string} baseText
 * @param {string} headText
 */
export function hasSwStampChanged(baseText, headText) {
  const a = extractSwStampLine(baseText);
  const b = extractSwStampLine(headText);
  return Boolean(a && b && a !== b);
}
