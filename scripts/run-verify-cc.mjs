#!/usr/bin/env node
/**
 * Claude Code 向け verify ランナー。
 * Windows の Claude ターミナル統合で vitest/tsc がハングして見える事象対策:
 * - 各ステップを Node spawn で逐次実行しログを必ず flush
 * - 失敗時は .artifacts/verify-cc.log に全文を残す
 *
 * 使い方: npm run verify:cc
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const logDir = path.join(ROOT, '.artifacts');
const logFile = path.join(logDir, 'verify-cc.log');

fs.mkdirSync(logDir, { recursive: true });
fs.writeFileSync(logFile, '', 'utf8');

/**
 * @param {string} msg
 */
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  fs.appendFileSync(logFile, line, 'utf8');
  process.stdout.write(line);
}

/**
 * @param {string} name
 * @param {string} script
 * @returns {boolean}
 */
function runNpmScript(name, script) {
  log(`STEP ${name} start (${script})`);
  const r = spawnSync('npm', ['run', script], {
    cwd: ROOT,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...process.env,
      FORCE_COLOR: '0',
      CI: '1',
      NODE_NO_WARNINGS: '1'
    }
  });
  if (r.stdout) fs.appendFileSync(logFile, r.stdout);
  if (r.stderr) fs.appendFileSync(logFile, r.stderr);
  if (r.status !== 0) {
    log(`STEP ${name} FAILED exit=${r.status ?? 'null'}`);
    if (r.error) log(`STEP ${name} error=${r.error.message}`);
    return false;
  }
  log(`STEP ${name} OK`);
  return true;
}

log('verify:cc start');
const steps = [
  ['test', 'test:cc'],
  ['lint', 'lint'],
  ['typecheck', 'typecheck'],
  ['build', 'build'],
  // ★2026-09-21: build 直後に「.dist-fingerprint.json と dist がこの作業ツリーのソースに
  //   対応しているか」。pre-commit(--index)/pre-push(--pushed)/CI(--ref HEAD)と同じ判定を、
  //   司令塔の手元でも先に見る(docs/dist-fingerprint-gate-DESIGN.md)。
  ['dist-fresh', 'check:dist-fresh'],
  // ★v0.1.1245: ビルド直後に「秘密が焼き込まれていないか」を検査する。
  //   dist は git 追跡下=push すると公開リポジトリで誰でも読める。実際に
  //   /api/status の書き込み認証キーが GitHub 上に出ていた事故があった。
  ['no-secrets', 'check:no-secrets'],
  // ★v0.1.1529: Chrome がこの拡張を同期フォルダ配下から読み込んでいたら赤(リロード固着の再発防止)。
  //   実機(Chromeプロファイルが在る環境)では【門】=止める。CI 等プロファイルが無い環境は skip(合格ではない)。
  ['chrome-load-path', 'check:chrome-load-path'],
  ['tracked-imports', 'check:tracked-imports'],
  // ★v0.1.1508: CLAUDE.md 1行目の `@AGENTS.md` import が生きているか(AGENTS.md が context に入る入口)。
  //   CLAUDE.md が「この検査が赤くする」と書きながら検査が存在しなかった(check-doc-rot が検出)。
  ['agent-bootstrap', 'check:agent-bootstrap'],
  // ★2026-11-10: 審査の連絡先(氏名・電話・メール)が mobile/app.config.json に戻っていないか。
  //   公開リポジトリに個人の氏名が載っていた。値は GitHub Secrets から渡す。
  ['no-personal-contact', 'check:no-personal-contact'],
  ['tree-map', 'tree-map:check'],
  ['site-health', 'site-health:check'],
  ['feature-map', 'feature-map:check'],
  // ★v0.1.1465: src/lib が「純粋ロジックの箱」であり続けるか(src/lib/AGENTS.md)
  // ★検知器自身が壊れていないか(毒→赤)。45リポからの収穫
  // ★版ごとの実測値が退化していないか(申請にも使う)
  ['improvement', 'check:improvement'],
  ['improvement-selftest', 'check:improvement:selftest'],
  ['layer-selftest', 'check:layer:selftest'],
  ['layer', 'check:layer'],
  // ★HTML版(docs/layer-map.html)が最新か。手で編集させない
  ['layer-map', 'layer-map:check'],
  ['forbidden-wording', 'check:forbidden-wording'],
  ['css-contrast', 'check:css-contrast'],
  ['verify:bump', 'verify:bump']
];

/*
 * ★selftest は package.json から【自動で拾う】（2026-08-29）。
 *
 * ■ なぜ手で並べないか
 *   上の steps は手書きの表なので、新しく selftest を足しても
 *   ★ここに書き忘れれば永久に走らない。
 *   実際 check:tracked-imports:selftest を足した日に、この表には載っていなかった。
 *
 *   同じ型の穴を web-ios-android 側で同じ週に3回踏んでいる:
 *     PAIRS(22件の登録漏れ) / diagnostics の CHECKS / verify-all の手書き表(10件)。
 *   ⟹ ★拾えるものは拾う。人の記憶を仕組みの前提にしない。
 *
 * ■ ★重複は足さない（上に既に書いてあるものは尊重する）
 */
