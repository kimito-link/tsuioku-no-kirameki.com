#!/usr/bin/env node
/**
 * check-layer.mjs — ★`src/lib` が「純粋ロジックの箱」であり続けることを機械で守る。
 *
 * ───────────────────────────────────────────────────────────────────────────
 * ■ ★ユーザーの要求(2026-08-21)がこの検査の出発点
 *   「AIが見ても人間が見ても分かるコード構成がほしい。
 *     他のプログラムをAIに(こう)したいと伝えても、すぐに理解できる気がします」
 *
 * ■ ★実測で分かったこと(推測ではない)
 *   `src/lib` は 719ファイル・平均37行で、**大半が既に純粋関数**だった。
 *   さらに **lib→entry の逆流 import は 0件**＝層構造は既に事実として守られている。
 *   ★つまり問題は「守られていない」ことではなく **「守られている事実がどこにも書かれていない」** こと。
 *   → 書いたもの(`src/lib/AGENTS.md`)が**腐らないように**この検査を置く。
 *
 * ■ ★なぜ dependency-cruiser を使わないか(2026-08-21 に実在調査した上での判断)
 *   層ルール+ベースラインを持つ優れたツールだが、★**パスでしか層を認識できない**。
 *   `src/lib` はフラット(サブディレクトリ2個)なので、使うには**719ファイルの移動**が要る。
 *   ★違反0・逆流0の現状で、その移動コストは見合わない。
 *   将来 lib を層別ディレクトリに整理するなら再検討する。
 *
 * ■ 掟(このリポで実際に生き残った仕掛けの形)
 *   ★**ベースライン方式**: 既存の非純粋ファイルは許容し、**新規に増えたら赤**。
 *     生き残った仕掛けは全てこの形(未記入数のラチェット/バンドル予算/storage断線検出)。
 *     死んだのは「オプトインの台帳」＝デフォルト値を用意した瞬間に死ぬ。
 *
 * ■ ★誤検出を出さないための工夫(これが無いと検査が信用されず死ぬ)
 *   1. ブロックコメント `/* … *\/` と行コメントを除く
 *   2. ★**文字列リテラルを潰す**。これが無いと
 *      `writtenBy: 'chrome.tabs.query (…)'`(statusReadPolicy.js)や
 *      changelog 本文の「chrome.downloads で…」を**実コードと誤認**する。
 *      ★実際 2026-08-21 に私はこの誤検出で2件を「違反」と誤って数えた。
 *   3. プロパティ名 `foo.document` を拾わないよう直前の `.` を除外する
 *
 * ■ サブフォルダ（2026-12-08）
 *   以前の走査は src/lib の直下だけだった。サブフォルダの .js は検査の外。
 *   --check は同じルール（*.test.js は除外、コメントと文字列は潰す）で再帰する。
 *   直下の既存例外は IMPURE_BASELINE。サブフォルダの既存例外は
 *   scripts/layer-subfolder-baseline.json（パスと理由。正本はこの1ファイル）。
 *   一覧に無い副作用は赤。副作用が消えた行は stale-baseline で赤にし、行を消す。
 *   一覧は減る方向だけ（足して増やさない）。
 *   scanLibPurity は直下だけのまま。docs/layer-map.html の数字はこれを正本にする。
 *
 * 使い方:
 *   node scripts/check-layer.mjs           一覧を出す(常に exit 0)
 *   node scripts/check-layer.mjs --check   新規の副作用、または stale-baseline があれば exit 1
 * ───────────────────────────────────────────────────────────────────────────
 */
