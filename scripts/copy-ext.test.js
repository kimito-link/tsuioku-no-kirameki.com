import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, cpSync, renameSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { compareVersions, copyExtension, snapshot, assertBrowserClosed, isolatedGitEnvironment, ensureParentDir, userDataDirOf, profilesLoadExtension, blockingBrowsers, renameWithRetry, runtimeNote, wantsRequireClosed } from './copy-ext.mjs';
import { inspectDeployment } from './verify-deploy.mjs';

const roots = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'kirameki-deploy-test-'));
  roots.push(root);
  const source = join(root, 'source');
  const destination = join(root, 'installed');
  function make(dir, version, text = version) {
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ version, key: 'same-public-key' }));
    writeFileSync(join(dir, 'dist/popup.js'), text);
  }
  make(source, '0.1.2284');
  make(destination, '0.1.2262');
  return { root, source, destination, make, isBrowserRunning: () => false, copy: (a, b) => cpSync(a, b, { recursive: true }) };
}
function diskVersion(dir) { return JSON.parse(readFileSync(join(dir, 'manifest.json'))).version; }

describe('copy-ext の安全な配布', () => {
  it('新旧の数値版を比較する', () => {
    expect(compareVersions('0.1.2262', '0.1.2284')).toBeLessThan(0);
    expect(compareVersions('0.1.2284', '0.1.2284')).toBe(0);
    expect(compareVersions('0.2.0', '0.1.9999')).toBeGreaterThan(0);
  });
  it('使用中・判定不能なら停止する', () => {
    expect(() => assertBrowserClosed(() => true)).toThrow('使用中');
    expect(() => assertBrowserClosed(() => { throw new Error('unavailable'); })).toThrow('unavailable');
  });
  it('0.1.2262から新版へ配布し全ファイルが一致する', () => {
    const f = fixture();
    expect(copyExtension(f)).toEqual({ action: 'copied', version: '0.1.2284', browserRunning: false });
    expect(snapshot(f.source)).toBe(snapshot(f.destination));
    expect(existsSync(`${f.destination}.old`)).toBe(false);
    expect(existsSync(`${f.destination}.deploy-lock`)).toBe(false);
  });
  it('既定は Chrome を開いたままでも入れ替え、自己更新で2分以内と報告する', () => {
    const f = fixture();
    const result = copyExtension({ ...f, isBrowserRunning: () => ({ busy: true, blocking: [] }) });
    expect(result).toEqual({ action: 'copied', version: '0.1.2284', browserRunning: true });
    expect(snapshot(f.source)).toBe(snapshot(f.destination));
    expect(runtimeNote(result)).toContain('2分以内');
  });
  it('ブラウザの判定ができなくても入れ替えは止めない(報告は「分からない」)', () => {
    const f = fixture();
    const result = copyExtension({ ...f, isBrowserRunning: () => { throw new Error('ps 失敗'); } });
    expect(result.browserRunning).toBe(null);
    expect(diskVersion(f.destination)).toBe('0.1.2284');
  });
  it('--require-closed のときは視聴中の配布先に一切書き込まない', () => {
    const f = fixture(); const before = snapshot(f.root);
    expect(() => copyExtension({ ...f, requireClosed: true, isBrowserRunning: () => true })).toThrow('使用中');
    expect(snapshot(f.root)).toBe(before);
  });
  it('--require-closed のときはコピー中にブラウザが起動したら切り替えない', () => {
    const f = fixture(); let checks = 0;
    expect(() => copyExtension({ ...f, requireClosed: true, isBrowserRunning: () => ++checks > 1 })).toThrow('使用中');
    expect(diskVersion(f.destination)).toBe('0.1.2262');
  });
  it('Chrome がファイルを読んでいる瞬間の rename 失敗(EBUSY)は待ってやり直す', () => {
    const f = fixture(); let busy = 3;
    const result = copyExtension({ ...f, renameRetry: { sleep: () => {} }, rename: (a, b) => {
      if (busy > 0) { busy--; throw Object.assign(new Error('resource busy'), { code: 'EBUSY' }); }
      renameSync(a, b);
    } });
    expect(result.action).toBe('copied');
    expect(diskVersion(f.destination)).toBe('0.1.2284');
  });
  it('rename のやり直しは回数で打ち切り、関係ない失敗はやり直さない', () => {
    let calls = 0;
    const always = () => { calls++; throw Object.assign(new Error('locked'), { code: 'EPERM' }); };
    expect(() => renameWithRetry(always, 'a', 'b', { attempts: 4, sleep: () => {} })).toThrow('locked');
    expect(calls).toBe(4);
    calls = 0;
    expect(() => renameWithRetry(() => { calls++; throw Object.assign(new Error('gone'), { code: 'ENOENT' }); }, 'a', 'b', { sleep: () => {} })).toThrow('gone');
    expect(calls).toBe(1);
  });
  it('閉じてから配る指定は引数か環境変数で選ぶ', () => {
    expect(wantsRequireClosed(['node', 'copy-ext.mjs'], {})).toBe(false);
    expect(wantsRequireClosed(['--require-closed'], {})).toBe(true);
    expect(wantsRequireClosed([], { NL_EXT_REQUIRE_CLOSED: '1' })).toBe(true);
  });
  it('古い版・同版異内容は上書きしない', () => {
    const f = fixture(); f.make(f.destination, '0.1.2285');
    expect(() => copyExtension(f)).toThrow('古い版');
    f.make(f.destination, '0.1.2284', 'different');
    expect(() => copyExtension(f)).toThrow('同じ版番号');
  });
  it('同一内容は差し替えない', () => {
    const f = fixture(); cpSync(f.source, f.destination, { recursive: true });
    expect(copyExtension(f).action).toBe('same');
  });
  it('ローカル音源を保持し、再実行しても同じ版で成功する', () => {
    const f = fixture(); mkdirSync(join(f.destination, 'sound/custom'), { recursive: true });
    writeFileSync(join(f.destination, 'sound/custom/licensed.mp3'), 'private-local-sound');
    copyExtension(f);
    expect(readFileSync(join(f.destination, 'sound/custom/licensed.mp3'), 'utf8')).toBe('private-local-sound');
    expect(copyExtension(f).action).toBe('same');
    expect(inspectDeployment(f.source, f.destination).action).toBe('disk-matches');
  });
  it('2回目のrename失敗でも旧版を復元する', () => {
    const f = fixture(); const before = snapshot(f.destination);
    expect(() => copyExtension({ ...f, rename: (a, b) => {
      if (a.includes('.staging-')) throw new Error('rename blocked');
      renameSync(a, b);
    } })).toThrow('rename blocked');
    expect(snapshot(f.destination)).toBe(before);
  });
  it('切替後の内容照合失敗でも旧版を復元する', () => {
    const f = fixture(); const before = snapshot(f.destination);
    expect(() => copyExtension({ ...f, verify: (path) => path === f.destination ? 'corrupted' : snapshot(path) })).toThrow('切替後');
    expect(snapshot(f.destination)).toBe(before);
  });
  it('コピー失敗・コピー元の途中変更で旧版を保持する', () => {
    const f = fixture();
    expect(() => copyExtension({ ...f, copy: () => { throw new Error('copy failed'); } })).toThrow('copy failed');
    expect(diskVersion(f.destination)).toBe('0.1.2262');
    expect(() => copyExtension({ ...f, copy: (a, b) => {
      cpSync(a, b, { recursive: true }); writeFileSync(join(a, 'dist/popup.js'), 'changed');
    } })).toThrow('照合');
    expect(diskVersion(f.destination)).toBe('0.1.2262');
  });
  it('公開鍵が違う拡張を上書きしない', () => {
    const f = fixture(); writeFileSync(join(f.source, 'manifest.json'), JSON.stringify({ version: '0.1.2284', key: 'other' }));
    expect(() => copyExtension(f)).toThrow('公開鍵');
  });
  it('壊れたmanifestは旧版に触れる前に止める', () => {
    const f = fixture(); writeFileSync(join(f.source, 'manifest.json'), '{');
    expect(() => copyExtension(f)).toThrow();
    expect(diskVersion(f.destination)).toBe('0.1.2262');
  });
  it('残存lockは削除せず排他する', () => {
    const f = fixture(); mkdirSync(`${f.destination}.deploy-lock`);
    expect(() => copyExtension(f)).toThrow();
    expect(existsSync(`${f.destination}.deploy-lock`)).toBe(true);
    expect(diskVersion(f.destination)).toBe('0.1.2262');
  });
  it('中断した退避を復元して停止する', () => {
    const f = fixture(); renameSync(f.destination, `${f.destination}.old`);
    expect(() => copyExtension(f)).toThrow('前回配布');
    expect(diskVersion(f.destination)).toBe('0.1.2262');
  });
  it('退避が残っていたら勝手に削除しない', () => {
    const f = fixture(); f.make(`${f.destination}.old`, '0.1.2250');
    expect(() => copyExtension(f)).toThrow('前回配布');
    expect(diskVersion(`${f.destination}.old`)).toBe('0.1.2250');
  });
  it('復元も失敗したら退避先を保持する', () => {
    const f = fixture();
    expect(() => copyExtension({ ...f, rename: (a, b) => {
      if (a.includes('.staging-') || a.endsWith('.old')) throw new Error('locked');
      renameSync(a, b);
    } })).toThrow('復元失敗');
    expect(diskVersion(`${f.destination}.old`)).toBe('0.1.2262');
  });
  it('パス重複・同期先は拒否する', () => {
    const f = fixture();
    expect(() => copyExtension({ ...f, destination: f.source })).toThrow('重なって');
    expect(() => copyExtension({ ...f, destination: join(f.source, 'nested') })).toThrow('重なって');
    expect(() => copyExtension({ ...f, destination: join(f.root, 'OneDrive', 'dest') })).toThrow('同期フォルダ');
  });
  it('junction先を変更しない', () => {
    const f = fixture(); const link = join(f.root, 'linked');
    symlinkSync(f.destination, link, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => copyExtension({ ...f, destination: link })).toThrow('リンク');
    expect(diskVersion(f.destination)).toBe('0.1.2262');
  });
  it('配布照合で自分自身・古い版・欠損を成功と報告しない', () => {
    const f = fixture();
    expect(() => inspectDeployment(f.source, f.source)).toThrow('自身');
    expect(() => inspectDeployment(f.source, f.destination)).toThrow('版が不一致');
    cpSync(f.source, f.destination, { recursive: true });
    rmSync(join(f.destination, 'dist/popup.js'));
    expect(() => inspectDeployment(f.source, f.destination)).toThrow('内容が不一致');
  });
});

