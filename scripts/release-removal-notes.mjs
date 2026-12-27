/**
 * 版上げのコミットに付ける「消してよい:」の行を作る。
 *
 * LP の「この版で変わったこと」は版ごとに総入れ替えになる。前の版の一言に機能台帳(features.json)の目印と
 * 同じ言葉が入っていると、入れ替えただけで no-regression が「機能が消えた」と赤にし、版が出なくなる
 * (2026-12-23 0.1.2564。前の版の一言に「プライバシーポリシー」が入っていた)。
 * 宣言するのは、入れ替わる欄から消えた言葉のうち、欄の外と目印のファイルには残っているものだけ。
 *
 * もう1つは、版上げのときに作り直す YouTube 版の画面(extension/yt-*.html)。元の画面から消した部品は、消した PR で
 * 宣言して検査を通っているが、写しから消えるのは版上げの PR なので、宣言が無いと赤になって版が出なくなる
 * (2026-12-24 0.1.2603)。宣言するのは、元の画面からも同じものが消えているときだけ。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LP = 'tsuioku-no-kirameki/index.html';
const ARCHIVE = 'src/lib/changelog-archive.js';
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

/** 元の画面 → 版上げで作り直す写し(scripts/youtube-build.mjs の writeYtMergedHtml)。 */
const COPIED_PAGES = [
  ['extension/popup.html', 'extension/yt-sidepanel.html'],
  ['extension/marketing-export.html', 'extension/yt-marketing-export.html'],
  ['extension/comeview.html', 'extension/yt-comeview.html'],
  ['extension/venue.html', 'extension/yt-venue.html']
];

/** before にあって after に無い目印(部品の名前・リンク先・試験の目印)。 @param {string} before @param {string} after */
function removedMarks(before, after) {
  const marksOf = (/** @type {string} */ html) => new Set(html.match(/(?<=\s)(?:id|href|data-testid)="[^"]+"/g) ?? []);
  const kept = marksOf(after);
  return [...marksOf(before)].filter((mark) => !kept.has(mark));
}

/** before にあって after に無い行(同じ行が減った分も数える)。 @param {string} before @param {string} after */
function removedLines(before, after) {
  const left = new Map();
  for (const line of after.split('\n')) left.set(line, (left.get(line) ?? 0) + 1);
  return before.split('\n').filter((line) => {
    const n = left.get(line) ?? 0;
    left.set(line, n - 1);
    return n <= 0;
  });
}

/**
 * @param {{ copy: string, sourceBefore: string, sourceAfter: string, copyBefore: string, copyAfter: string }} input
 *   Before は写しを前に作り直した版上げの時点、After は今回の中身。
 * @returns {string[]}
 */
export function copiedPageRemovalNotes({ copy, sourceBefore, sourceAfter, copyBefore, copyAfter }) {
  // 検査は宣言の文のどこかにファイル名があると、そのファイルの削除を全部通す。理由にファイル名を書かない
  const reason = '（理由: 写しの画面なので、元の画面から消した分がそのまま写った。消した PR で宣言済み）';
  const lostInSource = new Set(removedMarks(sourceBefore, sourceAfter));
  const lostMarks = removedMarks(copyBefore, copyAfter);
  // 元の画面では消えていない目印が写しから消えていたら、作り直しの失敗。検査は名前の一部でも通すので、1つでもあれば何も宣言しない
  if (!lostMarks.every((mark) => lostInSource.has(mark))) return [];
  const notes = lostMarks
    .filter((mark) => mark.startsWith('id='))
    .map((mark) => `消してよい: ${mark.slice(4, -1)}${reason}`);
  const lost = removedLines(copyBefore, copyAfter);
  const lostOnlyInCopy = removedLines(lost.join('\n'), removedLines(sourceBefore, sourceAfter).join('\n'));
  if (lost.length && !lostOnlyInCopy.length) notes.push(`消してよい: ${copy}${reason}`);
  return notes;
}

/**
 * @param {string} before
 * @param {string} after
 * @returns {string[]}
 */
export function archiveBlankLineNotes(before, after) {
  const filled = (/** @type {string} */ text) => text.split('\n').filter((line) => line.trim()).join('\n');
  if (after.split('\n').length >= before.split('\n').length || removedLines(filled(before), filled(after)).length) return [];
  return [`消してよい: ${ARCHIVE}（理由: 溜まった空行だけを消した。中身のある行は1行も減っていない）`];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const git = (/** @type {string[]} */ ...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const now = (/** @type {string} */ path) => readFileSync(path, 'utf8');
  const notes = releaseRemovalNotes({
    features: JSON.parse(now('features.json')).features,
    before: git('show', `HEAD:${LP}`),
    after: now(LP),
    readFile: now
  });
  for (const [source, copy] of COPIED_PAGES) {
    const madeAt = git('log', '-1', '--format=%H', 'HEAD', '--', copy).trim();
    notes.push(...copiedPageRemovalNotes({
      copy,
      sourceBefore: git('show', `${madeAt}:${source}`),
      sourceAfter: now(source),
      copyBefore: git('show', `HEAD:${copy}`),
      copyAfter: now(copy)
    }));
  }
  notes.push(...archiveBlankLineNotes(git('show', `HEAD:${ARCHIVE}`), now(ARCHIVE)));
  console.log(notes.join('\n'));
}
