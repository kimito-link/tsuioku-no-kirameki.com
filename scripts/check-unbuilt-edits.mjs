/**
 * check-unbuilt-edits.mjs — PR が「どの束にも入っていないファイル」を書き換えていたら止める。
 *
 * 2026-12-15: #1473 は YouTube の横の欄を直したつもりで、どの束にも入っていない
 *   extension-youtube/src/sidepanel-entry.js と src/lib/youtube/ytReportHtml.js だけを書き換えていた。
 *   レビューも CI も緑のまま、利用者には何も届かなかった(本物の経路は #1489 で直した)。
 *   見張りは ytUnbuiltEntryGuard.test.js の入口2つだけだったので、src/ ・extension/ ・extension-youtube/src の全部へ広げる。
 *
 * 「束に入っている」= 次のどれかから import でたどれる:
 *   1. scripts/build.mjs の全部の束(本体に同梱する YouTube 版を含む)。esbuild の metafile の入力を
 *      build.mjs が .dist-fingerprint.json の inputs に書いている(★build はここでは走らせない。CI は直前の
 *      `npm run verify` が build する)。指紋がソースと合わなければ「先に build」で止める。
 *   2. api/*.js(Vercel)。build.mjs と同じ esbuild の metafile(書き出しはしない)。
 *   3. 単体の YouTube 版(scripts/build-youtube-ext.mjs)だけにある束。同上。
 *   4. scripts/ ・tools/ の Node のスクリプト(Actions の集計・ビルドの道具)。同上。
 *   5. extension/manifest.json・extension/*.html の <script>・extension/background.js の importScripts。
 *
 * 使い方:
 *   node scripts/check-unbuilt-edits.mjs --base HEAD^1   PR の差分を見る(CI。先に npm run build)
 *   npm run check:unbuilt-edits                         手元(origin/master から分かれた後の差分。先に npm run build)
 *   node scripts/check-unbuilt-edits.mjs --list          束に入っていないファイルの一覧(テストを除く・常に exit 0)
 *   node scripts/check-unbuilt-edits.mjs --selftest      毒を入れて赤になるか
 */
import * as esbuild from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprintText } from '../src/lib/distFingerprint.js';
import {
  extensionHandScripts,
  findUnbuiltEdits,
  formatUnbuiltReport,
  isGuardedCodePath,
  normPath,
  staleAllowEntries
} from './lib/unbuilt-edits.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TAG = '[check-unbuilt-edits]';

/**
 * 束に入っていないが、書き換えてよいファイル → 理由。
 * ★減らすだけ(束に入った・消したら行も消す。古い行はこの検査が赤にする)。
 *   画面や動きを直すつもりで足さない。直すなら本物の経路を直す。
 * @type {Record<string, string>}
 */
const ALLOW = Object.freeze({
  'src/lib/instrumentSpec.js': 'テストが読む計器の台帳(instrumentSpecCoverage.test.js)。製品には入らない',
  'src/lib/diagChannelRegistry.js': 'テストが読む計器チャンネルの台帳(diagChannelRegistry.contract.test.js)。製品には入らない',
  'src/lib/liveviewMirrorSections.js': 'テストが読む③WEB丸写しの配線の台帳(liveviewMirrorSections.wiring.test.js)。製品には入らない',
  'src/lib/timeAuthorityRegistry.js': 'テストが読む時点フィールドの凍結リスト(timeAuthorityRegistry.test.js)。製品には入らない'
});

/** @param {string[]} args @param {import('node:child_process').ExecFileSyncOptionsWithStringEncoding} [opt] */
function git(args, opt = {}) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opt });
}

/** @returns {string[]} */
function trackedFiles() {
  return git(['ls-files', '-z']).split('\0').filter(Boolean);
}

