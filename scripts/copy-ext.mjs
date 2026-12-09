/**
 * copy-ext.mjs — 検証した拡張を配布先(既定は defaultDestination())へ入れ替える。自己更新キットは無改変。
 *
 * ★2026-12-06 りんく「めんどうくさい・毎回この方法しかない?」: Chrome を開いたままでも入れ替える(既定)。
 *   入れ替えは「一時フォルダに全部作って照合 → フォルダごと rename で差し替え」なので、Chrome が途中の
 *   半端なファイルを読むことはない。動いている拡張は自己更新(src/extension/self-update.js・2分おき)が
 *   新しい manifest の版を見つけて chrome.runtime.reload() し、そこで本体も新版に揃う(10/28 に本番で実証)。
 *   それまでの最大2分は「新しく開いた拡張の画面だけ新版」になりうるため、画面側が版ずれを見つけたら
 *   すぐ見回りを頼む(NL_SELF_UPDATE_CHECK_NOW・background.js)。りんくは 10/26 に「視聴中でも入れ替えてよい」と決めている。
 *   Windows で Chrome がファイルを読んでいる瞬間は rename が EPERM/EBUSY になるので、少し待って何度かやり直す。
 *   旧来の「ブラウザを閉じてから配る」は --require-closed(または NL_EXT_REQUIRE_CLOSED=1)で残す。
 */
