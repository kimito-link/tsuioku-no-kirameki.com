/** follow-target.mjs — 配布先の追従先を見る・固定する・master に戻す(正本は scripts/lib/follow-target.mjs)。
 *  見る:   node scripts/follow-target.mjs --dest <配布先>
 *  固定:   node scripts/follow-target.mjs --dest <配布先> --pin known-good/<版> --reason "<なぜ戻すか>"
 *  再開:   node scripts/follow-target.mjs --dest <配布先> --resume
 *  設定を変えたあと npm run update:ext -- --dest <配布先> が、その版へ入れ替える(見張りが動いていれば次の見回りで)。 */
import { readFollowTarget, pinFollowTarget, resumeFollowTarget } from './lib/follow-target.mjs';

const args = process.argv.slice(2);
const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
try {
  const destination = value('--dest') || process.env.NL_EXT_DEST;
  if (!destination) throw new Error('配布先を --dest で明示してください。');
  const pin = value('--pin');
  const target = args.includes('--resume') ? resumeFollowTarget(destination)
    : pin ? pinFollowTarget(destination, pin, value('--reason'))
      : readFollowTarget(destination);
  console.log(JSON.stringify(target));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
