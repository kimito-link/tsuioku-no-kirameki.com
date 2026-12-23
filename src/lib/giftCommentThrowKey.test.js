import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { claimGiftCommentThrowKey, claimGiftCommentThrowKeys, countGiftNoticeRowsTogether } from './giftCommentThrowKey.js';

const T = 'シンラツさんがギフト「応援メガホン 黄（10pt）」を贈りました';

describe('claimGiftCommentThrowKey', () => {
  it('同じ本文でもコメント番号が違えば別の投げとして数える', () => {
    const seen = new Map();
    expect(claimGiftCommentThrowKey(seen, T, '100')).toBe(T);
    expect(claimGiftCommentThrowKey(seen, T, '105')).toBe(`${T}#2`);
  });

  it('同じ番号のコメントをもう一度見ても数えない(再接続・再描画)', () => {
    const seen = new Map();
    expect(claimGiftCommentThrowKey(seen, T, '100')).toBe(T);
    expect(claimGiftCommentThrowKey(seen, T, '100')).toBe('');
  });

  it('番号の無い見え方は、同じコメントの番号付きの見え方と合わせて1回', () => {
    const seen = new Map();
    expect(claimGiftCommentThrowKey(seen, T, '')).toBe(T);
    expect(claimGiftCommentThrowKey(seen, T, '100')).toBe('');
    expect(claimGiftCommentThrowKey(seen, T)).toBe('');
    expect(claimGiftCommentThrowKey(seen, T, '105')).toBe(`${T}#2`);
  });

  it('番号付きで2回数えた後に番号無しで見ても増えない', () => {
    const seen = new Map();
    claimGiftCommentThrowKey(seen, T, '100');
    claimGiftCommentThrowKey(seen, T, '105');
    expect(claimGiftCommentThrowKey(seen, T, null)).toBe('');
    expect(claimGiftCommentThrowKey(seen, `  ${T} `, 'abc')).toBe('');
  });

  it('空の本文は数えない', () => {
    expect(claimGiftCommentThrowKey(new Map(), '  ', '1')).toBe('');
  });

  it('覚える本文は 500 件まで', () => {
    const seen = new Map();
    for (let i = 0; i < 501; i++) claimGiftCommentThrowKey(seen, `${i}さんがギフト「a（1pt）」を贈りました`, String(i));
    expect(seen.size).toBe(500);
  });
});

describe('claimGiftCommentThrowKey(覚え場所が無いとき)', () => {
  it('本文をそのまま返す(以前と同じ動き)', () => {
    expect(claimGiftCommentThrowKey(undefined, ` ${T} `, '100')).toBe(T);
  });
});

describe('content-entry のギフトコメント記録がコメント番号を使う', () => {
  const src = readFileSync(new URL('../extension/content-entry.js', import.meta.url), 'utf8');
  it('本文だけを鍵にしない(2回投げの2回目を捨てない)', () => {
    expect(src).toContain('claimGiftCommentThrowKeys(_d.giftCommentThrowSeen, rawText, commentNo, seenTogether)');
    expect(src).not.toMatch(/const key = String\(rawText \|\| ''\)\.trim\(\);/);
  });
  it('NDGR のコメントとコメント欄の行から番号を渡す', () => {
    expect(src).toContain('recordGiftCommentObservation(p, text, /** @type {any} */ (x).commentNo');
    expect(src).toContain('const facts = giftNoticeRowFacts(row);');
  });
});

/**
 * #1341: 実配信(v0.1.2467)のギフト通知のコメント行は、番号セル(.comment-number)が全部空だった。
 *   lv352013908: 「【ギフト貢献1位】名無しさん…お祭り団扇ガチャ子（20pt）」の行が2つあるのに保存は1件。
 *   同じ放送の「お祭り提灯ガチャ子（10pt）」: 貢献2位×2・貢献3位×2 の4行で保存は2件。
 */
