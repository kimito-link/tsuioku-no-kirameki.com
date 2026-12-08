/**
 * 札の正解照合(tests/e2e/pop-lane-pulse-truth.spec.js)が本当に退化を止めるかを、わざと壊して確かめる。
 *
 * 札の部品を1か所ずつ壊してビルドし、e2e を走らせる。全部で赤になり、しかも赤の文が壊した部品(正本)を
 * 名指ししていれば合格。1つでも緑のまま、または別の部品を名指ししたら失敗(試験が穴あき・名指しがずれている)。
 * 壊し方の元の文が見つからないときも失敗にする(部品が書き換わったのに壊し方が古いまま、を放っておかない)。
 *
 *   npm run check:lane-pulse-mutants            (Linux は xvfb-run -a を前に付ける)
 *   npm run check:lane-pulse-mutants -- heat-off (1つだけ)
 */
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = 'tests/e2e/pop-lane-pulse-truth.spec.js';

/** name: 壊し方 / file: 壊す部品 / from→to: 置き換え / blame: 赤の文に出るべき正本 */
export const MUTANTS = [
  {
    name: 'no-window',
    why: '直近60秒の窓を無視する(全員に札)',
    file: 'src/lib/laneHeatTracker.js',
    from: '    if (!recent) continue;',
    to: '    if (false) continue;',
    blame: 'src/lib/laneHeatTracker.js'
  },
  {
    name: 'captured-at-only',
    why: 'vpos を見ず受け取った時刻で数える(過去ログの読み足しで全員に札)',
    file: 'src/lib/laneHeatTracker.js',
    from: '    const recent = v > -Infinity ? v * 10 >= vposFromMs',
    to: '    const recent = false ? v * 10 >= vposFromMs',
    blame: 'src/lib/laneHeatTracker.js'
  },
  {
    name: 'heat-off',
    why: '誰にも札を付けない(札を全部消して緑、の抜け道)',
    file: 'src/lib/laneHeatTracker.js',
    from: '    if (!recent) continue;',
    to: '    continue;',
    blame: 'src/lib/laneHeatTracker.js'
  },
  {
    name: 'hot-stuck',
    why: '赤枠を外さない(60秒たっても枠が残る)',
    file: 'src/extension/story/renderStoryUserLaneDom.js',
    from: "  if (tileEl.classList.contains('is-hot') !== hot) tileEl.classList.toggle('is-hot', hot);",
    to: "  if (hot) tileEl.classList.add('is-hot');",
    blame: 'src/extension/story/renderStoryUserLaneDom.js'
  },
  {
    name: 'hot-frame-css-gone',
    why: '赤枠の CSS が外れる(class は付くが枠が描かれない)',
    file: 'extension/popup.html',
    from: '      .nl-story-userlane-cell.is-hot {\n        box-shadow:',
    to: '      .nl-story-userlane-cell.is-hot-gone {\n        box-shadow:',
    blame: 'src/extension/story/renderStoryUserLaneDom.js'
  },
  {
    name: 'mirror-drops-pulse',
    why: '会場への鏡が札を運ばない(POP だけ札・会場は無し)',
    file: 'src/lib/laneMirror.js',
    from: '  if (pulse) cellOut.pulse = pulse;',
    to: '  if (false) cellOut.pulse = pulse;',
    blame: 'src/lib/laneMirror.js'
  }
];

function run(cmd, args) {
  return spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, E2E_NO_WEBSERVER: '1' }, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' });
}

function build() {
  const r = run('npm', ['run', 'build']);
  if (r.status !== 0) throw new Error(`build failed\n${r.stdout}\n${r.stderr}`);
}

function main() {
  const only = process.argv.slice(2);
  const list = only.length ? MUTANTS.filter((m) => only.includes(m.name)) : MUTANTS;
  const results = [];
  for (const m of list) {
    const file = path.join(ROOT, m.file);
    const orig = readFileSync(file, 'utf8');
    const hits = orig.split(m.from).length - 1;
    if (hits !== 1) {
      results.push({ ...m, ok: false, got: `壊し方の元の文が ${hits} か所(1か所のはず)。部品が書き換わったら MUTANTS を直す` });
      continue;
    }
    try {
      writeFileSync(file, orig.replace(m.from, m.to));
      build();
      const t0 = Date.now();
      const r = run('npx', ['playwright', 'test', SPEC, '-g', '直近60秒', '--reporter=line', '--trace', 'off']);
      const out = `${r.stdout}\n${r.stderr}`;
      const sec = Math.round((Date.now() - t0) / 1000);
      const line = (out.match(/原因の正本:[^\n]*/) || [''])[0].slice(0, 200);
      if (r.status === 0) results.push({ ...m, ok: false, got: `緑のまま(${sec}秒)。この壊れ方を試験が見逃す` });
      else if (!line.includes(m.blame)) results.push({ ...m, ok: false, got: `赤だが名指しが違う: ${line || '(原因の正本の行が無い)'}` });
      else results.push({ ...m, ok: true, got: `赤(${sec}秒)・${line}` });
    } finally {
      writeFileSync(file, orig);
    }
  }
  build();

  const rows = results.map((r) => `| ${r.ok ? '○' : '×'} | ${r.name} | ${r.why} | ${r.got.replace(/\|/g, '/')} |`);
  const table = ['| 結果 | 壊し方 | 何を壊したか | 試験の反応 |', '|---|---|---|---|', ...rows].join('\n');
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## 札の試験をわざと壊して確かめる\n\n${table}\n`);
  const bad = results.filter((r) => !r.ok).length;
  if (bad) {
    console.error(`${bad} 件の壊し方で、札の試験が赤にならないか名指しがずれた`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
