import { describe, it, expect } from 'vitest';
import { buildCommentTimelineMirrorSnapshot } from './commentTimelineMirror.js';
import { commentTopicsInnerHtml, extractCommentTopics } from './commentTopics.js';
import { normalizeCommentText } from './commentRecord.js';
import { buildSupportActivityTimeline } from './supportActivityTimeline.js';
import { formatYtSpeechText } from './youtube/ytVoiceQueue.js';

// 長い文を切る所が絵文字(2つで1文字)の真ん中に来ても、半分だけ残して「�」にしない。
// 切れ目の偶奇で通ってしまわないように、前に1文字足した形も両方見る。
const shapes = ['🎉'.repeat(400), `a${'🎉'.repeat(400)}`];

describe('長い文を切っても絵文字が半分にならない', () => {
  it('コメントの流れの鏡(本文と品名)', () => {
    for (const long of shapes) {
      const snap = buildCommentTimelineMirrorSnapshot({
        liveId: 'lv1',
        comments: [{ at: 1, text: long, nickname: 'n', userId: 'u1' }],
        giftEvents: [{ at: 2, kind: 'gift', nickname: 'n', itemName: long }],
        capturedAt: 10
      });
      const comment = snap.rows.find((r) => r.kind !== 'gift');
      const gift = snap.rows.find((r) => r.kind === 'gift');
      expect(comment.text.length).toBeGreaterThan(100);
      expect(comment.text.isWellFormed()).toBe(true);
      expect(gift.itemName.isWellFormed()).toBe(true);
    }
  });

  it('記録する本文と、コメビュに並べる行', () => {
    for (const long of shapes) {
      const body = long.repeat(2);
      expect(normalizeCommentText(body).length).toBeGreaterThan(900);
      expect(normalizeCommentText(body).isWellFormed()).toBe(true);
      const [row] = buildSupportActivityTimeline([{ id: 'c1', text: body, nickname: long, userId: 'u1', capturedAt: 1 }], []);
      expect(row.text.length).toBeGreaterThan(400);
      expect(JSON.stringify(row)).not.toMatch(/\\ud[89a-f]/);
    }
  });

  it('読み上げの「以下略」', () => {
    for (const long of shapes) {
      const spoken = formatYtSpeechText({ kind: 'text', name: 'n', text: long });
      expect(spoken).toContain('以下略');
      expect(spoken.isWellFormed()).toBe(true);
    }
  });

  it('みんなの質問の1行', () => {
    for (const head of ['', 'a']) {
      const text = `${head}${'🎉'.repeat(60)}これは何ですか？`;
      const topics = extractCommentTopics([1, 2, 3].map((n) => ({ at: 1000 * n, text, userId: `u${n}` })));
      expect(topics.questions.length).toBeGreaterThan(0);
      expect(topics.questions[0].text.isWellFormed()).toBe(true);
      expect(commentTopicsInnerHtml(topics).isWellFormed()).toBe(true);
    }
  });
});
