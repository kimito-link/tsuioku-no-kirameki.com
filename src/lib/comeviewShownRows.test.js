// コメビュが記録を途中までしか読めなかったときの決まり(lib/comeviewCanonicalRead.js)。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keepsShownOnPartialRead, shownRowsOfCurrentLive } from './comeviewCanonicalRead.js';

const src = readFileSync(new URL('../extension/comeview-entry.js', import.meta.url), 'utf8');

describe('途中までしか読めなかったとき、件数と一覧を少ない方へ戻さない', () => {
  const p = (shown, shownComplete, readRows, total) => keepsShownOnPartialRead({ shown, shownComplete, readRows, total });
  it('一部だけ描けているとき、今回の方が少なければ残す', () => {
    expect(p(300, false, 40, 60)).toBe(true);
  });
  it('今回の方が多いか同じなら描き直す', () => {
    expect(p(300, false, 500, 520)).toBe(false);
    expect(p(300, false, 300, 300)).toBe(false);
  });
  it('全部を描けたあとと、1行も読めなかったときは残す', () => {
    expect(p(300, true, 500, 520)).toBe(true);
    expect(p(300, false, 0, 400)).toBe(true);
  });
  it('まだ何も出していなければ、読めた分を出す', () => {
    expect(p(0, false, 0, 5)).toBe(false);
  });
  it('コメビュは、直近の行を合わせたあとの件数で決める', () => {
    const merge = src.indexOf('canonicalTotal += comments.length - readRows;');
    const keep = src.indexOf('if (!canonicalReadDone && keepsShownOnPartialRead(');
    expect(merge).toBeGreaterThan(-1);
    expect(keep).toBeGreaterThan(merge);
  });
});

describe('人の発言を読んでいるあいだに配信が替わったとき', () => {
  it('次の配信の行を混ぜず、替わる前に見えていた行を返す', () => {
    let live = 'lv1';
    let rows = ['lv1 の行'];
    const shown = shownRowsOfCurrentLive(() => live, () => rows);
    live = 'lv2';
    rows = ['lv2 の行'];
    expect(shown()).toEqual(['lv1 の行']);
  });
  it('同じ配信のままなら、待っているあいだに増えた行も返す', () => {
    let rows = ['a'];
    const shown = shownRowsOfCurrentLive(() => 'lv1', () => rows);
    rows = ['a', 'b'];
    expect(shown()).toEqual(['a', 'b']);
  });
  it('コメビュは、読み始める前に行を控える', () => {
    const hold = src.indexOf('const shownRows = shownRowsOfCurrentLive(');
    const read = src.indexOf('() => readCanonicalComments(_liveId),');
    expect(hold).toBeGreaterThan(-1);
    expect(read).toBeGreaterThan(hold);
    expect(src).toContain('combineCanonicalComeviewRows(rawRows, shownRows())');
  });
});
