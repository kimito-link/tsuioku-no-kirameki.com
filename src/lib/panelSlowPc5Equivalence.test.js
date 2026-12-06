import { describe, it, expect } from 'vitest';
import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';
import { extractCommentTopics } from './commentTopics.js';

// 2026-12-06 遅い PC(続き): 同じ配列をくり返し渡されたときに全行を比べ直さない・話題の鍵と名前集めを値で覚える。
describe('appendOnlyRowsFold: 同じ配列をもう一度', () => {
  it('同じ配列なら比べ直さずに控えを返し、足されたり別の配列なら今までどおり', () => {
    let compares = 0;
    const f = createAppendOnlyRowsFold({
      init: () => ({ n: 0 }),
      step: (st) => { st.n += 1; },
      sameRow: (a, b) => { compares += 1; return a.k === b.k; },
      minRows: 2
    });
    const rows = Array.from({ length: 1000 }, (_, i) => ({ k: i }));
    expect(f.fold(rows).n).toBe(1000);
    compares = 0;
    for (let i = 0; i < 5; i += 1) expect(f.fold(rows).n).toBe(1000);
    expect(compares).toBe(0);
    rows.push({ k: 1000 });
    expect(f.fold(rows).n).toBe(1001);
    const copies = rows.map((r) => ({ ...r }));
    expect(f.fold(copies).n).toBe(1001);
    expect(compares).toBeGreaterThan(0);
  });
});

describe('extractCommentTopics: 行を作り直しても答えは同じ', () => {
  it('同じ中身の行を毎回作り直して渡しても、最初と同じ話題', () => {
    const base = Array.from({ length: 300 }, (_, i) => ({
      userId: `u${i % 40}`,
      nickname: `なまえ${i % 40}`,
      text: ['きょうのライブたのしい', 'うたうまい', 'ライブさいこう', 'おつかれさま', 'なまえ3 さんありがとう'][i % 5] + (i % 7 === 0 ? ' www' : '')
    }));
    const first = extractCommentTopics({ rows: base.map((r) => ({ ...r })) });
    for (let k = 0; k < 3; k += 1) {
      const again = extractCommentTopics({ rows: base.map((r) => ({ ...r, text: `${r.text}` })) });
      expect(again.topics).toEqual(first.topics);
      expect(again.status).toBe(first.status);
    }
  });
});
