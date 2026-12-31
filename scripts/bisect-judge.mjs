/** bisect-judge.mjs — git bisect run に渡す判定。今いるコミットを作って測り、0(良い)/1(悪い)/125(測れない・境界)で終わる。
 *
 *  使い方(手元):
 *    mkdir -p .bisect-tools/lib && cp scripts/{bisect-judge,measure-feel,video-surface-gate,receive-drop-gate,open-speed-gate}.mjs .bisect-tools/ && cp scripts/lib/{browser-window,service-pages}.mjs .bisect-tools/lib/
 *    git bisect start --first-parent <悪い版> <良い版>
 *    git bisect run node .bisect-tools/bisect-judge.mjs --metric feel-new-to-badge-ms --good 1300 --bad 2600
 *    mkdir -p .bisect-tools/tests/src/lib && cp src/lib/x.test.js .bisect-tools/tests/src/lib/x.test.js.copy
 *    git bisect run node .bisect-tools/bisect-judge.mjs --test src/lib/x.test.js --needs src/lib/x.js
 *  GitHub では .github/workflows/bisect.yml(手動起動)が同じことをする。
 *
 *  決まり:
 *  ・計器と試験は今の版のものを .bisect-tools/ に写して使う(古いコミットには計器が無い・違う計器の数は比べない)。
 *  ・良い側と悪い側の数は、先に両端を同じ条件で測って決める(--good / --bad)。間の3分の1は境界として 125。
 *  ・依存(package-lock.json)が変わるコミットでは npm ci し直す(--no-install で省く)。
 *  ・ビルドできない・測れないコミットは 125(飛ばす)。悪いとは言わない。
 *  ・終わったら追跡ファイルを元に戻す(ビルドの生成物で次のコミットへ移れなくなるのを防ぐ)。 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const GOOD = 0;
export const BAD = 1;
export const SKIP = 125;

/** 台帳の指標名 → measure-feel の JSON の鍵。どれも小さいほど良い。 */
export const FEEL_KEYS = Object.freeze({
  'feel-new-to-badge-ms': 'newToBadgeMs',
  'feel-press-ms': 'pressToPaintMs',
  'feel-idle-changes': 'idleChangesPerMin',
  'feel-wrong-people': 'wrongPeople',
  'feel-video-surface-miss': 'videoSurfaceMiss',
  'feel-marketing-repaints': 'marketingRepaints',
  'feel-venue-open-ms': 'venueOpenMs',
  'feel-pop-open-ms': 'popOpenMs',
});

/** 測った数を 0/1/125 にする。good と bad の間の真ん中3分の1は境界(125)。 */
export function verdict(value, { good, bad }) {
  if (!(bad > good)) throw new Error('--bad は --good より大きい数にしてください(小さいほど良い指標です)。');
  if (typeof value !== 'number' || !Number.isFinite(value)) return SKIP;
  const band = (bad - good) / 3;
  if (value <= good + band) return GOOD;
  return value >= bad - band ? BAD : SKIP;
}

function parse(argv) {
  const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  return { metric: value('--metric'), good: Number(value('--good')), bad: Number(value('--bad')), test: value('--test'), needs: value('--needs'), install: !argv.includes('--no-install') };
}

function run(command, args, env = {}) {
  const r = spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env }, shell: process.platform === 'win32' });
  return r.status ?? 1;
}

/** 依存が今入っているものと違うコミットでは入れ直す。 */
function ensureDependencies() {
  const lock = readFileSync('package-lock.json', 'utf8');
  const mark = 'node_modules/.bisect-lock';
  if (existsSync(mark) && readFileSync(mark, 'utf8') === lock) return true;
  if (existsSync(mark) || !existsSync('node_modules')) { if (run('npm', ['ci', '--ignore-scripts']) !== 0) return false; }
  mkdirSync('node_modules', { recursive: true });
  copyFileSync('package-lock.json', mark);
  return true;
}

function judge(options) {
  if (options.needs && !existsSync(options.needs)) { console.log(`[bisect] ${options.needs} がまだ無いコミット → 飛ばす`); return SKIP; }
  if (options.install && !ensureDependencies()) { console.log('[bisect] 依存を入れられない → 飛ばす'); return SKIP; }
  if (options.test) {
    // 試験だけで判定できるときはビルドしない(速い)。
    // 今の版の試験を、元と同じ場所に置いて走らせる(別の場所に置くと試験の中の相対 import が外れる)。
    const here = dirname(fileURLToPath(import.meta.url));
    const tracked = run('git', ['ls-files', '--error-unmatch', options.test]) === 0;
    mkdirSync(dirname(options.test), { recursive: true });
    // 写しは .copy を付けて置いてある(.test.js のままだと vitest が写しのほうも拾って落ちる)。
    copyFileSync(join(here, 'tests', `${options.test}.copy`), options.test);
    const code = run('npx', ['vitest', 'run', options.test]);
    if (!tracked) rmSync(options.test, { force: true }); // 追跡ファイルは最後の git checkout が戻す
    console.log(`[bisect] 試験 ${options.test} → ${code === 0 ? '良い' : '悪い'}`);
    return code === 0 ? GOOD : BAD;
  }
  const key = FEEL_KEYS[options.metric];
  if (!key) throw new Error(`--metric は ${Object.keys(FEEL_KEYS).join(' / ')} のどれか、または --test を指定してください。`);
  if (run(process.execPath, ['scripts/build.mjs']) !== 0) { console.log('[bisect] ビルドできない → 飛ばす'); return SKIP; }
  const out = join(mkdtempSync(join(tmpdir(), 'bisect-feel-')), 'feel.json');
  const here = dirname(fileURLToPath(import.meta.url));
  run(process.execPath, [join(here, 'measure-feel.mjs')], { EXT_DIR: resolve('extension'), FEEL_OUT: out, FEEL_PARALLEL: '1' });
  let value = null;
  try { value = JSON.parse(readFileSync(out, 'utf8')).summary[key].value; } catch { /* 測れなかった */ }
  rmSync(dirname(out), { recursive: true, force: true });
  const code = verdict(value, options);
  console.log(`[bisect] ${options.metric} = ${value ?? '未測定'}(良い側 ${options.good}・悪い側 ${options.bad})→ ${code === GOOD ? '良い' : code === BAD ? '悪い' : '飛ばす'}`);
  return code;
}

if (process.argv[1] && basename(process.argv[1]) === 'bisect-judge.mjs' && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let code = SKIP;
  try { code = judge(parse(process.argv.slice(2))); }
  catch (e) { console.error(e.message); code = 128; /* 使い方の間違いは bisect を止める */ }
  finally { run('git', ['checkout', '--', '.']); }
  process.exit(code);
}
