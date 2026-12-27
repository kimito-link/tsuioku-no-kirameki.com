import { describe, expect, it } from 'vitest';
import { archiveBlankLineNotes, copiedPageRemovalNotes, releaseRemovalNotes } from './release-removal-notes.mjs';

const features = [{ name: 'ポリシーと履歴', anchors: [{ file: 'privacy.html', contains: 'プライバシーポリシー' }] }];
const page = (/** @type {string} */ box, link = '<a>プライバシーポリシー</a>') =>
  `<main><section class="section" id="lp-whats-new"><ul>${box}</ul></section>${link}</main>`;
const notes = (/** @type {string} */ before, /** @type {string} */ after, policy = '<h1>プライバシーポリシー</h1>') =>
  releaseRemovalNotes({ features, before, after, readFile: () => policy });

describe('版上げで「この版で変わったこと」が入れ替わる分の宣言', () => {
  it('前の版の一言から目印の言葉が消えたら、宣言を1行付ける', () => {
    const got = notes(page('<li>プライバシーポリシーに書き足しました</li>'), page('<li>別の直し</li>'));
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(/^消してよい: ポリシーと履歴: プライバシーポリシー（理由: .+）$/);
  });

  it('消えていなければ何も付けない', () => {
    expect(notes(page('<li>直し</li>'), page('<li>別の直し</li>'))).toEqual([]);
  });

  it('欄の外のリンクや目印のファイルから消えた時は宣言しない(本当の消し忘れを通さない)', () => {
    const before = page('<li>プライバシーポリシーに書き足しました</li>');
    expect(notes(before, page('<li>別の直し</li>', ''))).toEqual([]);
    expect(notes(before, page('<li>別の直し</li>'), '')).toEqual([]);
  });
});

describe('版上げで作り直す写しの画面から消えた分の宣言', () => {
  const html = (/** @type {string[]} */ ...ids) => ids.map((id) => `<p id="${id}"></p>`).join('\n');
  const carry = (/** @type {string[][]} */ [sourceBefore, sourceAfter, copyBefore, copyAfter]) =>
    copiedPageRemovalNotes({
      copy: 'yt.html',
      sourceBefore: html(...sourceBefore),
      sourceAfter: html(...sourceAfter),
      copyBefore: html(...copyBefore),
      copyAfter: html(...copyAfter)
    }).map((line) => {
      const [, name, reason] = line.match(/^消してよい: (\S+?)（理由: (.+)）$/) ?? [];
      expect(reason).not.toMatch(/html/); // 理由にファイル名があると、検査がそのファイルの削除を全部通す
      return name;
    });

  it('元の画面から消した部品は、部品とファイルの宣言を付ける', () => {
    expect(carry([['a', 'b'], ['a'], ['a', 'b', 'yt'], ['a', 'yt']])).toEqual(['b', 'yt.html']);
  });

  it('消えていなければ何も付けない', () => {
    expect(carry([['a'], ['a', 'c'], ['a'], ['a', 'c']])).toEqual([]);
  });

  it('元の画面に残っている部品が写しからだけ消えたら宣言しない(作り直しの失敗を通さない)', () => {
    expect(carry([['a', 'b'], ['a'], ['a', 'b', 'yt'], ['yt']])).toEqual([]);
    expect(carry([['a'], ['a'], ['a', 'yt'], ['a']])).toEqual([]);
    // 同じ行を、元の画面より多く消したとき
    expect(carry([['a', 'a', 'b'], ['a'], ['a', 'a', 'b'], []])).toEqual([]);
    // 消した部品の名前が、残っている部品の名前を含むとき(検査は名前の一部でも通す)
    expect(carry([['edit', 'editLink'], ['edit'], ['edit', 'editLink'], []])).toEqual([]);
    // 元の画面では書き換えただけの部品が、写しから消えたとき
    const before = html('edit');
    expect(copiedPageRemovalNotes({
      copy: 'yt.html', sourceBefore: before, sourceAfter: '<p id="edit" class="n"></p>', copyBefore: before, copyAfter: ''
    })).toEqual([]);
  });
});

describe('更新履歴の書庫から空行だけが消えたときの宣言', () => {
  it('中身のある行が全部残っていれば宣言する', () => {
    expect(archiveBlankLineNotes('a\n\n\nb\n', 'new\na\nb\n')).toEqual([
      expect.stringMatching(/^消してよい: src\/lib\/changelog-archive\.js（理由: .+）$/)
    ]);
  });

  it('中身のある行が1行でも減ったら宣言しない', () => {
    expect(archiveBlankLineNotes('a\n\n\n\nb\n', 'a\n')).toEqual([]);
  });

  it('行が減っていなければ宣言しない', () => {
    expect(archiveBlankLineNotes('a\nb\n', 'new\na\nb\n')).toEqual([]);
  });
});