import { existsSync, readFileSync, readdirSync, lstatSync, mkdirSync, mkdtempSync, rmSync, renameSync, cpSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { decideBrowserBusy, listBrowserProcesses, readProfileHasExtension, recordBusyStop } from './browser-guard.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Git hookのローカル環境は別repo/worktreeへ持ち込まない。認証設定は保持する。 */
export function isolatedGitEnvironment(env = process.env) {
  const clean = { ...env };
  const local = new Set(['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
    'GIT_PREFIX', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    'GIT_CONFIG', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS', 'GIT_GRAFT_FILE',
    'GIT_IMPLICIT_WORK_TREE', 'GIT_INTERNAL_SUPER_PREFIX', 'GIT_NO_REPLACE_OBJECTS', 'GIT_REPLACE_REF_BASE', 'GIT_NAMESPACE', 'GIT_SHALLOW_FILE']);
  for (const key of Object.keys(clean)) {
    if (local.has(key.toUpperCase()) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/i.test(key)) delete clean[key];
  }
  return clean;
}

export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** 既定の場所にプロファイルを持つブラウザ(%LOCALAPPDATA% からの相対)。ここに無い名前は場所が分からないので止める側に倒す。 */
const DEFAULT_USER_DATA = {
  'chrome.exe': 'Google/Chrome/User Data',
  'msedge.exe': 'Microsoft/Edge/User Data',
  'brave.exe': 'BraveSoftware/Brave-Browser/User Data',
  'chromium.exe': 'Chromium/User Data',
  'vivaldi.exe': 'Vivaldi/User Data',
};
const BROWSER_EXE = ['chrome.exe', 'chromium.exe', 'msedge.exe', 'brave.exe', 'vivaldi.exe', 'opera.exe', 'headless_shell.exe'];

/** そのプロセスが使っているプロファイルの親フォルダ。分からなければ null。 */
export function userDataDirOf(proc, localAppData) {
  const name = String(proc?.Name || '').toLowerCase();
  const cmd = proc?.CommandLine;
  if (typeof cmd !== 'string' || !cmd) return null; // 読めない=判定不能
  const m = cmd.match(/--user-data-dir=(?:"([^"]+)"|(\S+))/);
  if (m) return resolve(m[1] || m[2]);
  const rel = DEFAULT_USER_DATA[name];
  return rel && localAppData ? resolve(localAppData, rel) : null;
}

/**
 * プロファイルの親フォルダの中に、配布先を読み込んでいるプロファイルがあるか。
 * 読めないときは例外(=判定不能で止める)。フォルダが無いときも止める側に倒す。
 */
export function profilesLoadExtension(root, destination, { exists = existsSync, list = readdirSync, read = readFileSync } = {}) {
  if (!exists(root)) return true;
  const abs = resolve(destination);
  const needles = [JSON.stringify(abs).slice(1, -1), abs.replace(/\\/g, '/')].map((s) => s.toLowerCase());
  for (const entry of list(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const file of ['Secure Preferences', 'Preferences']) {
      const path = join(root, entry.name, file);
      if (!exists(path)) continue;
      const text = String(read(path, 'utf8')).toLowerCase();
      if (needles.some((n) => text.includes(n))) return true;
    }
  }
  return false;
}

/**
 * 配布先の拡張を読み込んでいる(かもしれない)ブラウザだけを返す。
 * AI の試験用(--user-data-dir が別の場所)や拡張の入っていないブラウザは数えない(Issue #867)。
 */
export function blockingBrowsers(procs, { destination, localAppData, loadsExtension = profilesLoadExtension }) {
  const cache = new Map();
  return procs.filter((proc) => {
    if (!BROWSER_EXE.includes(String(proc?.Name || '').toLowerCase())) return false;
    const root = userDataDirOf(proc, localAppData);
    if (!root) return true;
    const key = root.toLowerCase();
    if (!cache.has(key)) cache.set(key, loadsExtension(root, destination));
    return cache.get(key);
  });
}

function defaultDestination() {
  return process.env.NL_EXT_DEST || 'C:/nicolive-ext';
}

/**
 * 判定不能も停止する。ブラウザに接続せず、プロセスとプロファイルの設定ファイルだけを調べる。
 * 判定の本体は browser-guard.mjs(web-ios-android の正本の意図的な複製・Issue #867 / web-ios-android#344)。
 * 止めるのは配布先を読み込んでいるプロファイルのブラウザだけ。一時フォルダ・AI の作業フォルダ(ai-scratch)・puppeteer/Playwright・
 * 拡張の入っていないブラウザ(Brave など)は数えない。常駐だけの普段の Chrome はまだ止める側。
 * 戻り値は { busy, blocking, ignored }(assertBrowserClosed は busy を見る)。一覧が取れなければ例外=止める。
 */
export function browserIsRunning(destination = defaultDestination(), { list = listBrowserProcesses, hasExtension = readProfileHasExtension, env = process.env } = {}) {
  const decision = decideBrowserBusy(list(), {
    extensionDir: destination,
    localAppData: env.LOCALAPPDATA || '',
    tempDirs: [tmpdir(), env.TEMP, env.TMP].filter(Boolean),
    profileHasExtension: (dir) => hasExtension(dir, destination),
  });
  for (const b of decision.blocking) console.error(`止める: ${b.name}(${b.pid ?? '?'}) ${b.reason}`);
  return decision;
}

export function assertBrowserClosed(check = browserIsRunning) {
  const result = check();
  // check は真偽値か { busy, blocking } を返す(browserIsRunning は後者)。
  const busy = result && typeof result === 'object' ? Boolean(result.busy) : Boolean(result);
  if (busy) {
    const e = new Error('ブラウザ使用中: 視聴・記録中の版混在を防ぐため配布を保留します。配布先の拡張を読み込んでいる Chrome 等を完全終了してから再試行してください。');
    e.code = 'BROWSER_BUSY';
    e.blocking = result && typeof result === 'object' && Array.isArray(result.blocking) ? result.blocking : [];
    throw e;
  }
}

/** copy:ext が「ブラウザ使用中」で止まった回数の記録先(gitignore 済み・Issue #867 の週次集計に使う)。 */
export const BUSY_STOP_STATE = join(repoRoot, '.agent', 'copy-ext-stops.json');

/** BROWSER_BUSY で止まった1回を記録する。記録の失敗で本来のエラーを隠さない。 */
export function recordCopyExtBusyStop(error, { stateFile = BUSY_STOP_STATE, now = () => new Date(), record = recordBusyStop } = {}) {
  if (error?.code !== 'BROWSER_BUSY') return null;
  try { return record(stateFile, { at: now().toISOString(), blocking: error.blocking || [] }); }
  catch (e) { console.warn(`止まった回数を記録できません: ${e?.message || e}`); return null; }
}

function inside(parent, child) {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** 削除・rename前に絶対パスと祖先を検証。junction/symlinkを辿って別フォルダを壊さない。 */
function assertPlainPath(path) {
  let current = resolve(path);
  for (;;) {
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) throw new Error(`リンク先への配布は禁止: ${current}`);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
}

function manifest(dir) {
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  if (!/^\d+(\.\d+){1,3}$/.test(m.version || '') || typeof m.key !== 'string' || !m.key || m.update_url) throw new Error(`開発版manifestを確認できません: ${dir}`);
  return m;
}

/** 全配布ファイルを照合。リンクは拒否する(外部ファイルを配布しない)。 */
export function snapshot(dir, ignoreLocalSounds = false) {
  assertPlainPath(dir);
  const files = {};
  function walk(folder, prefix = '') {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      const name = `${prefix}${entry.name}`;
      if (entry.isSymbolicLink()) throw new Error(`配布物にリンクがあります: ${name}`);
      if (ignoreLocalSounds && name === 'sound/custom') continue;
      if (entry.isDirectory()) walk(path, `${name}/`);
      else if (entry.isFile()) files[name] = createHash('sha256').update(readFileSync(path)).digest('hex');
      else throw new Error(`通常ファイルでない配布物: ${name}`);
    }
  }
  walk(dir);
  return JSON.stringify(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
}

function copyTree(source, target) {
  if (process.platform !== 'win32') return cpSync(source, target, { recursive: true });
  const r = spawnSync('robocopy', [source, target, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:1', '/W:1'], { stdio: 'ignore', windowsHide: true });
  if (r.status === null || r.status >= 8) throw new Error(`robocopy失敗(exit=${r.status})`);
}

/** 2回のrenameは単一のatomic操作ではない。失敗時は旧フォルダを復元する。 */
/**
 * 配布先の親フォルダを用意する。既にあるなら何もしない。
 * Node 22 の Windows では mkdirSync('C:\\', { recursive: true }) がドライブ直下で EPERM を投げる
 * (2026-11-30 実機で copy:ext が止まった)。ドライブ直下は必ず存在するので作らない。
 */
export function ensureParentDir(destination, { exists = existsSync, makeDir = mkdirSync } = {}) {
  const parent = dirname(resolve(destination));
  if (dirname(parent) === parent || exists(parent)) return false;
  makeDir(parent, { recursive: true });
  return true;
}

/** Windows で Chrome がファイルを読んでいる瞬間の rename 失敗(EPERM/EBUSY/EACCES)だけ、少し待ってやり直す。 */
export const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
export function renameWithRetry(rename, from, to, { attempts = 20, waitMs = 250, sleep = sleepSync } = {}) {
  for (let i = 1; ; i++) {
    try { return rename(from, to); }
    catch (e) {
      if (i >= attempts || !RETRYABLE_RENAME_CODES.has(e?.code)) throw e;
      sleep(waitMs);
    }
  }
}
function sleepSync(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

/** 配布先を読み込んでいるブラウザが動いているか(報告用)。調べられなければ null。 */
function browserBusyForReport(isBrowserRunning, destination) {
  try {
    const r = isBrowserRunning(destination);
    return r && typeof r === 'object' ? Boolean(r.busy) : Boolean(r);
  } catch { return null; }
}

export function copyExtension({ source, destination, isBrowserRunning = browserIsRunning, copy = copyTree, rename = renameSync, verify = snapshot, remove = rmSync, requireClosed = false, renameRetry = {}, revertTo = '' }) {
  const swap = (from, to) => renameWithRetry(rename, from, to, renameRetry);
  source = resolve(source);
  destination = resolve(destination);
  const backup = `${destination}.old`;
  if (inside(source, destination) || inside(destination, source) || inside(backup, source) || inside(source, backup) || dirname(destination) === destination) throw new Error('コピー元とコピー先・退避先が重なっています。');
  if (/onedrive|resilio|dropbox|google drive/i.test(destination)) throw new Error('同期フォルダへの配布は禁止です。');
  for (const path of [source, destination, backup]) assertPlainPath(path);
  // 既定は Chrome を開いたままで入れ替える(自己更新が2分以内に本体を読み直す)。閉じてから配りたい時だけ requireClosed。
  const browserRunning = requireClosed ? (assertBrowserClosed(() => isBrowserRunning(destination)), false) : browserBusyForReport(isBrowserRunning, destination);
  ensureParentDir(destination);
  const lock = `${destination}.deploy-lock`;
  assertPlainPath(lock);
  mkdirSync(lock); // 排他。残存lockを勝手に削除しない。
  let staging;
  let moved = false;
  let installed = false;
  let older = false;
  let dst = null;
  try {
    if (existsSync(backup)) {
      // 前回プロセスがrename間で中断した場合、まず旧版を復元して停止する。
      if (!existsSync(destination)) swap(backup, destination);
      throw new Error('前回配布の退避が残っています。旧版と配布先を確認してから再試行してください。');
    }
    const src = manifest(source);
    dst = existsSync(destination) ? manifest(destination) : null;
    if (dst && dst.key !== src.key) throw new Error('拡張の公開鍵が一致しません。');
    // 古い版を置けるのは、追従先の固定(scripts/lib/follow-target.mjs)が名指しした版だけ。
    older = Boolean(dst) && compareVersions(src.version, dst.version) < 0;
    if (older && revertTo !== src.version) throw new Error('古い版への上書きは禁止です。戻すときは追従先を known-good のタグに固定してください(scripts/follow-target.mjs)。');
    const expected = snapshot(source);
    if (dst && compareVersions(src.version, dst.version) === 0) {
      if (snapshot(destination, !existsSync(join(source, 'sound/custom'))) === expected) return { action: 'same', version: src.version };
      throw new Error('同じ版番号で中身が異なります。自己更新は発火しないため配布しません。');
    }
    staging = mkdtempSync(`${destination}.staging-`);
    copy(source, staging);
    if (snapshot(source) !== expected || verify(staging) !== expected) throw new Error('配布内容の照合に失敗しました。旧版を保持します。');
    if (requireClosed) assertBrowserClosed(() => isBrowserRunning(destination)); // コピー中にChromeが起動したら旧版のまま保留。
    if (dst) { swap(destination, backup); moved = true; }
    swap(staging, destination);
    installed = true;
    staging = undefined;
    if (verify(destination) !== expected) throw new Error('切替後の照合に失敗しました。');
    // 旧版固有のローカル音源は配布物の照合後に引き継ぐ。外部ダウンロードはしない。
    const custom = join(backup, 'sound', 'custom');
    if (moved && existsSync(custom)) {
      snapshot(custom); // 音源にもリンクを許さない。
      const customHash = snapshot(custom);
      const targetCustom = join(destination, 'sound', 'custom');
      copy(custom, targetCustom);
      if (snapshot(targetCustom) !== customHash) throw new Error('ローカル音源の照合に失敗しました。');
    }
  } catch (error) {
    try {
      if (installed) remove(destination, { recursive: true, force: true });
      if (moved) swap(backup, destination);
    } catch (restoreError) {
      throw new AggregateError([error, restoreError], `復元失敗。旧版は ${backup} に保持されています。ブラウザを起動せず復元してください。`);
    }
    throw error;
  } finally {
    if (staging && existsSync(staging)) rmSync(staging, { recursive: true, force: true });
    rmSync(lock, { recursive: true });
  }
  // 新版の照合完了後だけ退避を消す。cleanup失敗は配布の失敗・rollbackと混同しない。
  if (moved) {
    try { rmSync(backup, { recursive: true }); }
    catch { console.warn(`配布済み。退避の削除に失敗: ${backup}`); }
  }
  return { action: 'copied', version: manifest(destination).version, browserRunning, ...(older ? { revertedFrom: dst.version } : {}) };
}

/** 配布結果に添える「動いている拡張にいつ効くか」。 */
export function runtimeNote(result) {
  if (result?.action !== 'copied') return '変更なし';
  if (result.browserRunning === true) return 'Chrome は開いたまま。自己更新で2分以内に新版へ入れ替わります(拡張の画面を前面で使っている間は待ちます)';
  if (result.browserRunning === false) return '次回 Chrome 起動時に新版を読み込みます';
  return 'Chrome が開いていれば自己更新で2分以内、閉じていれば次回起動時に新版を読み込みます';
}

/** 閉じてから配る旧来の動きを選んだか(--require-closed / NL_EXT_REQUIRE_CLOSED=1)。 */
export function wantsRequireClosed(argv = process.argv, env = process.env) {
  return argv.includes('--require-closed') || env.NL_EXT_REQUIRE_CLOSED === '1';
}

export function checkSourceFresh(root = repoRoot) {
  const r = spawnSync(process.execPath, [join(root, 'scripts/check-dist-fresh.mjs')], { cwd: root, stdio: 'inherit', env: isolatedGitEnvironment() });
  if (r.status !== 0) throw new Error('ビルドの鮮度検証に失敗しました。配布しません。');
}

async function main() {
  const checkOnly = process.argv.includes('--check-idle');
  const requireClosed = wantsRequireClosed();
  if (checkOnly || requireClosed) {
    try { assertBrowserClosed(); }
    catch (e) { if (!checkOnly) recordCopyExtBusyStop(e); throw e; }
    if (checkOnly) return;
  }
  checkSourceFresh();
  const destination = defaultDestination();
  let result;
  try { result = copyExtension({ source: join(repoRoot, 'extension'), destination, requireClosed }); }
  catch (e) { recordCopyExtBusyStop(e); throw e; }
  console.log(JSON.stringify({ ...result, destination: resolve(destination), runtime: runtimeNote(result) }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => {
  console.error(e.message);
  process.exitCode = e.code === 'BROWSER_BUSY' ? 2 : 1;
});
