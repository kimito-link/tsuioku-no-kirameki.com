/** quiet-run.mjs — 人が使っている Windows で、窓が出る物を動かしても文字入力とマウスを奪わないようにする1か所。
 *
 *  node scripts/quiet-run.mjs node scripts/venue-check.mjs …
 *  node scripts/quiet-run.mjs npx playwright test --headed
 *
 *  Windows の「別のデスクトップ」で動かす。そこで開いた窓は人の画面に出ず、前面にも来られない
 *  (画面の外に置く・最小化する方法は、開いた瞬間に入力の先を奪うので使わない)。
 *  終わる・止めると、そこで開いた物も全部閉じる。Windows 以外はそのまま動かす。 */
import { spawnSync } from 'node:child_process';
import { resolve, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HELPER = fileURLToPath(new URL('./quiet-desktop.ps1', import.meta.url));
export const POWERSHELL_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', HELPER];

/** Windows のコマンドライン1つ分(CommandLineToArgvW の決まり)。 */
export function quoteArg(arg) {
  const s = String(arg);
  if (s && !/[\s"]/.test(s)) return s;
  return `"${s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}

/** 動かす実体。npm・npx は Windows では .cmd で、cmd.exe を挟むと引数の & や %名前% が命令として読まれるので、中の JS を直接動かす。 */
export function resolveCommand([command, ...args], { platform = process.platform, node = process.execPath } = {}) {
  if (command === 'node') return [node, ...args];
  if (platform !== 'win32') return [command, ...args];
  if (command === 'npm' || command === 'npx') return [node, win32.join(win32.dirname(node), 'node_modules', 'npm', 'bin', `${command}-cli.js`), ...args];
  if (/\.(cmd|bat)$/i.test(command)) throw new Error(`${command} は動かせません。node か .exe を指定してください。`);
  return [command, ...args];
}

export function quietRun(argv, { platform = process.platform, env = process.env, spawn = spawnSync, cwd } = {}) {
  const command = resolveCommand(argv, { platform });
  // すでに別のデスクトップの中なら、開く窓もそこに出る。
  const r = platform !== 'win32' || env.NL_QUIET_DESKTOP === '1'
    ? spawn(command[0], command.slice(1), { cwd, env, stdio: 'inherit', windowsHide: true })
    : spawn('powershell.exe', [...POWERSHELL_ARGS, '-Mode', 'run', '-Parent', String(process.pid)], {
      cwd, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true,
      env: { ...env, NL_QUIET_DESKTOP: '1', NL_QUIET_COMMAND: command.map(quoteArg).join(' ') },
    });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  if (!argv.length) throw new Error('使い方: node scripts/quiet-run.mjs <コマンド> [引数…]');
  process.exitCode = quietRun(argv);
}
