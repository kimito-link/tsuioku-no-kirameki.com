/**
 * verify-store-update.mjs — ストア版の更新の案内を、本物の Chromium の自動更新で通しで確かめる。
 *
 *   古い版を CRX で入れる → 新しい版を手元の更新サーバーに置く → Chromium が受け取る →
 *   開いている横の欄(ニコ生・それ以外)の右上に赤い数字のアイコンが出る → 「更新する」で入れ替わる → 新しい版では出ない。
 *
 * 使い方(Linux の使い捨て環境・root): npm run build && node scripts/verify-store-update.mjs <ポリシーの置き場> [スクショの保存先]
 * 拡張を更新サーバーから入れるには企業ポリシーが要る。置き場は、Playwright の Chrome for Testing が読む managed フォルダ。
 * そこに1枚置き、終わったら消す。
 */
import { createHash, generateKeyPairSync, createPublicKey } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { compareSemver } from '../src/lib/changelog.js';
import { browserWindow } from './lib/browser-window.mjs';

if (process.platform !== 'linux' || process.getuid?.() !== 0) {
  console.error('Linux の root で動かしてください(企業ポリシーを置くため)');
  process.exit(2);
}

const [policyDir, shotDir = ''] = process.argv.slice(2);
if (!policyDir) {
  console.error('ポリシーの置き場を渡してください');
  process.exit(2);
}
const work = mkdtempSync(join(tmpdir(), 'nl-store-update-'));
const exe = process.env.CHROMIUM_PATH || chromium.executablePath();
const policyFile = join(policyDir, 'nl-verify-store-update.json');

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = join(work, 'key.pem');
writeFileSync(pem, privateKey.export({ type: 'pkcs8', format: 'pem' }));
const der = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
const id = [...createHash('sha256').update(der).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');

let offered = '';
const server = createServer((req, res) => {
  if (req.url?.startsWith('/update.xml')) {
    res.setHeader('content-type', 'application/xml');
    res.end(`<?xml version='1.0' encoding='UTF-8'?><gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'><app appid='${id}'><updatecheck codebase='${base}/${offered}.crx' version='${offered}'/></app></gupdate>`);
  } else {
    res.setHeader('content-type', 'application/x-chrome-extension');
    res.end(readFileSync(join(work, req.url || '')));
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', () => r(null)));
const base = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;

function pack(version) {
  const dir = join(work, version);
  cpSync('extension', dir, { recursive: true });
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  delete m.key;
  Object.assign(m, { version, update_url: `${base}/update.xml` });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m));
  execFileSync(exe, ['--headless=new', '--no-sandbox', `--pack-extension=${dir}`, `--pack-extension-key=${pem}`], { stdio: 'ignore' });
}

// いまのソースを「新しい版」、同じ中身で番号だけ古いものを「古い版」として使う。
// 次の提出のために先に書いた一言があれば、新しい版の番号をそれに合わせる。
const current = JSON.parse(readFileSync('extension/manifest.json', 'utf8')).version;
const noted = JSON.parse(readFileSync('tsuioku-no-kirameki/update-notes.json', 'utf8')).extension.map((e) => e.version);
const next = [current, ...noted].sort(compareSemver).at(-1);
const running = next.replace(/\d+$/, '1');
const fails = [];
const check = (ok, label) => { console.log(`${ok ? '○' : '×'} ${label}`); if (!ok) fails.push(label); };

let ctx;
try {
  pack(running);
  pack(next);
  offered = running;
  mkdirSync(policyDir, { recursive: true });
  // DeveloperToolsAvailability=1: ポリシーで入れた拡張の画面は、既定だと Playwright から操作できない。
  writeFileSync(policyFile, JSON.stringify({ ExtensionInstallForcelist: [`${id};${base}/update.xml`], DeveloperToolsAvailability: 1 }));
  ctx = await chromium.launchPersistentContext(join(work, 'profile'), {
    executablePath: exe,
    ...browserWindow(),
    args: ['--headless=new', '--no-sandbox'],
    ignoreDefaultArgs: ['--disable-extensions', '--disable-background-networking', '--disable-component-extensions-with-background-pages'],
    viewport: { width: 420, height: 800 },
    deviceScaleFactor: 2
  });
  // 一言は公開ページから読む。公開前の内容を確かめるため、リポの中身を返す。
  await ctx.route('https://tsuioku-no-kirameki.com/update-notes.json', (r) =>
    r.fulfill({ path: 'tsuioku-no-kirameki/update-notes.json', headers: { 'access-control-allow-origin': '*' } }));
  const url = (page) => `chrome-extension://${id}/${page}`;
  // 入る前・入れ替え中に開いた画面は Chromium に閉じられるので、本体が答えるまで開き直す。
  const open = async (page) => {
    for (let i = 0; ; i++) {
      const p = await ctx.newPage();
      try {
        await p.goto(url(page));
        await p.waitForFunction(() => Boolean(chrome.runtime?.id));
        return p;
      } catch (e) {
        if (i > 40) throw e;
        await p.close().catch(() => {});
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  };
  const shot = async (p, name) => { if (shotDir) { mkdirSync(shotDir, { recursive: true }); await p.screenshot({ path: join(shotDir, `${name}.png`) }); } };
  const version = (p) => p.evaluate(() => chrome.runtime.getManifest().version);

  await (await open('popup.html')).waitForTimeout(3000).catch(() => {}); // 入った直後の初期化を待つ
  // 開発用の読み込みでは開かないので、ストアと同じ入り方をするここで見る。
  const consent = async (p) => (await p.evaluate(() => chrome.storage.local.get('nls_recording_consent_v1'))).nls_recording_consent_v1;
  const welcome = ctx.pages().find((p) => p.url().startsWith(url('welcome.html')));
  check(Boolean(welcome), '入れた直後に「同意して始める」のページが開く');
  if (welcome) {
    console.log('同意の前:', JSON.stringify(await consent(welcome)));
    await shot(welcome, 'welcome');
    await welcome.getByRole('button', { name: '同意して始める' }).click();
    await welcome.waitForTimeout(1000);
    console.log('同意の後:', JSON.stringify(await consent(welcome)));
  }
  const [panel, other] = [await open('popup.html'), await open('yt-sidepanel.html')];
  for (const [page, p] of /** @type {const} */ ([['popup.html', panel], ['yt-sidepanel.html', other]])) {
    await p.waitForTimeout(2000);
    check(await p.locator('.nl-update-badge').isHidden(), `${page}: 新しい版が無いときは出ない(v${await version(p)})`);
  }

  offered = next;
  console.log('更新の確認:', JSON.stringify(await panel.evaluate(() => chrome.runtime.requestUpdateCheck())));
  const badge = panel.locator('.nl-update-badge');
  await badge.waitFor({ state: 'visible', timeout: 60_000 });
  check(await other.locator('.nl-update-badge').isVisible(), 'ニコ生以外の横の欄にも出る');
  await badge.click();
  const text = (await panel.locator('.nl-update-panel').innerText()).replace(/\s+/g, ' ');
  check(text.includes('君斗りんくの追憶のきらめきのバージョンアップしてください') && text.includes(`v${next}`), `押すと v${next} の案内が開く`);
  check((await version(panel)) === running, 'ボタンを押すまでは古い版のまま動く');
  await panel.waitForTimeout(1500);
  check((await panel.locator('.nl-update-panel__note').textContent()) !== `v${next}`, '何が良くなったかの一言が付く');
  await shot(panel, 'notice');

  await panel.locator('.nl-update-panel__later').click();
  await panel.reload();
  await panel.waitForTimeout(2000);
  check(await panel.locator('.nl-update-badge').isHidden(), '「あとで」のあとは、開き直しても同じ版の案内は出ない');

  await panel.evaluate(() => chrome.storage.local.remove('nls_update_ready_dismissed_v1'));
  await badge.click();
  await panel.locator('.nl-update-panel__apply').click();
  await new Promise((r) => setTimeout(r, 4000));
  const after = await open('popup.html');
  await after.waitForTimeout(2000);
  check((await version(after)) === next, `「更新する」で v${next} に入れ替わる`);
  check(await after.locator('.nl-update-badge').isHidden(), '最新版では案内が出ない');
  await shot(after, 'after');
} catch (e) {
  check(false, String(e));
} finally {
  await ctx?.close().catch(() => {});
  server.close();
  rmSync(policyFile, { force: true });
  rmSync(work, { recursive: true, force: true });
}
process.exit(fails.length ? 1 : 0);
