// browser-window.test.js — 人が使っている Windows で、試験のブラウザが窓を出して入力先を奪わないこと。
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { browserWindow } from './browser-window.mjs';

it('Windows は窓を出さず、拡張を読める channel を返す', () => {
  expect(browserWindow({}, 'win32')).toEqual({ headless: true, channel: 'chromium' });
});

it('Windows でも NL_SHOW_WINDOW=1 のときだけ窓を出す', () => {
  expect(browserWindow({ NL_SHOW_WINDOW: '1' }, 'win32')).toEqual({ headless: false });
});

it('CI(Linux の xvfb)は今までどおり窓あり。PW_HEADLESS=1 はどこでも窓なし', () => {
  expect(browserWindow({ CI: 'true' }, 'linux')).toEqual({ headless: false });
  expect(browserWindow({ PW_HEADLESS: '1' }, 'linux').headless).toBe(true);
});

it('試験と計測のファイルに、窓ありの直書きが無い', () => {
  const files = execFileSync('git', ['ls-files', 'scripts/*.mjs', 'scripts/**/*.mjs', 'tests/e2e/*.js', 'playwright*.js'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  expect(files.length).toBeGreaterThan(50);
  const direct = files.filter((file) => readFileSync(file, 'utf8').split('\n').some((line) => !/^\s*(\/\/|\*)/.test(line) && /headless:\s*false/.test(line)));
  expect(direct).toEqual(['scripts/lib/browser-window.mjs']);
});
