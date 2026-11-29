/** verify-deploy.mjs — 明示した配布先のファイルだけを照合する。実行中の版は断定しない。 */
import { resolve, join } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { snapshot, checkSourceFresh } from './copy-ext.mjs';

export function inspectDeployment(source, destination) {
  source = resolve(source);
  destination = resolve(destination);
  if (source === destination) throw new Error('コピー元自身との照合では配布を確認できません。実際の配布先を指定してください。');
  const version = JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8')).version;
  const diskVersion = JSON.parse(readFileSync(join(destination, 'manifest.json'), 'utf8')).version;
  if (!version || version !== diskVersion) throw new Error(`配布先の版が不一致: source=${version} disk=${diskVersion}`);
  const ignoreSounds = !existsSync(join(source, 'sound/custom'));
  if (snapshot(source, ignoreSounds) !== snapshot(destination, ignoreSounds)) throw new Error('配布先の内容が不一致です。ファイルの不足・旧ビルドを確認してください。');
  return { action: 'disk-matches', version, destination, runtime: '未確認。ファイルの一致だけを確認しました。' };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const destination = process.argv[2] || process.env.NL_EXT_DEST;
    if (!destination) throw new Error('実際の配布先を指定してください: npm run verify:deploy -- <配布先>');
    checkSourceFresh();
    console.log(JSON.stringify(inspectDeployment('extension', destination)));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