import { readFileSync, readdirSync, statSync, writeFileSync, unlinkSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname, resolve, relative, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { EXIT, computeExitCode, formatProbeReport, runSelfTest } from './lib/instrument-core.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIB = join(ROOT, 'src', 'lib');
const CHECK = process.argv.includes('--check');
/** ★検知器に毒を食わせて赤が出るか確かめる(45リポからの収穫)。 */
const SELFTEST = process.argv.includes('--selftest');

/**
 * ★I/O とみなす入口。ここに載っているものは「純粋ではない」。
 * 直前が `.` や引用符でないこと(プロパティ名・文字列の一部を拾わない)を要求する。
 */
const IO_RE =
  /(?:^|[^\w.'"`])(chrome\.[a-z]\w*|fetch|localStorage|sessionStorage|indexedDB|document|window)\s*[.(]/;

/**
 * ★実コードだけを残す。コメントと文字列リテラルを潰す。
 *
 * @param {string} text
 * @returns {string}
 */
function codeOnly(text) {
  let s = text.replace(/\/\*[\s\S]*?\*\//g, '');
  s = s
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join('\n');
  // ★文字列の中の "chrome.tabs.query" を実コードと誤認しないため潰す。
  s = s.replace(/'(?:[^'\\\n]|\\.)*'/g, "''");
  s = s.replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
  s = s.replace(/`(?:[^`\\]|\\.)*`/g, '``');
  return s;
}

/**
 * コメントと文字列を除いたあとの副作用。直下もサブフォルダもこの1つを使う。
 *
 * @param {string} text
 * @returns {string[]}
 */
function kindsInText(text) {
  /** @type {Set<string>} */
  const kinds = new Set();
  for (const line of codeOnly(text).split('\n')) {
    const m = line.match(IO_RE);
    if (m) kinds.add(m[1]);
  }
  return [...kinds].sort();
}

/**
 * @param {string} name
 * @returns {boolean}
 */
function isScannedLibFile(name) {
  return name.endsWith('.js') && !name.endsWith('.test.js');
}

/**
 * @param {string} dir
 * @param {boolean} recursive
 * @returns {{ path: string, kinds: string[] }[]} path は dir からの相対（/ 区切り）。純粋なファイルも含む。
 */
function walkLibSources(dir, recursive) {
  /** @type {{ path: string, kinds: string[] }[]} */
  const rows = [];
  const visit = (current) => {
    for (const name of readdirSync(current)) {
      const abs = join(current, name);
      const st = statSync(abs);
      if (st.isDirectory()) {
        if (recursive) visit(abs);
        continue;
      }
      if (!st.isFile() || !isScannedLibFile(name)) continue;
      const path = relative(dir, abs).split(sep).join('/');
      rows.push({ path, kinds: kindsInText(readFileSync(abs, 'utf8')) });
    }
  };
  visit(dir);
  return rows;
}

/**
 * ★判定の正本。HTML 版(layer-map-html.mjs)もこれを import して使う
 *   ＝**二重実装しない**(ズレると「どちらが本当か」で必ず事故る)。
 *
 * @param {string} [dir] 走査するディレクトリ(既定 src/lib)。直下だけ（layer-map の数字の正本）
 * @returns {{ name: string, kinds: string[] }[]} 非純粋なファイル(名前順)
 */
export function scanLibPurity(dir = LIB) {
  return walkLibSources(dir, false)
    .filter((r) => r.kinds.length)
    .map((r) => ({ name: r.path, kinds: r.kinds }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * src/lib を再帰して見る。除外は scanLibPurity と同じ（*.test.js 以外の .js）。
 *
 * @param {string} [dir]
 * @returns {{ total: number, subTotal: number, impure: { path: string, kinds: string[] }[] }}
 */
export function scanLibTree(dir = LIB) {
  const rows = walkLibSources(dir, true);
  return {
    total: rows.length,
    subTotal: rows.filter((r) => r.path.includes('/')).length,
    impure: rows
      .filter((r) => r.kinds.length)
      .map((r) => ({ path: r.path, kinds: r.kinds }))
      .sort((a, b) => a.path.localeCompare(b.path))
  };
}

/**
 * ★ベースライン: 2026-08-21 時点で非純粋だったファイル(実測)。
 *
 * ★1件ずつ実コードで確認済み。大半は「名前の通り副作用を持つ箱」
 *   (`*Dom.js` / `*Client.js` / `*Html.js` / `*Db.js` / `*Store.js` など)。
 * ★純粋にしたらこの一覧から**消してよい**(減る方向は check を通る)。
 * ★新しくここに載せたいときは、**なぜ lib に置くのか**を1行添えること。
 */
export const IMPURE_BASELINE = new Set([
  // ── DOM を直接触る箱(名前で分かる) ──────────────────────────
  'avatarPartsComposer.js', 'chikuranHeaderDom.js', 'commentPostDom.js',
  'inlineBelowWideRowInsert.js', 'laneDomSelfMeasure.js', 'laneTickProbe.js',
  'mirrorSanitize.js',
  // ★ouenBannerDom: popup-entry は max-lines ラチェットで1行も増やせないので、
  //   JSONの取得(fetch/chrome.runtime)まで lib 側に閉じ込めて呼び出しを1行にした。
  'ouenBannerDom.js',
  'paintTopSupportRankStyleIntoElement.js', 'panelWakeCurtainDom.js',
  'personTileDom.js', 'reportCommentsTableSection.js', 'supportGrowthAvatarLoad.js',
  'supporterRankingDom.js', 'venueDomCensus.js', 'videoCapture.js',
  'watchCelebrationOverlay.js',
  // ── HTML を組み立てて window/document を見る箱 ────────────────
  'marketingChartsHtml.js', 'mediaKitExport.js', 'mediaKitHtml.js',
  // ── 保存(IndexedDB / storage)を持つ箱 ───────────────────────
  'broadcastSessionSummaryDb.js', 'broadcastSessionSummaryFlush.js', 'commentDb.js',
  'customSoundStore.js', 'diagnosticRingStore.js', 'globalBackfillQueue.js',
  'reportPreviewPublish.js', 'thumbDb.js',
  // ── 通信する箱 ──────────────────────────────────────────
  'kokenGiftHistoryFetchClient.js', 'liveviewErrorReport.js', 'officialEventDomBundle.js',
  'statusMindmapModel.js', 'voicevoxClient.js',
  // ── 音・映像の再生(ブラウザAPIが本体) ────────────────────────
  'effectSoundPlayer.js', 'reportCompleteVoice.js', 'scoreCountUp.js',
  'voiceComment.js', 'voiceInputDevices.js',
  // ── 計測・診断で window/document/storage を読む箱 ──────────────
  'consoleErrorBuffer.js', 'devMonitorTrendSession.js', 'globalFetchRateLimiter.js',
  'interceptVisitorProbeDebug.js', 'mainThreadBlockerBoot.js', 'nameplateToggleBoot.js',
  'nicoCommentPanelAssetLauncher.js', 'watchPopupLoadDiagnostics.js'
]);

/**
 * ★例外を「種類」でまとめ、**なぜ lib に置くのか**を書く。
 *
 * ★名前を41個並べても人は読めない。**種類と理由**があって初めて意味を持つ
 *   ([[instrument-must-name-the-cause-2026-08-01]] と同じ考え)。
 * ★HTML 版(docs/layer-map.html)はこの表で章立てする。
 */
export const IMPURE_REASONS = /** @type {Record<string,{group:string,why:string}>} */ ({});
{
  /** @param {string} group @param {string} why @param {string[]} files */
  const g = (group, why, files) => {
    for (const f of files) IMPURE_REASONS[f] = { group, why };
  };
  g('DOM を組み立てる', '5画面(popup/venue/comeview/status/web版)が同じ見た目を作るため。ここに無いと5箇所にコピーが増える。', [
    'avatarPartsComposer.js', 'chikuranHeaderDom.js', 'commentPostDom.js',
    'inlineBelowWideRowInsert.js', 'laneDomSelfMeasure.js', 'laneTickProbe.js',
    'mirrorSanitize.js', 'ouenBannerDom.js', 'paintTopSupportRankStyleIntoElement.js', 'panelWakeCurtainDom.js',
    'personTileDom.js', 'reportCommentsTableSection.js', 'supportGrowthAvatarLoad.js',
    'supporterRankingDom.js', 'venueDomCensus.js', 'videoCapture.js', 'watchCelebrationOverlay.js'
  ]);
  g('HTML を作る', '出力先が複数(レポート / プレビュー)なので、組み立てを1箇所に置く。', [
    'marketingChartsHtml.js', 'mediaKitExport.js', 'mediaKitHtml.js'
  ]);
  g('保存する', '書き手が複数コンテキスト(content / offscreen / SW)にまたがる。正本を1つにするため。', [
    'broadcastSessionSummaryDb.js', 'broadcastSessionSummaryFlush.js', 'commentDb.js',
    'customSoundStore.js', 'diagnosticRingStore.js', 'globalBackfillQueue.js',
    'reportPreviewPublish.js', 'thumbDb.js'
  ]);
  g('通信する', '外部APIの作法(認証・リトライ・形)を1箇所に閉じ込めるため。', [
    'kokenGiftHistoryFetchClient.js', 'liveviewErrorReport.js', 'officialEventDomBundle.js',
    'statusMindmapModel.js', 'voicevoxClient.js'
  ]);
  g('音・映像を鳴らす', 'ブラウザAPI(Audio / メディア)そのものが機能の本体なので切り離せない。', [
    'effectSoundPlayer.js', 'reportCompleteVoice.js', 'scoreCountUp.js',
    'voiceComment.js', 'voiceInputDevices.js'
  ]);
  g('計測・診断', '測る対象がブラウザの状態そのもの(スレッド停止・エラー・ストレージ)。', [
    'consoleErrorBuffer.js', 'devMonitorTrendSession.js', 'globalFetchRateLimiter.js',
    'interceptVisitorProbeDebug.js', 'mainThreadBlockerBoot.js', 'nameplateToggleBoot.js',
    'nicoCommentPanelAssetLauncher.js', 'watchPopupLoadDiagnostics.js'
  ]);
}

/** サブフォルダの既存例外。正本はこの1ファイル（パスと理由）。 */
export const SUBFOLDER_BASELINE_FILE = 'scripts/layer-subfolder-baseline.json';

/**
 * @param {string} [root]
 * @returns {string}
 */
export function subfolderBaselinePath(root = ROOT) {
  return join(root, SUBFOLDER_BASELINE_FILE);
}

/**
 * baseline に書いてよいパスか。src/lib のサブフォルダにある、テストではない .js。
 *
 * @param {string} pathValue
 * @returns {boolean}
 */
export function isSubfolderLibPath(pathValue) {
  const s = String(pathValue || '');
  if (s.includes('\\') || !s.startsWith('src/lib/')) return false;
  const parts = s.slice('src/lib/'.length).split('/');
  if (parts.length < 2 || parts.some((p) => !p || p === '.' || p === '..')) return false;
  const file = parts[parts.length - 1];
  return file.endsWith('.js') && !file.endsWith('.test.js');
}

/**
 * @param {string} pathValue
 * @returns {string} src/lib からの相対（kick/foo.js）
 */
export function toLibRel(pathValue) {
  const s = String(pathValue || '').replace(/\\/g, '/').replace(/^\.\//, '');
  return s.startsWith('src/lib/') ? s.slice('src/lib/'.length) : s;
}

/**
 * @param {unknown} value
 * @returns {{ schemaVersion: 1, entries: { path: string, reason: string }[] }}
 */
export function validateSubfolderBaseline(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('layer-subfolder-baseline.json の形が違います');
  }
  const obj = /** @type {Record<string, unknown>} */ (value);
  const extra = Object.keys(obj).filter((k) => k !== 'schemaVersion' && k !== 'entries');
  if (obj.schemaVersion !== 1 || extra.length) {
    throw new Error('layer-subfolder-baseline.json の schemaVersion が違います');
  }
  if (!Array.isArray(obj.entries)) throw new Error('entries が配列ではありません');
  /** @type {{ path: string, reason: string }[]} */
  const entries = [];
  const seen = new Set();
  for (const entry of obj.entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('baseline の行の形が違います');
    }
    const row = /** @type {Record<string, unknown>} */ (entry);
    const rowExtra = Object.keys(row).filter((k) => k !== 'path' && k !== 'reason');
    if (rowExtra.length) throw new Error('baseline の行に path と reason 以外があります');
    if (typeof row.path !== 'string' || !isSubfolderLibPath(row.path)) {
      throw new Error(`baseline の path がサブフォルダの js ではありません: ${row.path}`);
    }
    if (typeof row.reason !== 'string' || row.reason.trim() === '') {
      throw new Error(`baseline の reason が空です: ${row.path}`);
    }
    if (seen.has(row.path)) throw new Error(`baseline の path が重複しています: ${row.path}`);
    seen.add(row.path);
    entries.push({ path: row.path, reason: row.reason });
  }
  return { schemaVersion: 1, entries };
}

/**
 * @param {string} [root]
 */
export function loadSubfolderBaseline(root = ROOT) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(subfolderBaselinePath(root), 'utf8'));
  } catch (e) {
    throw new Error(`layer-subfolder-baseline.json が読めません: ${e instanceof Error ? e.message : String(e)}`);
  }
  return validateSubfolderBaseline(parsed);
}

/**
 * サブフォルダの副作用と baseline を突き合わせる。
 * 一覧に無いものは new。一覧にあるのに副作用が消えたものは stale-baseline。
 * 一覧は減る方向だけ（new を baseline へ足す判定はしない）。
 *
 * @param {{ path: string, kinds: string[] }[]} found 副作用のあるサブフォルダのファイル
 * @param {{ path: string, reason: string }[]} entries
 * @returns {{ path: string, type: 'new' | 'stale-baseline', kinds?: string[], reason?: string }[]}
 */
export function judgeSubfolderBaseline(found, entries) {
  /** @type {Map<string, { path: string, reason: string }>} */
  const approved = new Map();
  for (const entry of entries) approved.set(toLibRel(entry.path), entry);
  /** @type {Map<string, { path: string, kinds: string[] }>} */
  const actual = new Map();
  for (const row of found) actual.set(toLibRel(row.path), row);
  /** @type {{ path: string, type: 'new' | 'stale-baseline', kinds?: string[], reason?: string }[]} */
  const issues = [];
  for (const [rel, row] of actual) {
    if (!approved.has(rel)) issues.push({ path: `src/lib/${rel}`, type: 'new', kinds: row.kinds });
  }
  for (const [rel, entry] of approved) {
    if (!actual.has(rel)) issues.push({ path: entry.path, type: 'stale-baseline', reason: entry.reason });
  }
  issues.sort((a, b) => a.path.localeCompare(b.path) || a.type.localeCompare(b.type));
  return issues;
}

/*
 * ★ここから下は CLI として実行されたときだけ走る。
 *   import されたとき(HTML版が判定を借りるとき)に prosess.exit しないようにする。
 */
const isCli = process.argv[1] && process.argv[1].endsWith('check-layer.mjs');
if (!isCli) { /* import 用途: 何もしない */ } else {

/**
 * @param {string} dir
 */
function removeOwnTemp(dir) {
  if (!dir || dirname(dir) !== tmpdir()) throw new Error('refuse to delete ' + dir);
  const base = basename(dir);
  if (!base.startsWith('layer-pass-') && !base.startsWith('layer-stale-')) throw new Error('refuse to delete ' + dir);
  rmSync(dir, { recursive: true, force: true });
}

/*
 * ★--selftest: 検知器に毒を食わせ、赤が出ることを確認する(45リポからの収穫)。
 *   収穫元: soushin-suggest.link/scripts/blank-map.mjs:556
 *   ★これまで私は【毎回手で】変異テストをしていた。手作業は忘れる。
 *   ★仕掛けの生死は「サボると赤くなるか」で決まるので、
 *     検知器自身が赤くなれることを機械で確かめる。
 */
if (SELFTEST) {
  const probeFile = join(LIB, '__selftest_probe__.js');
  const probeSubDir = join(LIB, '__selftest_probe_sub__');
  const probeSubFile = join(probeSubDir, 'poison.js');
  let passDir = '';
  let staleDir = '';
  const { ok, fails } = runSelfTest([
    {
      name: '純粋性の検知',
      // ★毒: I/O を使う一時ファイルを置く。状態に依存しない毒にする
      //   (収穫元の失敗記録: 特定項目の状態に依存した selftest は、その項目を
      //    実装した瞬間に壊れた)。
      poison: () => writeFileSync(probeFile, 'export const x = () => document.title;\n'),
      restore: () => { try { unlinkSync(probeFile); } catch { /* 既に無い */ } },
      isRed: () => scanLibPurity().some((r) => r.name === '__selftest_probe__.js')
    },
    {
      name: '文字列の誤検出よけ',
      // ★毒の逆: 文字列の中に書いても【赤にしてはいけない】。
      //   これが壊れると誤検出だらけになり、検査が信用されず死ぬ。
      poison: () => writeFileSync(probeFile, "export const s = 'document.title は文字列';\n"),
      restore: () => { try { unlinkSync(probeFile); } catch { /* 既に無い */ } },
      // ★ここだけ「赤にならないこと」が合格なので反転して渡す
      isRed: () => !scanLibPurity().some((r) => r.name === '__selftest_probe__.js')
    },
    {
      name: 'サブフォルダの新規 chrome.*',
      poison: () => {
        mkdirSync(probeSubDir, { recursive: true });
        writeFileSync(probeSubFile, 'export const x = () => chrome.runtime.getURL("/");\n');
      },
      restore: () => {
        if (basename(probeSubDir) !== '__selftest_probe_sub__') throw new Error('refuse');
        rmSync(probeSubDir, { recursive: true, force: true });
      },
      isRed: () => {
        const found = scanLibTree().impure.filter((r) => r.path.includes('/'));
        return judgeSubfolderBaseline(found, loadSubfolderBaseline().entries).some(
          (i) => i.type === 'new' && i.path === 'src/lib/__selftest_probe_sub__/poison.js'
        );
      }
    },
    {
      name: 'ベースライン済みのサブフォルダは赤にしない',
      poison: () => {
        passDir = mkdtempSync(join(tmpdir(), 'layer-pass-'));
        mkdirSync(join(passDir, 'nested'), { recursive: true });
        writeFileSync(join(passDir, 'nested', 'kept.js'), 'export async function f(u){ return fetch(u); }\n');
      },
      restore: () => { const d = passDir; passDir = ''; removeOwnTemp(d); },
      // ★「赤にならないこと」が合格なので反転して渡す
      isRed: () => {
        const found = scanLibTree(passDir).impure.filter((r) => r.path.includes('/'));
        const issues = judgeSubfolderBaseline(found, [
          { path: 'src/lib/nested/kept.js', reason: 'fetch' }
        ]);
        return found.length === 1 && issues.length === 0;
      }
    },
    {
      name: '解消したベースラインは stale-baseline',
      poison: () => {
        staleDir = mkdtempSync(join(tmpdir(), 'layer-stale-'));
        mkdirSync(join(staleDir, 'nested'), { recursive: true });
        writeFileSync(join(staleDir, 'nested', 'clean.js'), 'export const n = 1;\n');
      },
      restore: () => { const d = staleDir; staleDir = ''; removeOwnTemp(d); },
      isRed: () => {
        const found = scanLibTree(staleDir).impure.filter((r) => r.path.includes('/'));
        const issues = judgeSubfolderBaseline(found, [
          { path: 'src/lib/nested/clean.js', reason: 'fetch' }
        ]);
        return issues.length === 1 && issues[0].type === 'stale-baseline';
      }
    }
  ]);
  if (!ok) {
    console.error('[check-layer] ★selftest 失敗(検知器が効いていません):');
    for (const f of fails) console.error('  - ' + f);
    process.exit(EXIT.FAIL);
  }
  console.log('[check-layer] selftest OK(直下の毒 / 文字列 / サブフォルダの新規 / ベースライン済み / stale-baseline)');
  process.exit(EXIT.PASS);
}

const tree = scanLibTree();
const impure = tree.impure
  .filter((r) => !r.path.includes('/'))
  .map((r) => ({ name: r.path, kinds: r.kinds }));
const added = impure.map((r) => r.name).filter((n) => !IMPURE_BASELINE.has(n));
const total = tree.total - tree.subTotal;
const subFound = tree.impure.filter((r) => r.path.includes('/'));
let baselineError = '';
/** @type {{ path: string, reason: string }[]} */
let subEntries = [];
try {
  subEntries = loadSubfolderBaseline().entries;
} catch (e) {
  baselineError = e instanceof Error ? e.message : String(e);
}
const subIssues = baselineError ? [] : judgeSubfolderBaseline(subFound, subEntries);
const subNew = subIssues.filter((i) => i.type === 'new');
const subStale = subIssues.filter((i) => i.type === 'stale-baseline');

/**
 * @param {{ type: string, path: string, kinds?: string[] }} issue
 */
function formatSubIssue(issue) {
  if (issue.type === 'stale-baseline') return `stale-baseline: ${issue.path}`;
  return `新規: ${issue.path} (${(issue.kinds || []).join(' ')})`;
}

if (!CHECK) {
  console.log(`[check-layer] src/lib ${total} ファイル中、純粋 ${total - impure.length} / 非純粋 ${impure.length}`);
  for (const r of impure) {
    const mark = IMPURE_BASELINE.has(r.name) ? ' ' : '★新規';
    console.log(`  ${mark} ${r.name.padEnd(42)} ${r.kinds.join(' ')}`);
  }
  console.log(
    `[check-layer] サブフォルダ ${tree.subTotal} ファイル、例外 ${subFound.length}、新規 ${subNew.length}、stale-baseline ${subStale.length}`
  );
  if (baselineError) console.log(`  [baseline-error] ${baselineError}`);
  for (const r of subFound) {
    const hit = subIssues.find((i) => toLibRel(i.path) === r.path);
    const tag = hit ? `[${hit.type}]` : '[baseline]';
    console.log(`  ${tag} src/lib/${r.path}  ${r.kinds.join(' ')}`);
  }
  for (const issue of subStale) console.log(`  [stale-baseline] ${issue.path}`);
  process.exit(EXIT.PASS);
}

/*
 * ★3値の終了コードで答える(0=合格 / 1=赤 / ★2=測れなかった)。
 *   収穫元: soushin-suggest.link/scripts/blank-map.mjs:17
 *   ★「測れなかった」を緑に混ぜない。走査0件は【緑ではない】。
 */
const results = [];
const subProblem = baselineError || subNew.length || subStale.length;
if (total === 0) {
  results.push({
    probe: 'src/lib の純粋性',
    verdict: 'inconclusive',
    evidence: null,
    detail: '走査対象が0件でした(src/lib が見つからない/空)',
    howToFix: 'src/lib の場所を確認してください'
  });
} else if (added.length || subProblem) {
  /** @type {string[]} */
  const detail = [];
  if (added.length) detail.push(`純粋でないファイルが増えました: ${added.join(', ')}`);
  if (baselineError) detail.push(baselineError);
  if (subNew.length || subStale.length) detail.push(subIssues.map(formatSubIssue).join(', '));
  /** @type {string[]} */
  const fixes = [];
  if (added.length) {
    fixes.push('直下の新規は I/O を呼び出し側(entry)へ移す。どうしても置くなら IMPURE_BASELINE に理由を1行添えて追記する');
  }
  if (subNew.length) fixes.push('サブフォルダの新規は副作用を呼び出し側へ移す。baseline へ足して増やさない');
  if (subStale.length) fixes.push('stale-baseline の行は scripts/layer-subfolder-baseline.json から消す（一覧は減るだけ）');
  if (baselineError) fixes.push('scripts/layer-subfolder-baseline.json を直す');
  results.push({
    probe: 'src/lib の純粋性',
    verdict: 'fail',
    evidence: {
      走査: total,
      非純粋: impure.length,
      新規: added.length,
      サブフォルダ: tree.subTotal,
      サブ新規: subNew.length,
      'stale-baseline': subStale.length
    },
    detail: detail.join(' / '),
    howToFix: fixes.join('。'),
    limitation:
      '設計の良し悪しは判定しません。「純粋でないものが増えた」ことと、解消済みの例外が baseline に残っていることに気づかせるだけです'
  });
} else {
  // ★根拠(evidence)を必ず添える。根拠なき pass は自動で inconclusive へ降格される。
  results.push({
    probe: 'src/lib の純粋性',
    verdict: 'pass',
    evidence: {
      走査: total,
      純粋: total - impure.length,
      例外: impure.length,
      サブフォルダ: tree.subTotal,
      サブ例外: subFound.length
    }
  });
}

console.log(formatProbeReport(results, { label: 'check-layer' }));
process.exit(computeExitCode(results));

} // ← CLI ブロックの終わり
