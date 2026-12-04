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
    expect(readFileSync(path.join(here, '../extension/wireVideoLanePersonDetail.js'), 'utf8')).toMatch(/viewerBehaviorPersonDetailInnerHtml\(detail, \{ topicOf \}\)/);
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
