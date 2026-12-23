import { describe, expect, it } from 'vitest';
import { releaseRemovalNotes } from './release-removal-notes.mjs';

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