const declared = new Set(steps.map(([, script]) => script));
const pkgScripts = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts || {};
  } catch {
    return {};
  }
})();
const autoSelftests = Object.keys(pkgScripts)
  .filter((k) => k.endsWith(':selftest') && !declared.has(k))
  .sort();
for (const k of autoSelftests) steps.push([k, k]);

// ★1本も拾えないのは「selftest が無い」のではなく【拾えていない】疑い。
if (Object.keys(pkgScripts).filter((k) => k.endsWith(':selftest')).length === 0) {
  log('WARN: selftest を1本も見つけられませんでした(★package.json を読めていない疑い)');
}

let ok = true;
for (const [name, script] of steps) {
  if (!runNpmScript(name, script)) {
    ok = false;
    break;
  }
}

/*
 * ★「報」ステップ(止めない): 横断キットの診断(v0.1.1508・2026-09-14)。
 *
 * ■ なぜ「門」に混ぜないか
 *   `npm run diagnostics` は隣のリポ web-ios-android/templates/diagnostics/run.mjs(正本)を
 *   コピーせず直接呼ぶ。別リポの検査が増えたり厳しくなったりしただけで、このリポの出荷が
 *   止まるのは筋が違う。門(この上の steps=止める)と報(見せるが止めない)を分ける
 *   ([[bundle-gates-into-one-entry-gate-vs-report]])。
 *   ただし黙らせない: 結果は必ずログとコンソールに出す(見ない報は無いのと同じ)。
 *   キットが隣に無い環境(CI の clone 等)では skip と明記する(合格ではない)。
 */
if (ok) {
  const kitRunner = path.join(ROOT, '..', 'web-ios-android', 'templates', 'diagnostics', 'run.mjs');
  if (fs.existsSync(kitRunner)) {
    log('REPORT diagnostics start (npm run diagnostics / 止めない)');
    const r = spawnSync('npm', ['run', 'diagnostics'], {
      cwd: ROOT,
      encoding: 'utf8',
      shell: true,
      maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, FORCE_COLOR: '0', CI: '1', NODE_NO_WARNINGS: '1' }
    });
    if (r.stdout) fs.appendFileSync(logFile, r.stdout);
    if (r.stderr) fs.appendFileSync(logFile, r.stderr);
    const summary = String(r.stdout || '').split(/\r?\n/).filter((l) => /^[✓✗?] /.test(l));
    for (const l of summary) log(`REPORT diagnostics ${l}`);
    log(r.status === 0
      ? 'REPORT diagnostics OK'
      : `REPORT diagnostics に指摘あり(exit=${r.status ?? 'null'})。出荷は止めない。詳細は .artifacts/verify-cc.log`);
  } else {
    log('REPORT diagnostics skip(隣に web-ios-android キットが無い。★対象外であって合格ではない)');
  }
}

/*
 * ★「報」ステップ(止めない): 拡張を本物のブラウザに読み込んで全画面・差し込み先を確かめる
 *   (全拡張共通の物差し・web-ios-android/templates/extension-verify・2026-10-25)。
 *   AI が自分で確かめる手段。人に「再読み込みして開き直して」と頼む前にここを見る。
 *   診断と同じく隣のキットを直接呼ぶので、キットが無ければ skip(合格ではない)。
 *   CI では e2e ジョブが同じものを門として走らせる。
 */
if (ok) {
  const verifier = path.join(ROOT, '..', 'web-ios-android', 'templates', 'extension-verify', 'run.mjs');
  if (fs.existsSync(verifier)) {
    log('REPORT verify:extension start (止めない)');
    const r = spawnSync(process.execPath, [verifier, '.'], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, FORCE_COLOR: '0', NODE_NO_WARNINGS: '1' }
    });
    if (r.stdout) fs.appendFileSync(logFile, r.stdout);
    if (r.stderr) fs.appendFileSync(logFile, r.stderr);
    for (const l of String(r.stdout || '').split(/\r?\n/).filter((x) => /^\s+FAIL |^結果:|測れず/.test(x))) {
      log(`REPORT verify:extension ${l.trim()}`);
    }
    log(r.status === 0
      ? 'REPORT verify:extension OK'
      : `REPORT verify:extension に指摘あり(exit=${r.status ?? 'null'})。証拠は .artifacts/extension-verify/`);
  } else {
    log('REPORT verify:extension skip(隣に web-ios-android キットが無い。★対象外であって合格ではない)');
  }
}

log(ok ? 'verify:cc OK' : 'verify:cc FAILED — see .artifacts/verify-cc.log');
process.exit(ok ? 0 : 1);
