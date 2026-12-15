/**
 * scanSourceFs — ソースを走査する見張りテスト用の「途中で消えたファイルは飛ばす」読み取り。
 *
 * ★なぜ要るか
 *   vitest は複数のテストファイルを並行で走らせる。走査中に別のテストや外の道具が
 *   一時ファイルを置いて消すと、readdirSync の一覧には出たのに readFileSync すると ENOENT、
 *   という競合で見張りテストが時々落ちる(2026-12: broadcastIdGateGuard.test.js が
 *   check-layer.test.js の毒ファイルとぶつかった)。毒ファイルは os.tmpdir() へ移したが、
 *   見張り側も「消えたものは走査対象ではない」と扱って二重に守る。
 *
 * ★ENOENT だけを飛ばす。権限エラーなど他の失敗はそのまま投げる(見落としを作らない)。
 *
 * @module scanSourceFs
 */
import { readFileSync, readdirSync } from 'node:fs';

/**
 * @param {unknown} e
 * @returns {boolean}
 */
function isVanished(e) {
  return !!e && typeof e === 'object' && /** @type {{ code?: unknown }} */ (e).code === 'ENOENT';
}

/**
 * ファイルを utf8 で読む。走査の途中で消えていたら null。
 * @param {string} file
 * @returns {string | null}
 */
export function readSourceIfPresent(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (e) {
    if (isVanished(e)) return null;
    throw e;
  }
}

/**
 * ディレクトリの中身(Dirent)を返す。走査の途中で消えていたら空配列。
 * @param {string} dir
 * @returns {import('node:fs').Dirent[]}
 */
export function readDirEntriesIfPresent(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    if (isVanished(e)) return [];
    throw e;
  }
}
