import { describe, expect, it } from 'vitest';
import { extractCommentTopics, isBlockedTopicWord, tokensForTopic } from './commentTopics.js';

/** @param {string} text @param {string} id @param {number} vposMs */
const v = (text, id, vposMs) => ({ text, userId: id, name: id, vposMs });

describe('話題の記憶 (0.1.2326)', () => {
  it('同じ本文の分かち書きは記憶を返し、中身は変わらない', () => {
    const a = tokensForTopic('今日のサビうまい');
    const b = tokensForTopic('今日のサビうまい');
    expect(b).toBe(a);
    expect(Object.isFrozen(a)).toBe(true);
    expect(a.length).toBeGreaterThan(0);
    expect(tokensForTopic('')).toEqual([]);
  });

  it('除外の判定は記憶しても同じ答え', () => {
    for (let i = 0; i < 3; i += 1) {
      expect(isBlockedTopicWord('です')).toBe(true);
      expect(isBlockedTopicWord('サビ')).toBe(false);
      expect(isBlockedTopicWord('https://example.com')).toBe(true);
    }
  });

  const rows = [
    v('ギターうまい', 'a', 10000), v('ギターすごい', 'b', 11000), v('ギター最高', 'c', 12000),
    v('歌詞がいい', 'd', 13000), v('歌詞が泣ける', 'e', 14000), v('歌詞がしみる', 'f', 15000),
    v('ダンスすごい', 'g', 900000), v('ダンスかっこいい', 'h', 901000), v('ダンス最高', 'i', 902000),
    v('衣装かわいい', 'j', 903000), v('衣装きれい', 'k', 904000), v('衣装すてき', 'l', 905000),
  ];

  it('再生位置が少し進んでも窓の本文が同じなら同じ結果（毎秒計算し直さない）', () => {
    const a = extractCommentTopics(rows, { playbackVposMs: 11000 });
    const b = extractCommentTopics(rows, { playbackVposMs: 12500 });
    expect(a.usedPlaybackWindow).toBe(true);
    expect(b).toBe(a);
  });

  it('シークで窓の本文が変われば、話題も新しくなる（古いまま残らない）', () => {
    const before = extractCommentTopics(rows, { playbackVposMs: 11000 });
    expect(before.topics.map((t) => t.word).join(' ')).toContain('ギター');
    const after = extractCommentTopics(rows, { playbackVposMs: 901000 });
    const words = after.topics.map((t) => t.word).join(' ');
    expect(words).toContain('ダンス');
    expect(words).not.toContain('ギター');
    const back = extractCommentTopics(rows, { playbackVposMs: 12000 });
    expect(back.topics.map((t) => t.word).join(' ')).toContain('ギター');
  });

  it('窓を使うか使わないかが変われば別の結果（案内の文も変わる）', () => {
    const w = extractCommentTopics(rows, { playbackVposMs: 11000 });
    const all = extractCommentTopics(rows);
    expect(all).not.toBe(w);
    expect(all.usedPlaybackWindow).toBe(false);
    expect(w.honest).toContain('再生位置');
  });
});
