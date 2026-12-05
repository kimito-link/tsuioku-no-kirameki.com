// browser-guard.test.js — copy:ext の「ブラウザ使用中」判定(browser-guard.mjs)の試験。Issue #867 / web-ios-android#344。
// 正本の試験は web-ios-android/templates/extension-self-update/browser-guard.test.mjs。中身は同じだが、
// このリポの決まりに合わせて2点だけ変えている:
//   - vitest の include が scripts/**/*.test.js なので拡張子を .js にした。
//   - 実機の絶対パスを書かない(check-absolute-paths)。#867 で止まった実際のコマンドラインは、
//     ドライブ名とフォルダ名を join で組み立てて同じ文字列にする(テストの入力であって、その場所には頼らない)。
import { afterEach, describe, expect, test, vi } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  argValue, decideBrowserBusy, listBrowserProcesses, readProfileHasExtension,
  recordBusyStop, summarizeBusyStops, throwawayProfileReason,
} from './browser-guard.mjs';
import { assertBrowserClosed, browserIsRunning, recordCopyExtBusyStop } from './copy-ext.mjs';

const win = (...parts) => parts.join('\\');
const C = 'C:';
const D = 'D:';
const LOCAL = win(C, 'Users', 'rink', 'AppData', 'Local');
const CHROME_UD = win(LOCAL, 'Google', 'Chrome', 'User Data');
const BRAVE_UD = win(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data');
const DEST = [C, 'nicolive-ext'].join('/');
const opts = (has) => ({
  extensionDir: DEST,
  localAppData: LOCAL,
  tempDirs: [win(LOCAL, 'Temp')],
  profileHasExtension: (dir) => has[dir] ?? null,
});

// #867(2026-12-05)で copy:ext を止めたプロセス。
const CHROME_EXE = `"${win(C, 'Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe')}"`;
const resident = { pid: 10, name: 'chrome.exe', commandLine: `${CHROME_EXE} --no-startup-window /prefetch:5` };
const residentChild = { pid: 11, name: 'chrome.exe', commandLine: `${CHROME_EXE} --type=crashpad-handler "--user-data-dir=${CHROME_UD}"` };
const brave = { pid: 20, name: 'brave.exe', commandLine: `"${win(C, 'Program Files', 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')}"` };
const playwright = { pid: 30, name: 'chrome.exe', commandLine: `${win(LOCAL, 'ms-playwright', 'chromium-1200', 'chrome-win', 'chrome.exe')} --enable-automation --user-data-dir=${win(D, 'ai-scratch', 'verify-ext', 'profile')} --remote-debugging-pipe` };
const puppeteer = { pid: 40, name: 'chrome.exe', commandLine: `chrome.exe --headless=new "--user-data-dir=${win(LOCAL, 'Temp', 'puppeteer_dev_chrome_profile-AbC123')}"` };
const headless = { pid: 50, name: 'headless_shell.exe', commandLine: `headless_shell.exe --user-data-dir=${win(C, 'x')}` };
const notepad = { pid: 60, name: 'notepad.exe', commandLine: 'notepad.exe' };

const roots = [];
afterEach(() => {
  vi.restoreAllMocks();
  while (roots.length) rmSync(roots.pop(), { recursive: true, force: true });
});

describe('decideBrowserBusy — #867 の実例', () => {
  test('Brave(拡張なし)・Playwright・puppeteer・headless_shell・子プロセス・関係ないプロセスでは止めない', () => {
    const r = decideBrowserBusy([brave, playwright, puppeteer, headless, notepad, residentChild], opts({ [BRAVE_UD]: false }));
    expect(r.busy).toBe(false);
    expect(r.blocking).toEqual([]);
    expect(r.ignored.map((i) => i.pid).sort()).toEqual([11, 20, 30, 40, 50]);
  });

  test('拡張を読み込んでいる普段の Chrome の常駐は止める(入れ替えで版がそろうと確かめるまで)', () => {
    const r = decideBrowserBusy([resident, brave, playwright], opts({ [CHROME_UD]: true, [BRAVE_UD]: false }));
    expect(r.busy).toBe(true);
    expect(r.blocking.map((b) => b.pid)).toEqual([10]);
  });

  test('拡張の入っていない普段の Chrome は止めない', () => {
    expect(decideBrowserBusy([resident], opts({ [CHROME_UD]: false })).busy).toBe(false);
  });

  test('プロファイルを読めない・判定で例外のときは止める側に倒す', () => {
    expect(decideBrowserBusy([resident], opts({})).busy).toBe(true);
    expect(decideBrowserBusy([resident], { ...opts({}), profileHasExtension: () => { throw new Error('x'); } }).busy).toBe(true);
  });

  test('--load-extension で配布先を読み込んでいれば、AI 用のフォルダでも止める', () => {
    const p = { pid: 70, name: 'chrome.exe', commandLine: `chrome.exe --user-data-dir=${win(D, 'ai-scratch', 'x')} --load-extension=${win(C, 'nicolive-ext')}` };
    expect(decideBrowserBusy([p], opts({})).busy).toBe(true);
  });

  test('既定の場所が分からないブラウザ(Opera・LOCALAPPDATA なし)は止める', () => {
    expect(decideBrowserBusy([{ pid: 80, name: 'opera.exe', commandLine: 'opera.exe' }], opts({})).busy).toBe(true);
    expect(decideBrowserBusy([resident], { ...opts({ [CHROME_UD]: false }), localAppData: '' }).busy).toBe(true);
  });

  test('入力が壊れていれば例外(呼び出し側は止める)', () => {
    expect(() => decideBrowserBusy(null, opts({}))).toThrow();
    expect(() => decideBrowserBusy([], { profileHasExtension: () => false })).toThrow();
  });
});

describe('部品', () => {
  test('argValue は引用符の付け方3通りを取る', () => {
    expect(argValue(`x "--user-data-dir=${win(C, 'a b', 'c')}" --y`, 'user-data-dir')).toBe(win(C, 'a b', 'c'));
    expect(argValue(`x --user-data-dir="${win(C, 'a b')}" --y`, 'user-data-dir')).toBe(win(C, 'a b'));
    expect(argValue(`x --user-data-dir=${win(C, 'ab')} --y`, 'user-data-dir')).toBe(win(C, 'ab'));
    expect(argValue('--foo', 'user-data-dir')).toBeNull();
  });

  test('throwawayProfileReason', () => {
    expect(throwawayProfileReason(win(D, 'ai-scratch', 'x'))).toMatch(/ai-scratch/);
    expect(throwawayProfileReason(join(tmpdir(), 'playwright_chromiumdev_profile-x'))).toBeTruthy();
    expect(throwawayProfileReason(CHROME_UD)).toBeNull();
    expect(throwawayProfileReason(null)).toBeNull();
  });

  test('readProfileHasExtension は各プロファイルの extensions.settings.*.path を見る(実ファイル)', () => {
    const root = mkdtempSync(join(tmpdir(), 'bg-ud-'));
    roots.push(root);
    mkdirSync(join(root, 'Default'));
    mkdirSync(join(root, 'Profile 1'));
    mkdirSync(join(root, 'Crashpad'));
    writeFileSync(join(root, 'Default', 'Secure Preferences'), JSON.stringify({ extensions: { settings: { abc: { path: `${win(C, 'nicolive-ext')}\\` } } } }));
    writeFileSync(join(root, 'Profile 1', 'Preferences'), JSON.stringify({ extensions: { settings: {} } }));
    expect(readProfileHasExtension(root, DEST)).toBe(true);
    expect(readProfileHasExtension(root, [C, 'other-ext'].join('/'))).toBe(false);
    expect(readProfileHasExtension(join(root, 'missing'), DEST)).toBeNull();
  });

  test('listBrowserProcesses: Windows は JSON、失敗は例外', () => {
    const ok = () => ({ status: 0, stdout: JSON.stringify([{ ProcessId: 1, Name: 'chrome.exe', CommandLine: 'chrome.exe' }]) });
    expect(listBrowserProcesses('win32', ok)).toEqual([{ pid: 1, name: 'chrome.exe', commandLine: 'chrome.exe' }]);
    expect(listBrowserProcesses('win32', () => ({ status: 0, stdout: '[]' }))).toEqual([]);
    expect(() => listBrowserProcesses('win32', () => ({ status: 1, stdout: '' }))).toThrow();
    expect(() => listBrowserProcesses('win32', () => ({ status: 0, stdout: '' }))).toThrow();
    expect(listBrowserProcesses('linux', () => ({ status: 0, stdout: '  42 chromium --user-data-dir=x\n' }))).toEqual([
      { pid: 42, name: 'chromium', commandLine: 'chromium --user-data-dir=x' },
    ]);
  });

  test('summarizeBusyStops は直近7日だけ数える', () => {
    const now = new Date('2026-12-05T00:00:00Z');
    const state = { stops: [{ at: '2026-12-04T00:00:00Z' }, { at: '2026-11-20T00:00:00Z' }] };
    expect(summarizeBusyStops(state, now).count).toBe(1);
  });
});

describe('copy-ext への配線(#867)', () => {
  test('browserIsRunning は #867 の一覧なら止めず、拡張入りの常駐 Chrome があれば止める', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const env = { LOCALAPPDATA: LOCAL };
    const hasExtension = (dir) => ({ [CHROME_UD]: false, [BRAVE_UD]: false }[dir] ?? null);
    const quiet = browserIsRunning(DEST, { list: () => [resident, brave, playwright, puppeteer, residentChild], hasExtension, env });
    expect(quiet.busy).toBe(false);
    expect(() => assertBrowserClosed(() => quiet)).not.toThrow();

    const loaded = (dir) => ({ [CHROME_UD]: true, [BRAVE_UD]: false }[dir] ?? null);
    const busy = browserIsRunning(DEST, { list: () => [resident, brave, playwright, puppeteer], hasExtension: loaded, env });
    expect(busy.busy).toBe(true);
    let error;
    try { assertBrowserClosed(() => busy); } catch (e) { error = e; }
    expect(error?.code).toBe('BROWSER_BUSY');
    expect(error.blocking.map((b) => b.pid)).toEqual([10]);
  });

  test('一覧が取れないときは例外=止める(fail-closed)', () => {
    expect(() => browserIsRunning(DEST, { list: () => { throw new Error('一覧なし'); }, hasExtension: () => false, env: {} })).toThrow('一覧なし');
  });

  test('止まった1回を状態ファイルに記録し、BROWSER_BUSY 以外は記録しない', () => {
    const root = mkdtempSync(join(tmpdir(), 'bg-stop-'));
    roots.push(root);
    const stateFile = join(root, '.agent', 'copy-ext-stops.json');
    const busy = Object.assign(new Error('使用中'), { code: 'BROWSER_BUSY', blocking: [{ pid: 10, name: 'chrome', reason: '配布先を読み込んでいるプロファイル' }] });
    const now = () => new Date('2026-12-05T09:00:00Z');
    recordCopyExtBusyStop(busy, { stateFile, now });
    recordCopyExtBusyStop(new Error('別の失敗'), { stateFile, now });
    const state = JSON.parse(readFileSync(stateFile, 'utf8'));
    expect(state.stops).toEqual([{ at: '2026-12-05T09:00:00.000Z', blocking: ['配布先を読み込んでいるプロファイル'] }]);
    expect(summarizeBusyStops(state, new Date('2026-12-06T00:00:00Z')).count).toBe(1);
    // 直近200件だけ残す
    for (let i = 0; i < 205; i++) recordBusyStop(stateFile, { at: now().toISOString(), blocking: [] });
    expect(JSON.parse(readFileSync(stateFile, 'utf8')).stops).toHaveLength(200);
  });

  test('記録に失敗しても本来のエラーを隠さない', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const busy = Object.assign(new Error('使用中'), { code: 'BROWSER_BUSY' });
    expect(recordCopyExtBusyStop(busy, { record: () => { throw new Error('EACCES'); } })).toBeNull();
  });
});
