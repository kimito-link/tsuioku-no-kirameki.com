/** window-watch.mjs — 人の画面に窓を出した物・前面を取った物を、起動した親までたどって名指しする計器(Windows)。
 *
 *  node scripts/window-watch.mjs --seconds 60            … 60秒見張って一覧を出す
 *  node scripts/window-watch.mjs -- node scripts/x.mjs   … x を動かし、人の画面に窓を1つでも出したら赤(終了コード1)
 *
 *  窓の題名と入力の中身は読まない。読むのは位置とプロセスの親子だけ。見張り自身は窓を出さない。 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { POWERSHELL_ARGS, resolveCommand } from './quiet-run.mjs';

export function parseRow(line) {
  const [kind, at, rect, chain] = line.split('\t');
  return { kind, at, rect, chain: (chain || '').split(' < ').filter(Boolean) };
}

/** 動かした物(root)の子孫が、見張りの間に人の画面へ出した窓。 */
export function windowsFrom(rows, root) {
  return rows.filter((r) => (r.kind === 'opened' || r.kind === 'front') && r.chain.some((p) => p.endsWith(`:${root}`)));
}

async function main() {
  if (process.platform !== 'win32') throw new Error('window-watch は Windows だけで動きます。');
  const argv = process.argv.slice(2);
  const split = argv.indexOf('--');
  const command = split >= 0 ? argv.slice(split + 1) : [];
  const at = argv.indexOf('--seconds');
  const seconds = at >= 0 && (split < 0 || at < split) ? Number(argv[at + 1]) : command.length ? 3600 : 60;
  if (!(seconds > 0)) throw new Error('--seconds は正の数にしてください。');

  const watch = spawn('powershell.exe', [...POWERSHELL_ARGS, '-Mode', 'watch', '-Seconds', String(seconds), '-Parent', String(process.pid)], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const rows = [];
  let ready;
  const started = new Promise((done, fail) => { ready = done; watch.once('exit', (code) => fail(new Error(`見張りが始まりませんでした(exit=${code})`))); });
  createInterface({ input: watch.stdout }).on('line', (line) => {
    if (line === 'ready') return ready();
    const row = parseRow(line);
    rows.push(row);
    if (!command.length) console.log(line);
  });
  const watched = new Promise((done) => { watch.once('close', done); });
  await started;
  if (!command.length) { await watched; return; }

  const [file, ...args] = resolveCommand(command);
  const child = spawn(file, args, { stdio: 'inherit', windowsHide: true });
  const code = await new Promise((done, fail) => { child.once('exit', done); child.once('error', fail); });
  await new Promise((done) => { setTimeout(done, 500); });
  watch.kill();
  await watched;
  const shown = windowsFrom(rows, child.pid);
  for (const r of shown) console.error(`× 人の画面に窓: ${r.kind} ${r.at} ${r.rect} ${r.chain.join(' < ')}`);
  console.log(shown.length ? `人の画面に出た窓: ${shown.length}件` : '○ 人の画面に窓は出ていません');
  process.exitCode = (code ?? 1) || (shown.length ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
