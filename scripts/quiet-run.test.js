// quiet-run.test.js — Windows で窓が出る物を、人の画面と別のデスクトップへ回すこと。
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { win32 } from 'node:path';
import { expect, it, vi } from 'vitest';
import { HELPER, quietRun, quoteArg, resolveCommand } from './quiet-run.mjs';
import { parseRow, windowsFrom } from './window-watch.mjs';

it('引数を Windows の決まりで囲む', () => {
  expect(['a', '', 'a b', 'a"b', '..\\x y\\', 'a\\"b'].map(quoteArg)).toEqual(['a', '""', '"a b"', '"a\\"b"', '"..\\x y\\\\"', '"a\\\\\\"b"']);
});

it('npm・npx も cmd.exe を挟まずに動かす', () => {
  const node = win32.join('nodejs', 'node.exe');
  const npx = win32.join('nodejs', 'node_modules', 'npm', 'bin', 'npx-cli.js');
  const on = { platform: 'win32', node };
  expect(resolveCommand(['node', 'x.mjs', 'a&b'], on)).toEqual([node, 'x.mjs', 'a&b']);
  expect(resolveCommand(['npx', 'playwright', '%OS%'], on)).toEqual([node, npx, 'playwright', '%OS%']);
  expect(resolveCommand(['npx', 'a'], { platform: 'linux' })).toEqual(['npx', 'a']);
  expect(() => resolveCommand(['x.cmd'], on)).toThrow('x.cmd');
});

it('Windows では窓を隠した PowerShell から別のデスクトップで動かし、終了コードを返す', () => {
  const spawn = vi.fn(() => ({ status: 3 }));
  expect(quietRun(['node', 'x.mjs'], { platform: 'win32', env: {}, spawn })).toBe(3);
  const [command, args, options] = spawn.mock.calls[0];
  expect(command).toBe('powershell.exe');
  expect(args.slice(-4)).toEqual(['-Mode', 'run', '-Parent', String(process.pid)]);
  expect(options.windowsHide).toBe(true);
  expect(options.env.NL_QUIET_DESKTOP).toBe('1');
  expect(options.env.NL_QUIET_COMMAND).toContain('x.mjs');
});

it('別のデスクトップの中・Windows 以外では、そのまま動かす', () => {
  const spawn = vi.fn(() => ({ status: 0 }));
  quietRun(['node', 'x.mjs'], { platform: 'win32', env: { NL_QUIET_DESKTOP: '1' }, spawn });
  quietRun(['node', 'x.mjs'], { platform: 'linux', env: {}, spawn });
  expect(spawn.mock.calls.map((c) => c[0])).toEqual([process.execPath, process.execPath]);
  expect(spawnSync(process.execPath, ['scripts/quiet-run.mjs', 'node', '-e', 'process.exit(7)'], { env: { ...process.env, NL_QUIET_DESKTOP: '1' } }).status).toBe(7);
});

it('動かした物の子孫が人の画面に出した窓だけを数える', () => {
  const rows = ['opened\t10:00:00.000\t0,0,800x600\tchrome.exe:9 < node.exe:5 < claude.exe:1', 'already\t10:00:00.000\t0,0,1x1\tnode.exe:5', 'front\t10:00:01.000\t0,0,9x9\tClaude.exe:55'].map(parseRow);
  expect(windowsFrom(rows, 5).map((r) => r.chain[0])).toEqual(['chrome.exe:9']);
});

it('Windows PowerShell 5.1 が読み違えないよう、窓口の .ps1 は ASCII だけ', () => {
  expect(readFileSync(HELPER).filter((b) => b > 127)).toHaveLength(0);
});