/** build.mjs が書いた指紋の inputs。ソースと合わなければ null(=先に build)。 */
function buildInputsIfFresh() {
  const sidecarPath = join(ROOT, '.dist-fingerprint.json');
  if (!existsSync(sidecarPath)) return null;
  const sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8'));
  const inputs = Array.isArray(sidecar.inputs) ? sidecar.inputs.map(normPath) : [];
  if (!inputs.length || inputs.some((p) => !existsSync(join(ROOT, p)))) return null;
  const blobs = git(['hash-object', '--stdin-paths'], { input: inputs.join('\n') + '\n' }).trim().split('\n');
  if (blobs.length !== inputs.length) return null;
  const fp = createHash('sha256')
    .update(fingerprintText({ mode: sidecar.mode, entries: inputs.map((path, i) => ({ path, blob: blobs[i] })) }))
    .digest('hex');
  return fp === sidecar.fingerprint ? inputs : null;
}

/** @param {import('esbuild').BuildOptions} opts @returns {Promise<string[] | null>} */
async function metaInputs(opts) {
  try {
    const r = await esbuild.build({ bundle: true, write: false, metafile: true, logLevel: 'silent', absWorkingDir: ROOT, ...opts });
    return Object.keys(r.metafile?.inputs || {}).map(normPath);
  } catch {
    return null;
  }
}

