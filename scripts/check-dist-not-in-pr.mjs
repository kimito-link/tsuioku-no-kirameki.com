/**
 * check-dist-not-in-pr.mjs — PR が dist の再生成差分を持ち込んでいないかを検査する。
 *
 * 使い方:
 *   node scripts/check-dist-not-in-pr.mjs --base HEAD^1      … PR 差分を見る(CI)
 *   node scripts/check-dist-not-in-pr.mjs --staged           … ステージから自動で外す(pre-commit)
 *   node scripts/check-dist-not-in-pr.mjs --pushed           … pre-push 向け(master/release/* は鮮度検査、PR は持ち込み検査)
 *   node scripts/check-dist-not-in-pr.mjs --selftest         … 自己診断
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SW_STAMP_FILE,
  isDistGenerated,
  isSwStampOnlyDiff,
  hasSwStampChanged
} from './lib/dist-generated-files.mjs';

const ROOT = process.cwd();

/**
 * @param {string[]} args
 * @param {import('node:child_process').ExecFileSyncOptionsWithStringEncoding} [opt]
 */
function git(args, opt = {}) {
  return execFileSync('git', args, {
    cwd: ROOT,
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf8',
    ...opt
  });
}

/** @param {string} s */
const lines = (s) =>
  String(s || '')
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);

