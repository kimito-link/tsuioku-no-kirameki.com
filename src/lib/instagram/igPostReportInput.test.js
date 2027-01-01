import { describe, expect, it } from 'vitest';
import { igPostReportInput } from './igPostReportInput.js';
import { buildIgPostReport } from './igPostReport.js';

const row = (id, login, text, extra = {}) => ({ id, commentId: id, login, name: login.toUpperCase(), text, avatarUrl: 'https://x.cdninstagram.com/a.jpg', capturedAt: 1000, ...extra });
const videoReport = {
  title: '箱を手放す', ownerName: 'Arisa', ownerId: 'arisa',
  head: { channelName: 'Arisa', description: 'Do I need the boxes?' },
  facts: { likeCount: 164, commentCount: 17, shares: 9, reposts: 2, viewCount: null, publishedText: '2026/12/30' },
};

describe('書き出しの記録を、インスタの投稿レポートの入力にそろえる', () => {
  it('公式の数・題・本文・投稿者を渡し、読めていない数は null のまま', () => {
    const out = igPostReportInput({ videoReport, comments: [] });
    expect(out).toMatchObject({ title: '箱を手放す', caption: 'Do I need the boxes?', creatorUsername: 'arisa', creatorName: 'Arisa' });
    expect(out.metrics).toEqual({ likes: 164, comments: 17, shares: 9, reposts: 2, views: null });
  });
  it('保存の番号(ig:人#c番号)と素の番号のどちらでも、返信が質問に結び付く', () => {
    const comments = [
      row('100', 'ana', 'where is it?'),
      row('ig:arisa#c101', 'arisa', 'Kyoto', { parentId: 'ig:ana#c100', isCreator: true }),
    ];
    const r = buildIgPostReport(igPostReportInput({ videoReport, comments }));
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].replies.map((c) => c.text)).toEqual(['Kyoto']);
    expect(r.ownerReplyCount).toBe(1);
  });
  it('投稿者の ID が無いときは、本人の印が付いた行の ID を使う', () => {
    const comments = [row('1', 'arisa', 'hi', { isCreator: true })];
    expect(igPostReportInput({ videoReport: { ...videoReport, ownerId: '' }, comments }).creatorUsername).toBe('arisa');
  });
  it('日付の文字だけからは投稿の時刻を作らない(時差で1日ずれるため)', () => {
    expect(igPostReportInput({ videoReport, comments: [] }).postedAtMs).toBeNull();
    expect(igPostReportInput({ videoReport, comments: [], postedAtMs: 5000 }).postedAtMs).toBe(5000);
  });
  it('サービス名だけのページの題は、投稿の題にも言語の判定にも使わない', () => {
    const input = igPostReportInput({ videoReport: { ...videoReport, title: 'Instagram', head: null }, comments: [] });
    expect(input.title).toBe('');
    expect(buildIgPostReport(input).caption_signals.language.summaryText).not.toContain('英語');
    expect(igPostReportInput({ videoReport: { ...videoReport, title: 'Instagram の使い方' }, comments: [] }).title).toBe('Instagram の使い方');
  });
  it('壊れた入力でも落ちない', () => {
    expect(igPostReportInput(/** @type {any} */ (null)).comments).toEqual([]);
    expect(igPostReportInput(/** @type {any} */ ({ comments: [null, 3, row('1', 'a', 'x')] })).comments).toHaveLength(1);
  });
});
