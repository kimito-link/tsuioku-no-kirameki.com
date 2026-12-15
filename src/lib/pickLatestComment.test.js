import { describe, expect, it } from 'vitest';
import { pickLatestCommentEntry } from './pickLatestComment.js';

describe('pickLatestCommentEntry', () => {
  it('prefers higher commentNo when both numeric', () => {
    const list = [
      { commentNo: '10', capturedAt: 300, text: 'old' },
      { commentNo: '2055', capturedAt: 100, text: 'new' }
    ];
    expect(pickLatestCommentEntry(list)?.text).toBe('new');
  });

  it('uses capturedAt when commentNo ties or missing', () => {
    const list = [
      { commentNo: '5', capturedAt: 1000, text: 'a' },
      { commentNo: '5', capturedAt: 2000, text: 'b' }
    ];
    expect(pickLatestCommentEntry(list)?.text).toBe('b');
  });

  it('treats non-numeric commentNo as missing for ordering', () => {
    const list = [
      { commentNo: 'INFO', capturedAt: 5000, text: 'info' },
      { capturedAt: 1000, text: 'plain' }
    ];
    expect(pickLatestCommentEntry(list)?.text).toBe('info');
  });
});

describe('pickLatestCommentEntry(0.1.2128 の書き直しで選ぶ1件が変わらない)', () => {
  /** 書き直す前の選び方(比べるたびに番号と時刻を読み直す形)。答え合わせ用にそのまま写した。 */
  function oldPick(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const rank = (e) => {
      const noStr = String(e?.commentNo ?? '').trim();
      const noNum = /^\d+$/.test(noStr) ? Number(noStr) : NaN;
      return { noNum, at: Number(e?.capturedAt || 0) };
    };
    const pickNewer = (a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      const aHas = Number.isFinite(ra.noNum);
      const bHas = Number.isFinite(rb.noNum);
      if (aHas && bHas && ra.noNum !== rb.noNum) return ra.noNum > rb.noNum ? a : b;
      if (aHas && !bHas) return a;
      if (!aHas && bHas) return b;
      return ra.at >= rb.at ? a : b;
    };
    let best = list[0];
    for (let i = 1; i < list.length; i += 1) best = pickNewer(list[i], best);
    return best;
  }
  it('ばらばらな記録2,000通りで書き直す前と同じ1件を選ぶ', () => {
    let seed = 12345;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const noPool = ['', ' ', 'abc', '0', '1', '2', '10', ' 7 ', '007', '3.5', null, undefined];
    for (let t = 0; t < 2000; t += 1) {
      const len = 1 + rnd(12);
      const list = [];
      for (let i = 0; i < len; i += 1) {
        const r = rnd(3);
        list.push({
          id: i,
          commentNo: r === 0 ? noPool[rnd(noPool.length)] : r === 1 ? String(rnd(6)) : undefined,
          capturedAt: rnd(4) === 0 ? undefined : rnd(5)
        });
      }
      expect(pickLatestCommentEntry(list)).toBe(oldPick(list));
    }
  });
});

describe('pickLatestCommentEntry: 前に見た配列の続きから見る(2026-12-11)', () => {
  /** 書き直す前と同じ、先頭から1件ずつ比べる形(控えを使わない) */
  function refPick(list) {
    const noOf = (e) => {
      const raw = e?.commentNo;
      if (raw === undefined || raw === null || raw === '') return NaN;
      const s2 = String(raw).trim();
      return /^\d+$/.test(s2) ? Number(s2) : NaN;
    };
    let best = list[0];
    for (let i = 1; i < list.length; i += 1) {
      const e = list[i];
      const a = noOf(e);
      const b = noOf(best);
      if (Number.isFinite(a) && Number.isFinite(b) && a !== b) { if (a > b) best = e; continue; }
      if (Number.isFinite(a) && !Number.isFinite(b)) { best = e; continue; }
      if (!Number.isFinite(a) && Number.isFinite(b)) continue;
      if (Number(e?.capturedAt || 0) >= Number(best?.capturedAt || 0)) best = e;
    }
    return best;
  }

  it('後ろに行が増えた配列・中身が同じ別の配列でも、全部見直したのと同じ1件', () => {
    let seed = 777;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const row = () => ({ commentNo: rnd(4) === 0 ? undefined : String(rnd(50)), capturedAt: rnd(5) === 0 ? undefined : rnd(20) });
    for (let t = 0; t < 300; t += 1) {
      let list = Array.from({ length: 1 + rnd(20) }, row);
      expect(pickLatestCommentEntry(list)).toBe(refPick(list));
      for (let step = 0; step < 4; step += 1) {
        list = rnd(3) === 0 ? [...list] : list.concat(Array.from({ length: 1 + rnd(5) }, row));
        expect(pickLatestCommentEntry(list)).toBe(refPick(list));
      }
    }
  });

  it('前に見た配列と先頭の行が違えば、全部見直す', () => {
    const a = [{ commentNo: '5' }, { commentNo: '9' }];
    expect(pickLatestCommentEntry(a)).toBe(a[1]);
    const b = [{ commentNo: '20' }, a[1], { commentNo: '3' }];
    expect(pickLatestCommentEntry(b)).toBe(b[0]);
  });
});
