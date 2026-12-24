/**
 * SKIP_E2E=1 のときは成功終了（CI などディスプレイなし環境用）。
 * それ以外は playwright test を起動する。Windows では --headed でも人の画面に窓を出さない(quiet-run.mjs)。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietRun } from './quiet-run.mjs';

if (process.env.SKIP_E2E === '1') {
  console.log('SKIP_E2E=1: Playwright E2E をスキップしました。');
  process.exit(0);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');
process.exit(quietRun(['node', cli, 'test', ...process.argv.slice(2)], { cwd: root }));