describe('番号の無いギフト通知の行(#1341)', () => {
  const U = '【ギフト貢献1位】名無しさんがギフト「お祭り団扇ガチャ子（20pt）」を贈りました';
  const C2 = '【ギフト貢献2位】名無しさんがギフト「お祭り提灯ガチャ子（10pt）」を贈りました';
  const C3 = '【ギフト貢献3位】名無しさんがギフト「お祭り提灯ガチャ子（10pt）」を贈りました';
  const grid = { name: 'comment-grid' };

  /** コメント欄の DOM と同じ形(番号セルは空)の行を走査して数える。 @param {Map<any, any>} seen @param {{ text: string, commentNo?: unknown, group?: unknown }[]} rows */
  const scan = (seen, rows) => {
    const together = countGiftNoticeRowsTogether(rows);
    return rows.flatMap((r) => claimGiftCommentThrowKeys(seen, r.text, r.commentNo, together.get(r.text) || 1));
  };

  it('★番号が空の同じ本文の行が2つ並んでいたら2回と数える', () => {
    const seen = new Map();
    expect(scan(seen, [{ text: U, commentNo: '', group: grid }, { text: U, commentNo: '', group: grid }])).toEqual([U, `${U}#2`]);
  });

  it('★貢献2位×2・貢献3位×2 の4行は4回', () => {
    const seen = new Map();
    const rows = [C2, C2, C3, C3].map((text) => ({ text, commentNo: '', group: grid }));
    expect(scan(seen, rows)).toHaveLength(4);
  });

  it('★同じ行をもう一度走査しても増えない(何度でも)', () => {
    const seen = new Map();
    const rows = [{ text: U, commentNo: '', group: grid }, { text: U, commentNo: '', group: grid }];
    expect(scan(seen, rows)).toHaveLength(2);
    for (let i = 0; i < 5; i++) expect(scan(seen, rows)).toEqual([]);
  });

  it('★仮想スクロールで行が作り直されても・1行だけ見えていても増えない', () => {
    const seen = new Map();
    scan(seen, [{ text: U, commentNo: '', group: grid }, { text: U, commentNo: '', group: grid }]);
    // 作り直し=別の要素・別の欄オブジェクトでも、並んでいる数が同じなら増えない
    expect(scan(seen, [{ text: U, commentNo: '', group: { name: 'remounted' } }, { text: U, commentNo: '', group: { name: 'remounted' } }])).toEqual([]);
    expect(scan(seen, [{ text: U, commentNo: '', group: grid }])).toEqual([]);
    expect(scan(seen, [])).toEqual([]);
  });

  it('あとから同じ本文の3行目が並んだら、そのときに3回目を数える', () => {
    const seen = new Map();
    scan(seen, [{ text: U, group: grid }, { text: U, group: grid }]);
    expect(scan(seen, [{ text: U, group: grid }, { text: U, group: grid }, { text: U, group: grid }])).toEqual([`${U}#3`]);
  });

  it('同じ通知が別の欄にも出ている見え方は足さない(欄ごとの多い方)', () => {
    const together = countGiftNoticeRowsTogether([
      { text: U, commentNo: '', group: grid },
      { text: U, commentNo: '', group: { name: 'overlay' } }
    ]);
    expect(together.get(U)).toBe(1);
  });

  it('番号のある行は番号で数える(並びの数には入れない)', () => {
    const together = countGiftNoticeRowsTogether([
      { text: U, commentNo: '120', group: grid },
      { text: U, commentNo: '121', group: grid },
      { text: U, commentNo: '', group: grid }
    ]);
    expect(together.get(U)).toBe(1);
  });

  it('番号無しの見え方(画面上の演出)が先でも、あとで並んだ2行で2回になる', () => {
    const seen = new Map();
    expect(claimGiftCommentThrowKey(seen, U)).toBe(U);
    expect(scan(seen, [{ text: U, group: grid }, { text: U, group: grid }])).toEqual([`${U}#2`]);
    expect(claimGiftCommentThrowKey(seen, U)).toBe('');
  });

  it('並びの数が壊れた値でも1回として扱い、多すぎる数は 50 で止める', () => {
    expect(claimGiftCommentThrowKeys(new Map(), U, '', Number.NaN)).toEqual([U]);
    expect(claimGiftCommentThrowKeys(new Map(), U, '', 0)).toEqual([U]);
    expect(claimGiftCommentThrowKeys(new Map(), U, '', 1000)).toHaveLength(50);
  });
});

describe('content-entry: コメント欄の走査でギフト通知の行を並びの数で数える(#1341)', () => {
  const src = readFileSync(new URL('../extension/content-entry.js', import.meta.url), 'utf8').split('\r\n').join('\n');
  it('★走査ではまず全部の行を集め、同じ欄に並ぶ数を数えてから記録する', () => {
    const at = src.indexOf('function harvestGiftCommentsFromCommentTableDom()');
    const body = src.slice(at, src.indexOf('__nls_gift_comment_scan_probe__', at));
    expect(body).toContain('const facts = giftNoticeRowFacts(row);');
    expect(body).toContain('found.push({ p, ...facts });');
    expect(body).toContain('const together = countGiftNoticeRowsTogether(found);');
    expect(body).toContain('for (const f of found) recordGiftCommentObservation(f.p, f.text, f.commentNo, together.get(f.text) || 1);');
  });
  it('★新しく数えた回数だけ、保存へ足す', () => {
    expect(src).toContain("const incoming = keys.map((noticeKey) => ({ userId: '', nickname: parsed.sender, itemName: parsed.item, point: parsed.point, noticeKey }));");
  });
});
