import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 順位カード(.nl-top-support-rank・公式応援ランキング/ギフト貢献度/2つめの欄)の CSS は3つの画面に同じものを持つ。
 *   extension/popup.html(ニコ生の横の欄)・extension/yt-sidepanel.html(他サービスの横の欄)・app/live-view.html(WEB/スマホ版)。
 *
 * 2026-12-05: 「人数が少ないとカードが横に伸びる」直し(0.1.2125)は popup と yt-sidepanel にだけ入り、
 *   live-view(手で写したコピー)に入っていなかった。片方だけ直ったまま気づけない、を試験で止める。
 *   ★値ではなく「規則(セレクタ)の集合」を比べる。どれかに足したら全部に足す。
 */
const FILES = ['extension/popup.html', 'extension/yt-sidepanel.html', 'app/live-view.html'];

/** @param {string} file */
function rankSelectors(file) {
  const html = readFileSync(join(process.cwd(), file), 'utf8');
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  /** @type {Set<string>} */
  const out = new Set();
  for (const m of css.matchAll(/([^{}]+)\{/g)) {
    const sel = m[1].replace(/\s+/g, ' ').trim();
    if (sel.includes('nl-top-support-rank')) out.add(sel);
  }
  return out;
}

describe('順位カードの CSS が3画面でそろっている', () => {
  const sets = Object.fromEntries(FILES.map((f) => [f, rankSelectors(f)]));

  it('抽出が空振りしない', () => {
    for (const f of FILES) expect(sets[f].size, f).toBeGreaterThan(20);
  });

  it('人数が少ないとき(1〜4人)カードが横に伸びない規則が全部にある', () => {
    for (const f of FILES) {
      for (const n of [1, 2, 3, 4]) {
        const want = `.nl-top-support-rank--below-cards .nl-top-support-rank__list:has(> .nl-top-support-rank__line:nth-child(${n}):last-child)`;
        expect(sets[f].has(want), `${f} に ${n} 人の規則が無い`).toBe(true);
      }
    }
  });

  it('規則の集合が popup と同じ(どれかだけ足した・消したを名指しする)', () => {
    const base = sets['extension/popup.html'];
    for (const f of FILES.slice(1)) {
      const missing = [...base].filter((s) => !sets[f].has(s));
      const extra = [...sets[f]].filter((s) => !base.has(s));
      expect({ file: f, missing, extra }).toEqual({ file: f, missing: [], extra: [] });
    }
  });
});
