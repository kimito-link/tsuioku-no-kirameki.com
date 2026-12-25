// 版が「良い版」の条件を満たすかを決め、印(git タグ known-good/<版>)に添える文を作る(2026-12-07)。
//
// ■ 良い版の条件(全部そろったときだけ印を付ける)
//   ・版上げの検査(tests・lint・typecheck・build・改善台帳・版の照合)が通っている … 版上げの手順がここまで来た時点で通っている
//   ・体感の数が全部測れている(1つでも未測定なら付けない。記録・会場・スクロール・点滅・捨てた通信を含む)
//   ・正解と違う表示 0人、意味のない変化 0回
//   ・時間の2つ(新着が札に出るまで・押してから反応まで)が悪の線を超えていない
// 線の正本は scripts/measure-feel.mjs の FEEL_BUDGET。ここは線を持たない。
//
// ■ 印の使い方
//   戻す: git checkout known-good/<版>(版上げのコミットには dist も入っているので、そのまま読み込める)
//   原因を探す: 良い印と悪い版の間を git bisect で二分する
//   印は動かさない(同じ名前が既にあれば付け直さない)。印が無い版は「悪い版」ではなく「条件を確かめられなかった版」。
//
// 使い方: node scripts/known-good.mjs --feel .artifacts/feel.json --version 0.1.2402 --sha <コミット> [--body <出力先.md>]
// 終了コード: 0=良い版 / 1=条件を満たさない / 2=測れていない(結果のファイルが無い・未測定の数がある)
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FEEL_BUDGET, judge } from './measure-feel.mjs';

/**
 * @param {any} feel measure-feel.mjs が書いた JSON
 * @returns {{ ok: boolean, unmeasured: boolean, reasons: string[] }}
 */
export function knownGoodVerdict(feel) {
  if (!feel || typeof feel !== 'object' || !feel.summary) {
    return { ok: false, unmeasured: true, reasons: ['体感の数の結果が無い'] };
  }
  const reasons = [];
  let unmeasured = false;
  for (const [key, b] of Object.entries(FEEL_BUDGET)) {
    const value = feel.summary[key]?.value;
    const verdict = judge(key, value);
    if (verdict === 'na') { unmeasured = true; reasons.push(`${b.label}を測れていない`); }
    else if (verdict === 'bad') reasons.push(`${b.label}が ${value}${b.unit}(線は ${b.bad}${b.unit} まで)`);
  }
  return { ok: reasons.length === 0, unmeasured, reasons };
}

/** 印に添える文。数字と測った条件だけを書く(合否の言葉は足さない)。 */
export function knownGoodBody(feel, { version, sha }) {
  const lines = [
    `版 ${version}(${sha})で、版上げの検査が通り、体感の数${Object.keys(FEEL_BUDGET).length}項目が全部測れて、止める線を超えなかった。`,
    '',
    `測り方: ${feel.instrument || 'measure-feel'}・CPU ${feel.throttle}倍遅い条件・${feel.runs}回の中央値${feel.parallel ? '(同時)' : ''}`,
    '',
    '| 体感 | 中央値 | 各回 |',
    '|---|---|---|',
  ];
  for (const [key, b] of Object.entries(FEEL_BUDGET)) {
    const s = feel.summary[key];
    lines.push(`| ${b.label} | ${s.value}${b.unit} | ${s.runs.join(' / ')} |`);
  }
  lines.push('', `戻すとき: \`git checkout known-good/${version}\``);
  return lines.join('\n');
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const opt = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };
  let feel = null;
  try { feel = JSON.parse(readFileSync(opt('--feel') || '.artifacts/feel.json', 'utf8')); } catch { /* 無い=測れていない */ }
  const v = knownGoodVerdict(feel);
  if (!v.ok) {
    console.log(`[known-good] 印を付けない: ${v.reasons.join('・')}`);
    process.exit(v.unmeasured ? 2 : 1);
  }
  const body = knownGoodBody(feel, { version: opt('--version') || '', sha: opt('--sha') || '' });
  if (opt('--body')) writeFileSync(opt('--body'), `${body}\n`);
  console.log(`[known-good] 良い版の条件を満たした\n${body}`);
}
