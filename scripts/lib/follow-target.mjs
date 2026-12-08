/** follow-target.mjs — 配布先がどの版を追うかの設定1か所。普段は master、戻すときだけ known-good/<版> に固定する。
 *  置き場は配布先の隣の <配布先>.follow.json(配布先フォルダは入れ替えで丸ごと差し替わるので中には置かない)。
 *  読むのは scripts/update-ext.mjs、書くのは scripts/follow-target.mjs だけ。 */
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const PIN = /^known-good\/(\d+(?:\.\d+){1,3})$/;
/** 戻せる一番古い版。保存の形(IndexedDB の版・下の一覧)を上げたら、その版をここに書く。
 *  古いコードは新しい形の記録を開けないので、それより前へは固定させない。'' = 下限なし。 */
export const REVERT_FLOOR = '';
/** 保存の形の版。follow-target.test.js が実コードと突き合わせる(片方だけ変えると赤)。 */
export const STORAGE_SCHEMA = {
  'src/lib/commentDb.js': 1,
  'src/lib/broadcastSessionSummaryDb.js': 1,
  'src/lib/customSoundStore.js': 1,
  'src/lib/thumbDb.js': 1,
  'src/lib/youtube/ytSplitPersistStore.js': 1,
};
const older = (a, b) => a.split('.').map(Number).reduce((d, n, i) => d || n - (Number(b.split('.')[i]) || 0), 0) < 0;
export const followFile = (destination) => `${resolve(destination)}.follow.json`;

/** 固定先の書き方を確かめ、版を取り出す。known-good のタグ以外には固定できない。 */
export function pinVersion(ref, floor = REVERT_FLOOR) {
  const m = PIN.exec(String(ref || ''));
  if (!m) throw new Error(`固定できるのは known-good/<版> のタグだけです: ${ref}`);
  if (floor && older(m[1], floor)) throw new Error(`${floor} より前へは戻せません(保存の形が変わったため、古い版は今の記録を開けません)。`);
  return m[1];
}

/** 今の追従先。設定が無ければ master。壊れた設定は master 扱いにせず止める(気づかず最新へ進めない)。 */
export function readFollowTarget(destination) {
  const file = followFile(destination);
  if (!existsSync(file)) return { ref: 'master' };
  let saved;
  try { saved = JSON.parse(readFileSync(file, 'utf8')); }
  catch { throw new Error(`追従先の設定が読めません: ${file}`); }
  return { ref: saved.ref, version: pinVersion(saved.ref), reason: String(saved.reason || ''), at: String(saved.at || '') };
}

export function pinFollowTarget(destination, ref, reason, now = new Date()) {
  const version = pinVersion(ref);
  if (!String(reason || '').trim()) throw new Error('固定する理由を --reason で書いてください。');
  const target = { ref, version, reason: String(reason).trim(), at: now.toISOString() };
  writeFileSync(followFile(destination), `${JSON.stringify(target, null, 2)}\n`);
  return target;
}

export function resumeFollowTarget(destination) {
  rmSync(followFile(destination), { force: true });
  return { ref: 'master' };
}
