// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCommentTopicLabeler, commentTopicTagHtml } from './commentTopicLabel.js';
import { videoCommentsDetailHtml } from './videoWatch/videoCommentDetail.js';
import { buildSupportTimelineBodyHtml, buildTimelineRowHtml } from './supportTimelineHtml.js';
import { speechFallbackListHtml } from './venueSpeechStats.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const TEXTS = [
  '今日のゲーム配信たのしい', 'ゲーム上手すぎる', 'このゲーム初めて見た', 'こんにちは', 'お疲れさまです', 'ラーメン食べたい', 'ラーメンの話してる',
];

describe('commentTopicLabel (0.1.2369)', () => {
  it('2件以上が使う語だけを話題にし、1回きりの本文には付けない', () => {
    const topicOf = buildCommentTopicLabeler(TEXTS);
    expect(topicOf('ゲーム上手すぎる')).toBe('ゲーム');
    expect(topicOf('ラーメン食べたい')).toBe('ラーメン');
    expect(topicOf('お疲れさまです')).toBe('');
    expect(topicOf('')).toBe('');
  });
  it('投稿者名は話題にしない', () => {
    const topicOf = buildCommentTopicLabeler(TEXTS, ['ゲーム']);
    expect(topicOf('ゲーム上手すぎる')).not.toBe('ゲーム');
  });
  it('印は HTML を逃がし、語が無ければ空', () => {
    expect(commentTopicTagHtml('')).toBe('');
    expect(commentTopicTagHtml('<b>')).toContain('&lt;b&gt;');
  });
  it('横の欄の「書いたこと」に話題の印が出て、topicOf が無ければ今まで通り', () => {
    const c = [{ id: 'a', text: 'ゲーム上手すぎる' }];
    const withTag = videoCommentsDetailHtml(c, { topicOf: () => 'ゲーム' });
    expect(withTag).toContain('data-topic-tag="1"');
    expect(videoCommentsDetailHtml(c)).not.toContain('nlsb-topic-tag');
    expect(videoCommentsDetailHtml(c, { topicOf: () => '' })).not.toContain('nlsb-topic-tag');
  });
  it('新しい通信・タイマー・Observer を使わず、会場の発言パネルと横の欄に配線済み', () => {
    const lib = readFileSync(path.join(here, 'commentTopicLabel.js'), 'utf8');
    expect(lib).not.toMatch(/fetch\(|XMLHttpRequest|MutationObserver|setInterval|setTimeout|chrome\./);
    expect(readFileSync(path.join(here, '../extension/venueBar.js'), 'utf8')).toMatch(/buildCommentTopicLabeler\(rawTexts\.length > 1/);
    expect(readFileSync(path.join(here, '../extension/wireVideoLanePersonDetail.js'), 'utf8')).toMatch(/viewerBehaviorPersonDetailInnerHtml\(detail, \{ topicOf[,}]/);
  });

  it('POP・コメビュの時系列は、同じ話題を 2 件以上が使う行にだけ印が付く(ギフトには付けない)', () => {
    const items = TEXTS.map((t, i) => ({ kind: 'comment', key: `k${i}`, userId: `u${i}`, name: `n${i}`, text: t, at: 1000 + i }));
    items.push({ kind: 'gift', key: 'g', userId: 'ug', name: 'g', itemName: 'ギフト', point: 10, at: 2000 });
    const html = buildSupportTimelineBodyHtml(items, { now: 3000 });
    expect((html.match(/data-topic-tag="1"/g) || []).length).toBe(5); // ゲーム3 + ラーメン2
    expect(buildTimelineRowHtml(items[3], { now: 3000 })).not.toContain('nlsb-topic-tag');
    expect(buildTimelineRowHtml(items[0], { now: 3000, topicOf: () => 'X' })).toContain('>X</span>');
  });
  it('会場の発言パネルの手元の一覧(動画)にも印が出る', () => {
    const html = speechFallbackListHtml(['ゲーム上手すぎる'], {}, (x) => x, 10, undefined, () => 'ゲーム');
    expect(html).toContain('data-topic-tag="1"');
    expect(speechFallbackListHtml(['a'], {}, (x) => x)).not.toContain('topic');
  });
});

describe('話題の語の覚え書き(2026-12-05 遅い PC)は、毎回分かち書きしたときと同じ語を返す', async () => {
  const { tokensForTopic, isBlockedTopicWord } = await import('./commentTopics.js');
  /** 覚え書きを入れる前の作り方そのまま */
  function reference(texts, names) {
    const fold = (w) => String(w || '').normalize('NFKC').trim().toLowerCase();
    const list = texts.map((t) => String(t ?? '').trim()).filter(Boolean);
    const used = list.length > 400 ? list.slice(list.length - 400) : list;
    const blocked = new Set();
    if (names) for (const n of names) { const f = fold(String(n ?? '')); if (f.length >= 2) blocked.add(f); }
    const df = new Map();
    for (const t of used) {
      const seen = new Set();
      for (const tok of tokensForTopic(t)) {
        const f = fold(tok);
        if (!f || f.length < 2 || f.length > 10 || seen.has(f)) continue;
        if (isBlockedTopicWord(f) || blocked.has(f)) continue;
        seen.add(f);
        df.set(f, (df.get(f) || 0) + 1);
      }
    }
    return (text) => {
      const raw = String(text ?? '').trim();
      if (!raw) return '';
      let best = '';
      let bestN = 0;
      for (const tok of tokensForTopic(raw)) {
        const f = fold(tok);
        const n = df.get(f) || 0;
        if (n < 2) continue;
        if (n > bestN || (n === bestN && f.length > best.length)) { best = f; bestN = n; }
      }
      // 本文がほぼその語だけなら付けない
      const rest = fold(raw).split(best).join('').replace(/[^\p{L}\p{N}]/gu, '');
      return best && [...rest].length <= 2 ? '' : best;
    };
  }
  it('本文がその語だけのときは付けない(同じ言葉を2回並べない)', () => {
    const texts = ['こんばんは！', 'こんばんは', 'こんばんは、今日の歌枠も楽しみ'];
    const topicOf = buildCommentTopicLabeler(texts);
    expect(topicOf('こんばんは！')).toBe('');
    expect(topicOf('こんばんは🎉')).toBe('');
    expect(topicOf('こんばんは、今日の歌枠も楽しみ')).toBe('こんばんは');
  });
  it('並びを変えながら何度作っても一致する', () => {
    const words = ['わこつ', '歌枠', 'ゲーム', 'かわいい', 'すごい', '初見です', 'ナイス', 'おめでとう', 'Apex', 'ＡＰＥＸ', '草', 'りんく'];
    let seed = 7;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const pool = [];
    for (let i = 0; i < 300; i += 1) pool.push(`${words[rnd(words.length)]} ${words[rnd(words.length)]}${rnd(3) ? '!' : ''} ${i % 7 ? '' : words[rnd(words.length)]}`);
    for (let round = 0; round < 20; round += 1) {
      const start = rnd(200);
      const texts = pool.slice(start, start + 20 + rnd(100));
      const names = round % 3 ? ['りんく'] : undefined;
      const a = buildCommentTopicLabeler(texts, names);
      const b = reference(texts, names);
      for (const t of [...texts, 'わこつ 歌枠', 'まったく別の文']) expect(a(t)).toBe(b(t));
    }
  });
});