it('ローカル音源のroot junctionを辿らず旧版を復元する', () => {
  const f = fixture(); const external = join(f.root, 'private-assets');
  mkdirSync(external); writeFileSync(join(external, 'secret'), 'must-stay-here');
  mkdirSync(join(f.destination, 'sound'));
  symlinkSync(external, join(f.destination, 'sound/custom'), process.platform === 'win32' ? 'junction' : 'dir');
  expect(() => copyExtension(f)).toThrow('リンク');
  expect(diskVersion(f.destination)).toBe('0.1.2262');
  expect(readFileSync(join(external, 'secret'), 'utf8')).toBe('must-stay-here');
});

it('音源を除外する照合でもjunctionは拒否する', () => {
  const f = fixture(); cpSync(f.source, f.destination, { recursive: true });
  const external = join(f.root, 'external'); mkdirSync(external);
  mkdirSync(join(f.destination, 'sound'));
  symlinkSync(external, join(f.destination, 'sound/custom'), process.platform === 'win32' ? 'junction' : 'dir');
  expect(() => inspectDeployment(f.source, f.destination)).toThrow('リンク');
});

it('復元前の新版削除が失敗しても旧版の保持先を報告する', () => {
  const f = fixture();
  expect(() => copyExtension({ ...f,
    verify: (path) => path === f.destination ? 'broken' : snapshot(path),
    remove: () => { throw new Error('delete locked'); }
  })).toThrow(`旧版は ${f.destination}.old`);
  expect(diskVersion(`${f.destination}.old`)).toBe('0.1.2262');
});


