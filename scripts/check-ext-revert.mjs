/** check-ext-revert.mjs — 動いている拡張が「戻す印」のあるときだけ古い版へ読み直し、保存した記録が残るかを実ブラウザで確かめる。
 *  使い方: xvfb-run -a node scripts/check-ext-revert.mjs [古い版の extension フォルダ]
 *    ビルド済みの extension/ を一時フォルダへ写して試す。普段の Chrome には触らない。
 *    古い版のフォルダを渡すと本当に古いコードへ戻す。渡さないと同じコードの版番号だけ下げる。
 *  終了コード: 0 = 期待どおり / 1 = 違う。判定の正本は src/extension/self-update.js。 */
import { chromium } from 'playwright';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { browserWindow } from './lib/browser-window.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = mkdtempSync(join(tmpdir(), 'revert-check-'));
const ext = join(root, 'ext');
cpSync(join(repo, 'extension'), ext, { recursive: true });
const manifestPath = join(ext, 'manifest.json');
const original = JSON.parse(readFileSync(manifestPath, 'utf8'));
const olderDir = process.argv[2] ? resolve(process.argv[2]) : '';
const older = olderDir ? JSON.parse(readFileSync(join(olderDir, 'manifest.json'), 'utf8')).version : original.version.replace(/(\d+)$/, (n) => String(Number(n) - 3));
/** 配布先フォルダの中身を置き換える(本番の入れ替えと同じく、動いている拡張はそのまま)。 */
const place = (from, version) => {
  if (olderDir) { rmSync(ext, { recursive: true, force: true }); cpSync(from, ext, { recursive: true }); }
  else writeFileSync(manifestPath, JSON.stringify({ ...original, version }));
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// 試験用ブラウザはデベロッパーモードを入れておく(切ってあると、読み直した瞬間に展開した拡張が無効になる)。
mkdirSync(join(root, 'profile/Default'), { recursive: true });
writeFileSync(join(root, 'profile/Default/Preferences'), JSON.stringify({ extensions: { ui: { developer_mode: true } } }));

const ctx = await chromium.launchPersistentContext(join(root, 'profile'), {
  ...browserWindow(),
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', '--no-default-browser-check'],
});
let exitCode = 1;
try {
  let sw = ctx.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  for (let i = 0; i < 100 && !sw; i++) { await wait(100); sw = ctx.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')); }
  if (!sw) throw new Error('拡張の本体が見つかりません');
  const id = new URL(sw.url()).host;
  /** 拡張の画面で式を動かす。画面は後ろのタブで開く(前面に拡張の画面があると入れ替えを待つ決まりのため)。 */
  const inExtension = async (fn) => {
    for (let i = 0; i < 20; i++) {
      const page = await ctx.newPage();
      const front = await ctx.newPage();
      try {
        await page.goto(`chrome-extension://${id}/status.html`);
        await front.bringToFront();
        return await page.evaluate(fn);
      } catch { await wait(500); /* 読み直しの最中。もう一度 */ } finally {
        await page.close();
        await front.close();
      }
    }
    throw new Error('拡張の画面に届きません');
  };
  const running = () => inExtension(() => chrome.runtime.getManifest().version);
  const look = async () => {
    await inExtension(() => chrome.runtime.sendMessage({ type: 'NL_SELF_UPDATE_CHECK_NOW' }).catch(() => {}));
    await wait(4000);
    return running();
  };
  const record = () => inExtension(() => chrome.storage.local.get('revertCheckRecord').then((o) => o.revertCheckRecord?.comments));

  const out = { newer: original.version, older, start: await running() };
  await inExtension(() => chrome.storage.local.set({ revertCheckRecord: { comments: 123 } }));
  place(olderDir, older);
  out.olderWithoutMark = await look();
  writeFileSync(join(ext, 'revert-to.json'), JSON.stringify({ version: older }));
  out.olderWithMark = await look();
  out.recordAfterRevert = await record();
  rmSync(join(ext, 'revert-to.json'));
  place(join(repo, 'extension'), original.version);
  out.resumed = await look();
  out.recordAfterResume = await record();
  const ok = out.start === original.version && out.olderWithoutMark === original.version && out.olderWithMark === older
    && out.recordAfterRevert === 123 && out.resumed === original.version && out.recordAfterResume === 123;
  console.log(JSON.stringify({ ok, ...out }, null, 1));
  exitCode = ok ? 0 : 1;
} finally {
  await ctx.close();
  rmSync(root, { recursive: true, force: true });
}
process.exitCode = exitCode;