/** @param {string} ref */
function blobSha(ref) {
  try {
    return git(['rev-parse', '--verify', '-q', ref], { stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/** @param {string} ref */
function showText(ref) {
  try {
    return git(['show', ref], { stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

/** @param {string} rev */
function hasRef(rev) {
  try {
    git(['rev-parse', '--verify', '-q', rev], { stdio: ['ignore', 'pipe', 'ignore'] });
    return true;
  } catch {
    return false;
  }
}

function defaultBaseRef() {
  if (hasRef('origin/master')) return 'origin/master';
  if (hasRef('master')) return 'master';
  return 'HEAD';
}

function selftest() {
  const cases = [
    ['extension/dist/popup.js は生成物', isDistGenerated('extension/dist/popup.js') === true],
    ['app/dist/live-view.js は生成物', isDistGenerated('app/dist/live-view.js') === true],
    ['.dist-fingerprint.json は生成物', isDistGenerated('.dist-fingerprint.json') === true],
    ['scripts/vercel-site-inputs.json は生成物', isDistGenerated('scripts/vercel-site-inputs.json') === true],
    ['tsuioku-no-kirameki/changelog.html は生成物', isDistGenerated('tsuioku-no-kirameki/changelog.html') === true],
    ['extension/yt-sidepanel.html は生成物', isDistGenerated('extension/yt-sidepanel.html') === true],
    ['extension/dist/.gitkeep は対象外', isDistGenerated('extension/dist/.gitkeep') === false],
    ['src/extension/popup-entry.js は対象外', isDistGenerated('src/extension/popup-entry.js') === false],
    ['extension/manifest.json は対象外', isDistGenerated('extension/manifest.json') === false],
    ['extension/background.js は純生成物ではない', isDistGenerated('extension/background.js') === false],
    [
      'SW stamp のみの差分を検出',
      isSwStampOnlyDiff(
        '/** a */\n// nls-sw-fingerprint: 111111111111\nconst x = 1;\n',
        '/** a */\n// nls-sw-fingerprint: 222222222222\nconst x = 1;\n'
      ) === true
    ],
    [
      'SW 実コード差分がある場合は stamp-only にしない',
      isSwStampOnlyDiff(
        '/** a */\n// nls-sw-fingerprint: 111111111111\nconst x = 1;\n',
        '/** a */\n// nls-sw-fingerprint: 222222222222\nconst x = 2;\n'
      ) === false
    ],
    [
      'SW stamp 変更を検出',
      hasSwStampChanged(
        '// nls-sw-fingerprint: 111111111111\n',
        '// nls-sw-fingerprint: 222222222222\n'
      ) === true
    ]
  ];
  let ok = true;
  for (const [label, pass] of cases) {
    console.log(`[check-dist-not-in-pr:selftest] ${pass ? 'OK' : 'NG'}: ${label}`);
    if (!pass) ok = false;
  }
  return ok;
}

/**
 * ステージ済みファイルから dist 生成物を自動で外す(pre-commit 用)。
 * @returns {boolean}
 */
function checkStaged() {
  const gitDir = git(['rev-parse', '--git-dir']).trim();
  if (existsSync(join(gitDir, 'MERGE_HEAD'))) return true;

  const base = git(['merge-base', defaultBaseRef(), 'HEAD']).trim();
  const staged = lines(git(['diff', '--cached', '--name-only']));
  const toUnstage = [];

  for (const f of staged) {
    if (!isDistGenerated(f)) continue;
    const baseBlob = blobSha(`${base}:${f}`);
    const stagedBlob = blobSha(`:${f}`);
    // base と同じ中身へ戻す操作は持ち込みではないので通す
    if (baseBlob && stagedBlob === baseBlob) continue;
    toUnstage.push(f);
  }

  let stampConflict = false;
  if (staged.includes(SW_STAMP_FILE)) {
    const baseSw = showText(`${base}:${SW_STAMP_FILE}`);
    const stagedSw = showText(`:${SW_STAMP_FILE}`);
    if (baseSw != null && stagedSw != null) {
      if (isSwStampOnlyDiff(baseSw, stagedSw)) {
        toUnstage.push(SW_STAMP_FILE);
      } else if (hasSwStampChanged(baseSw, stagedSw)) {
        stampConflict = true;
      }
    }
  }

  if (toUnstage.length > 0) {
    git(['restore', '--staged', '--', ...toUnstage]);
    console.log(
      `[dist-after-merge] dist の生成物 ${toUnstage.length} 件をコミットから外しました(master マージ後に release bot が作り直します):`
    );
    for (const f of toUnstage) console.log(`  - ${f}`);
  }

  if (stampConflict) {
    console.error(
      `[dist-after-merge] NG: ${SW_STAMP_FILE} の nls-sw-fingerprint 行が ${base} から変わっています。`
    );
    console.error(
      `  → ${SW_STAMP_FILE} の先頭付近の "// nls-sw-fingerprint:" 行を ${base} と同じ値に戻してからコミットしてください。`
    );
    return false;
  }

  if (toUnstage.length > 0) {
    const remaining = lines(git(['diff', '--cached', '--name-only']));
    if (remaining.length === 0) {
      console.error(
        '[dist-after-merge] dist 生成物だけがステージされていたため外しました。ソースの変更をステージしてからコミットしてください。'
      );
      return false;
    }
  }
  return true;
}

/**
 * base...head 間の差分に dist 生成物が含まれていないかを検査する(CI / pre-push 用)。
 * @param {string} base
 * @param {string} head
 * @returns {boolean}
 */
function checkDiff(base, head = 'HEAD') {
  // PRが分岐してから変えた指紋だけを見る。masterのrelease更新とは比較しない。
  const common = git(['merge-base', base, head]).trim();
  const changed = lines(git(['diff', '--name-only', common, head]));
  const hit = changed.filter(isDistGenerated);
  let swStampChanged = false;
  if (changed.includes(SW_STAMP_FILE)) {
    const baseSw = showText(`${common}:${SW_STAMP_FILE}`);
    const headSw = showText(`${head}:${SW_STAMP_FILE}`);
    if (baseSw != null && headSw != null && hasSwStampChanged(baseSw, headSw)) {
      swStampChanged = true;
    }
  }

  if (hit.length > 0 || swStampChanged) {
    console.error(
      '[dist-after-merge] NG: PR が dist の再生成差分を持ち込んでいます(master マージ後に release bot が build して取り込みます)。'
    );
    for (const f of hit) console.error(`  - ${f}`);
    if (swStampChanged) {
      console.error(`  - ${SW_STAMP_FILE} (nls-sw-fingerprint 行の変更)`);
    }
    if (hit.length > 0) {
      console.error(`  直し方: git checkout ${base} -- ${hit.join(' ')}`);
    }
    return false;
  }

  console.log(`[dist-after-merge] OK: ${base}...${head} に dist 生成物の差分はありません。`);
  return true;
}

/**
 * pre-push 用: master / release/* は dist 鮮度一致を検査、PR ブランチは dist 持ち込み禁止を検査する。
 * @returns {boolean}
 */
function checkPushed() {
  const freshScript = resolve(fileURLToPath(import.meta.url), '../check-dist-fresh.mjs');
  const raw = String(process.env.PRE_PUSH_REFS || '');
  const entries = lines(raw)
    .map((l) => l.split(/\s+/))
    .filter((parts) => parts.length >= 3 && parts[1] && !/^0+$/.test(parts[1]));

  if (entries.length === 0) {
    const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    if (branch === 'master' || branch.startsWith('release/')) {
      execFileSync(process.execPath, [freshScript, '--ref', 'HEAD'], { cwd: ROOT, stdio: 'inherit' });
      return true;
    }
    return checkDiff(defaultBaseRef(), 'HEAD');
  }

  let ok = true;
  const base = defaultBaseRef();
  for (const [, localSha, remoteRef] of entries) {
    if (remoteRef === 'refs/heads/master' || remoteRef.startsWith('refs/heads/release/')) {
      try {
        execFileSync(process.execPath, [freshScript, '--ref', localSha], { cwd: ROOT, stdio: 'inherit' });
      } catch {
        ok = false;
      }
    } else {
      ok = checkDiff(base, localSha) && ok;
    }
  }
  return ok;
}

const args = process.argv.slice(2);

if (args.includes('--selftest')) {
  process.exit(selftest() ? 0 : 1);
}

if (process.env.RELEASE_BOT === '1') {
  process.exit(0);
}

if (args.includes('--staged')) {
  process.exit(checkStaged() ? 0 : 1);
}

if (args.includes('--pushed')) {
  process.exit(checkPushed() ? 0 : 1);
}

const headRef = process.env.GITHUB_HEAD_REF || '';
if (headRef.startsWith('release/')) {
  console.log(`[dist-after-merge] release ブランチ(${headRef})のため持ち込み禁止チェックは対象外`);
  process.exit(0);
}

const baseIdx = args.indexOf('--base');
const base = baseIdx >= 0 && args[baseIdx + 1] ? args[baseIdx + 1] : defaultBaseRef();
const headIdx = args.indexOf('--head');
const head = headIdx >= 0 && args[headIdx + 1] ? args[headIdx + 1] : 'HEAD';

process.exit(checkDiff(base, head) ? 0 : 1);