it('Gitローカル環境だけを除き、認証設定と入力envは保持する', () => {
  const env = { GIT_DIR: 'caller.git', GIT_NAMESPACE: 'caller', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.bare',
    GIT_CONFIG_VALUE_0: 'true', GIT_SSH_COMMAND: 'ssh -i private-key', GIT_ASKPASS: 'askpass', PATH: 'bin' };
  expect(isolatedGitEnvironment(env)).toEqual({ GIT_SSH_COMMAND: env.GIT_SSH_COMMAND, GIT_ASKPASS: 'askpass', PATH: 'bin' });
  expect(env.GIT_DIR).toBe('caller.git');
});

describe('ensureParentDir(ドライブ直下で EPERM にならない)', () => {
  it('親がドライブ直下・既存フォルダなら mkdir を呼ばない', () => {
    const calls = [];
    const makeDir = (p) => calls.push(p);
    expect(ensureParentDir('/nicolive-ext', { exists: () => false, makeDir })).toBe(false);
    expect(ensureParentDir('/opt/a/nicolive-ext', { exists: () => true, makeDir })).toBe(false);
    expect(calls).toEqual([]);
  });
  it('無い親フォルダだけ作る', () => {
    const root = mkdtempSync(join(tmpdir(), 'nl-parent-'));
    try {
      const dest = join(root, 'a', 'b', 'nicolive-ext');
      expect(ensureParentDir(dest)).toBe(true);
      expect(existsSync(join(root, 'a', 'b'))).toBe(true);
      expect(existsSync(dest)).toBe(false);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

describe('copy-ext: 拡張を読み込んでいるブラウザだけで止める(Issue #867)', () => {
  // 実機の絶対パスを書かない(check-absolute-paths)。一時フォルダの下に見立てる。
  const base = join(tmpdir(), 'kirameki-867');
  const lad = join(base, 'AppData', 'Local');
  const chromeRoot = resolve(lad, 'Google/Chrome/User Data');
  const dest = join(base, 'nicolive-ext');
  const cap = join(base, 'ai-scratch', 'cap2');
  const spaced = join(base, 'a b');
  const pup = join(base, 'puppeteer_dev_chrome_profile-x');
  const tt = join(base, 'tsuioku-tt-profile');
  const loads = (roots) => (root) => roots.map((r) => resolve(r).toLowerCase()).includes(root.toLowerCase());

  it('--user-data-dir があればそこ、無ければ既定の場所をプロファイルの親とみなす', () => {
    expect(userDataDirOf({ Name: 'chrome.exe', CommandLine: '"chrome.exe"' }, lad)).toBe(chromeRoot);
    expect(userDataDirOf({ Name: 'chrome.exe', CommandLine: `chrome.exe --user-data-dir=${cap} --no-first-run` }, lad)).toBe(resolve(cap));
    expect(userDataDirOf({ Name: 'chrome.exe', CommandLine: `chrome.exe --user-data-dir="${spaced}" --x` }, lad)).toBe(resolve(spaced));
    expect(userDataDirOf({ Name: 'chrome.exe', CommandLine: null }, lad)).toBeNull();
    expect(userDataDirOf({ Name: 'opera.exe', CommandLine: 'opera.exe' }, lad)).toBeNull();
  });

  it('AI の試験用ブラウザと拡張の無いブラウザは数えず、常駐の普段の Chrome は数える', () => {
    const procs = [
      { Name: 'chrome.exe', CommandLine: `chrome.exe --user-data-dir=${cap}` },
      { Name: 'chrome.exe', CommandLine: `chrome.exe --user-data-dir=${pup}` },
      { Name: 'brave.exe', CommandLine: 'brave.exe' },
    ];
    const opts = { destination: dest, localAppData: lad, loadsExtension: loads([chromeRoot]) };
    expect(blockingBrowsers(procs, opts)).toEqual([]);
    const bg = { Name: 'chrome.exe', CommandLine: '"chrome.exe"' };
    expect(blockingBrowsers([...procs, bg], opts)).toEqual([bg]);
  });

  it('試験用でも配布先を読み込んでいるプロファイルなら止める', () => {
    const p = { Name: 'chrome.exe', CommandLine: `chrome.exe --user-data-dir=${tt}` };
    expect(blockingBrowsers([p], { destination: dest, localAppData: lad, loadsExtension: loads([tt]) })).toEqual([p]);
  });

  it('判定できないものは止める側に倒す(コマンドラインが読めない・場所が分からない・読み取り失敗)', () => {
    const opts = { destination: dest, localAppData: lad, loadsExtension: () => false };
    expect(blockingBrowsers([{ Name: 'chrome.exe', CommandLine: null }], opts)).toHaveLength(1);
    expect(blockingBrowsers([{ Name: 'opera.exe', CommandLine: 'opera.exe' }], opts)).toHaveLength(1);
    expect(() => blockingBrowsers([{ Name: 'chrome.exe', CommandLine: 'chrome.exe' }], { ...opts, loadsExtension: () => { throw new Error('EACCES'); } })).toThrow('EACCES');
  });

  it('Preferences に配布先のパスがあるプロファイルを見つける', () => {
    const root = mkdtempSync(join(tmpdir(), 'ud-'));
    roots.push(root);
    mkdirSync(join(root, 'Default'));
    mkdirSync(join(root, 'Profile 45'));
    writeFileSync(join(root, 'Default', 'Preferences'), '{"a":1}');
    expect(profilesLoadExtension(root, dest)).toBe(false);
    writeFileSync(join(root, 'Profile 45', 'Secure Preferences'), JSON.stringify({ path: resolve(dest) }));
    expect(profilesLoadExtension(root, dest)).toBe(true);
    expect(profilesLoadExtension(join(root, 'none'), dest)).toBe(true);
  });
});
