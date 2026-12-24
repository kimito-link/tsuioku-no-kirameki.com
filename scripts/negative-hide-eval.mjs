/**
 * negative-hide-eval.mjs — 「ネガティブなコメントも表示する」を外したときの外れやすさを、実際の配信の文で測る(PC の中だけ・出力は数字だけ)。
 *   node scripts/negative-hide-eval.mjs <labels.jsonl> <texts.jsonl>
 * labels.jsonl = PC の中のモデルが付けた印({ text, label })、texts.jsonl = その文が何回出たか({ text, seen })。
 */
import { readFileSync } from 'node:fs';
import { applyStoredMoodPrefs, KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from '../src/lib/moodPrefs.js';
import { isNegativeHidden } from '../src/lib/negativeVisibility.js';

const read = (path) => readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
const [labelsPath, textsPath] = process.argv.slice(2);
const seen = new Map(read(textsPath).map((r) => [r.text, r.seen || 1]));
const labeled = read(labelsPath).filter((r) => ['positive', 'negative', 'neutral'].includes(r.label));

for (const light of [true, false]) {
  applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: false, [KEY_MOOD_LIGHT_NEGATIVE]: light });
  console.log(light ? '軽い辛口も数える(ふだんの設定)' : '強い言葉だけ');
  for (const label of ['positive', 'neutral', 'negative']) {
    const rows = labeled.filter((r) => r.label === label);
    const hidden = rows.filter((r) => isNegativeHidden(r.text));
    const times = (list) => list.reduce((n, r) => n + (seen.get(r.text) || 1), 0);
    const pct = (a, b) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
    console.log(`  ${label}: 出さない文 ${hidden.length}/${rows.length} (${pct(hidden.length, rows.length)})・出た回数で ${pct(times(hidden), times(rows))}`);
  }
}
