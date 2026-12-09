/**
 * ensure-dist-fresh.mjs — 作業ツリーの dist が最新でなければ build し、build 後の鮮度を検証する。
 *
 * ■ 役割
 *   PR では dist/ の再生成差分を持たないため、チェックアウト直後や dist が無い/古い状態でも
 *   単体試験・E2E・拡張読み込み検証が必ず最新ソースから build された拡張を使うようにする。
 *   build に失敗した場合、または build 後も鮮度検証に通らない場合は必ず失敗(exit 1 / throw)する。
 */
import { spawnSync } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {{ root?: string, force?: boolean, quiet?: boolean, env?: NodeJS.ProcessEnv }} [options]
 * @returns {{ rebuilt: boolean }}
 */
export function ensureDistFresh(options = {}) {
  const root = resolve(options.root || DEFAULT_ROOT);
  const env = options.env || process.env;
  const freshScript = join(root, 'scripts', 'check-dist-fresh.mjs');
  const buildScript = join(root, 'scripts', 'build.mjs');

  if (!options.force) {
    const pre = spawnSync(process.execPath, [freshScript], {
      cwd: root,
      encoding: 'utf8',
      env,
      stdio: 'pipe'
    });
    if (pre.status === 0) {
      return { rebuilt: false };
    }
  }

  if (!options.quiet) {
    console.log('[ensure-dist-fresh] dist が未生成または古いため build を実行します...');
  }
  const built = spawnSync(process.execPath, [buildScript], {
    cwd: root,
    encoding: 'utf8',
    env,
    stdio: options.quiet ? 'pipe' : 'inherit'
  });
  if (built.status !== 0) {
    const detail = built.stderr || built.stdout || '';
    throw new Error(`[ensure-dist-fresh] build に失敗しました (exit=${built.status ?? 'null'})${detail ? `\n${detail}` : ''}`);
  }

  const post = spawnSync(process.execPath, [freshScript], {
    cwd: root,
    encoding: 'utf8',
    env,
    stdio: options.quiet ? 'pipe' : 'inherit'
  });
  if (post.status !== 0) {
    const detail = post.stderr || post.stdout || '';
    throw new Error(`[ensure-dist-fresh] build 後の dist 鮮度検証に失敗しました (exit=${post.status ?? 'null'})${detail ? `\n${detail}` : ''}`);
  }

  return { rebuilt: true };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    ensureDistFresh({ force: process.argv.includes('--force') });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
