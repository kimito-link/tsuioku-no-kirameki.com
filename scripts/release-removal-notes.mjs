/**
 * 版上げのコミットに付ける「消してよい:」の行を作る。
 *
 * LP の「この版で変わったこと」は版ごとに総入れ替えになる。前の版の一言に機能台帳(features.json)の目印と
 * 同じ言葉が入っていると、入れ替えただけで no-regression が「機能が消えた」と赤にし、版が出なくなる
 * (2026-12-23 0.1.2564。前の版の一言に「プライバシーポリシー」が入っていた)。
 * 宣言するのは、入れ替わる欄から消えた言葉のうち、欄の外と目印のファイルには残っているものだけ。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LP = 'tsuioku-no-kirameki/index.html';
const SECTION_RE = /<section[^>]*id="lp-whats-new"[\s\S]*?<\/section>/;

/**
 * @param {{ features: { name: string, anchors?: { file: string, contains: string }[] }[], before: string, after: string, readFile: (path: string) => string }} input
 * @returns {string[]}
 */
export function releaseRemovalNotes({ features, before, after, readFile }) {
  const oldBox = before.match(SECTION_RE)?.[0] ?? '';
  const newBox = after.match(SECTION_RE)?.[0] ?? '';
  const count = (/** @type {string} */ text, /** @type {string} */ word) => text.split(word).length - 1;
  const outsideKept = (/** @type {string} */ word) =>
    count(after.replace(SECTION_RE, ''), word) >= count(before.replace(SECTION_RE, ''), word);
  return features.flatMap(({ name, anchors = [] }) =>
    anchors
      .filter(({ file, contains }) =>
        count(oldBox, contains) > count(newBox, contains) && outsideKept(contains) && readFile(file).includes(contains))
      .map(({ contains }) => `消してよい: ${name}: ${contains}（理由: LP の「この版で変わったこと」は版ごとに入れ替わる。目印のファイルには残っている）`));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const notes = releaseRemovalNotes({
    features: JSON.parse(readFileSync('features.json', 'utf8')).features,
    before: execFileSync('git', ['show', `HEAD:${LP}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }),
    after: readFileSync(LP, 'utf8'),
    readFile: (path) => readFileSync(path, 'utf8')
  });
  console.log(notes.join('\n'));
}
