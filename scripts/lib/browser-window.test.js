// browser-window.test.js — 人が使っている Windows で、試験のブラウザが窓を出して入力先を奪わないこと。
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { browserWindow, windowAllowed } from './browser-window.mjs';

it('Windows は窓を出さず、拡張を読める channel を返す', () => {
  expect(browserWindow({}, 'win32')).toEqual({ headless: true, channel: 'chromium' });
});

it('Windows で窓を出せるのは、人の画面と別のデスクトップの中だけ', () => {
  expect(browserWindow({ NL_SHOW_WINDOW: '1' }, 'win32').headless).toBe(true);
  expect(browserWindow({ NL_SHOW_WINDOW: '1', NL_QUIET_DESKTOP: '1' }, 'win32')).toEqual({ headless: false });
  expect([windowAllowed({}, 'win32'), windowAllowed({ NL_QUIET_DESKTOP: '1' }, 'win32'), windowAllowed({}, 'linux')]).toEqual([false, true, true]);
});

it('CI(Linux の xvfb)は今までどおり窓あり。PW_HEADLESS=1 はどこでも窓なし', () => {
  expect(browserWindow({ CI: 'true' }, 'linux')).toEqual({ headless: false });
  expect(browserWindow({ PW_HEADLESS: '1' }, 'linux').headless).toBe(true);
});

/** 窓を出すかを browserWindow() を通さずに決めている行 */
const decidesAlone = (line) => !/^\s*(\/\/|\*)/.test(line)
  && /headless:/.test(line.replace(/headless:\s*true\b/g, '')) && !/browserWindow\(\)\.headless|&& windowAllowed\(\)\)/.test(line);

it('窓を出すかを自分で決める書き方を見つける', () => {
  for (const line of ['  headless: false,', '  headless: !headed,', "  headless: process.env.CI === 'true',"]) expect(decidesAlone(line)).toBe(true);
  for (const line of ['  headless: true,', '  headless: !(headed && windowAllowed()),', '// headless: false']) expect(decidesAlone(line)).toBe(false);
});

it('リポの中のブラウザ起動は、窓を出すかを browser-window.mjs だけで決める', () => {
  const files = execFileSync('git', ['ls-files', 'scripts', 'tests/e2e', 'tools', 'native', 'mobile/scripts', 'playwright*.js'], { encoding: 'utf8' })
    .split('\n').filter((f) => /\.(mjs|cjs|js)$/.test(f) && !/\.test\.js$/.test(f));
  expect(files.length).toBeGreaterThan(100);
  const alone = files.filter((file) => readFileSync(file, 'utf8').split('\n').some(decidesAlone));
  expect(alone).toEqual(['scripts/lib/browser-window.mjs']);
});

it('窓ありで動かす npm の入口は別のデスクトップからだけ動かす', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  const direct = Object.entries(scripts).filter(([, c]) => /--(headed|debug)\b/.test(c) && !/scripts\/(run-e2e|quiet-run)\.mjs/.test(c));
  expect(direct).toEqual([]);
});