/** build.mjs の外の束(api・単体の YouTube 版・Node のスクリプト)の入力。 */
async function extraInputs(all) {
  const nodeOpts = { platform: /** @type {const} */ ('node'), format: /** @type {const} */ ('esm'), packages: /** @type {const} */ ('external'), outdir: 'out-unused' };
  const apiEntries = readdirSync(join(ROOT, 'api'))
    .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
    .map((f) => `api/${f}`);
  const { ytBuildTargets } = await import('./youtube-build.mjs');
  const def = { NL_BUILD_ID: '""', NL_DEV_HOTRELOAD: 'false', NL_RELEASE: 'false', NL_BUNDLE_VERSION: '""', NL_STORE_BUILD: 'false' };
  const mergedEntries = new Set(ytBuildTargets({ merged: true, define: def }).flatMap((t) => t.entryPoints));
  const standaloneOnly = ytBuildTargets({ merged: false, define: def }).filter((t) => !t.entryPoints.every((e) => mergedEntries.has(e)));
  const scriptEntries = all.filter((p) => /^(?:scripts|tools)\//.test(p) && /\.(?:m?js|cjs)$/.test(p) && !/\.test\./.test(p));
  const jobs = [
    metaInputs({ entryPoints: apiEntries, ...nodeOpts }),
    ...standaloneOnly.map((t) => metaInputs({ format: 'iife', ...t })),
    ...scriptEntries.map((e) => metaInputs({ entryPoints: [e], ...nodeOpts }))
  ];
  const results = await Promise.all(jobs);
  if (!results[0]) throw new Error('api/*.js の esbuild が失敗した');
  return { inputs: results.flatMap((r) => r || []), scriptFailures: results.filter((r) => !r).length };
}

/** 束に入っているファイルの集まり。 */
async function reachableSet() {
  const buildInputs = buildInputsIfFresh();
  if (!buildInputs) {
    console.error(`${TAG} .dist-fingerprint.json が今のソースと合いません。先に npm run build を走らせてください。`);
    process.exit(2);
  }
  const all = trackedFiles();
  const extra = await extraInputs(all);
  const ext = join(ROOT, 'extension');
  const hand = extensionHandScripts({
    manifest: JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')),
    htmlTexts: readdirSync(ext).filter((f) => f.endsWith('.html')).map((f) => readFileSync(join(ext, f), 'utf8')),
    backgroundText: readFileSync(join(ext, 'background.js'), 'utf8')
  });
  const reachable = new Set([...buildInputs, ...extra.inputs, ...hand]);
  return { reachable, all, scriptFailures: extra.scriptFailures };
}

function selftest() {
  /** @type {string[]} */
  const fails = [];
  const reachable = new Set(['src/extension/popup-entry.js', 'src/lib/a.js', 'extension/background.js']);
  const allow = { 'src/lib/registry.js': 'テストが読む台帳' };
  const bad = findUnbuiltEdits({
    changed: [
      'extension-youtube/src/sidepanel-entry.js', // 毒: 束に入らない入口(#1473)
      'src/lib/youtube/ytReportHtml.js', // 毒: そこからしか使われない部品
      'src/lib/a.js',
      'src/lib/a.test.js',
      'src/lib/youtube/fixtures/x.js',
      'extension/dist/popup.js',
      'src/lib/registry.js',
      'docs/x.md',
      'scripts/x.mjs'
    ],
    reachable,
    allow
  });
  if (bad.join(',') !== 'extension-youtube/src/sidepanel-entry.js,src/lib/youtube/ytReportHtml.js') fails.push(`findUnbuiltEdits: ${bad.join(',')}`);
  const stale = staleAllowEntries({
    allow: { 'src/lib/a.js': '理由', 'src/lib/gone.js': '理由', 'src/lib/empty.js': ' ' },
    reachable,
    exists: new Set(['src/lib/a.js', 'src/lib/empty.js'])
  });
  if (stale.map((s) => s.path).sort().join(',') !== 'src/lib/a.js,src/lib/empty.js,src/lib/gone.js') fails.push(`staleAllowEntries: ${JSON.stringify(stale)}`);
  const hand = extensionHandScripts({
    manifest: { background: { service_worker: 'background.js' }, content_scripts: [{ js: ['dist/c.js'] }] },
    htmlTexts: ['<script src="guard.js"></script><script src="https://x/y.js"></script>'],
    backgroundText: "importScripts('dist/sw.js');"
  });
  if ([...hand].sort().join(',') !== 'extension/background.js,extension/dist/c.js,extension/dist/sw.js,extension/guard.js') fails.push(`extensionHandScripts: ${[...hand].join(',')}`);
  if (fails.length) {
    console.error(`${TAG} ★selftest 失敗(検知が効いていません):\n  ${fails.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`${TAG} selftest OK`);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--selftest')) return selftest();
  const t0 = Date.now();
  const { reachable, all, scriptFailures } = await reachableSet();
  const exists = new Set(all);
  if (argv.includes('--list')) {
    const list = all.filter((p) => isGuardedCodePath(p) && !reachable.has(p));
    for (const p of list) console.log(`${p}${ALLOW[p] ? `  (許可: ${ALLOW[p]})` : ''}`);
    console.log(`${TAG} 束に入っていない ${list.length} 件(テストを除く)`);
    return;
  }
  const bi = argv.indexOf('--base');
  const base = bi >= 0 ? argv[bi + 1] : '';
  if (!base) {
    console.error(`${TAG} --base <ref> を指定してください(CI: --base HEAD^1)`);
    process.exit(2);
  }
  const changed = git(['diff', '--name-only', '--diff-filter=d', '-z', `${base}...HEAD`]).split('\0').filter(Boolean);
  const stale = staleAllowEntries({ allow: ALLOW, reachable, exists });
  const bad = findUnbuiltEdits({ changed, reachable, allow: ALLOW });
  // 健全さ: 本物の入口が束に入っていると数えられているか(数え方が壊れて全部緑になるのを防ぐ)
  const mustReach = ['src/extension/popup-entry.js', 'extension-youtube/src/sidepanel-nico-entry.js', 'extension/background.js'];
  const broken = mustReach.filter((p) => !reachable.has(p));
  if (broken.length) {
    console.error(`${TAG} 数え方が壊れています(本物の入口が束に入っていない扱い): ${broken.join(', ')}`);
    process.exit(1);
  }
  if (stale.length) {
    console.error(`${TAG} ALLOW の古い行を消してください:\n${stale.map((s) => `  - ${s.path}(${s.why})`).join('\n')}`);
  }
  if (bad.length) console.error(formatUnbuiltReport(bad));
  if (stale.length || bad.length) process.exit(1);
  const note = scriptFailures ? `・束ねられなかったスクリプト ${scriptFailures} 本は数えていない` : '';
  console.log(`${TAG} OK(変更 ${changed.length} 件・束に入っているファイル ${reachable.size} 件・${Date.now() - t0}ms${note})`);
}

await main();
