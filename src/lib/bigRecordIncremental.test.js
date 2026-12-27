import { describe, it, expect } from 'vitest';
import { summarizeRecordedCommenters } from './liveCommenterStats.js';
import { inferBroadcasterUserIdDetailed } from './inferBroadcasterUserIdFromComments.js';
import { buildCommentTimelineMirrorSnapshot } from './commentTimelineMirror.js';

// 2026-12-27: 10万件のニコ生で横の欄が固まる件。増えた行だけ数えるようにした3つが、1行ずつ数えた答えと同じことを固定する。
const row = (i) => ({
  id: `c${i}`,
  commentNo: String(i + 1),
  userId: i % 11 === 0 ? '' : String(100_000 + (i % 700)),
  nickname: i % 700 === 5 ? '配信者' : `n${i % 700}`,
  avatarUrl: i % 3 ? `https://example.com/${i % 200}.png` : '',
  text: i % 97 === 0 ? ' ' : `こんにちは${i}`,
  ytKind: i % 53 === 0 ? 'superchat' : '',
  capturedAt: 1_700_000_000_000 + i * 10
});
const rows = Array.from({ length: 6000 }, (_, i) => row(i));

/** 控えの効かない小さい束に分けて数え、合わせる */
function slowCommenters(list, owner) {
  const ids = new Set();
  const avatars = new Set();
  let total = 0;
  let noId = 0;
  for (const r of list) {
    if (owner && r.userId === owner) continue;
    const one = summarizeRecordedCommenters([r]);
    total += one.totalComments;
    noId += one.commentsWithoutUserId;
    if (one.uniqueKnownUserIds) ids.add(r.userId);
    if (one.distinctAvatarUrls) avatars.add(r.avatarUrl);
  }
  return { totalComments: total, uniqueKnownUserIds: ids.size, commentsWithoutUserId: noId, distinctAvatarUrls: avatars.size };
}

/** 数え始め → うしろに足す → 途中の行が変わる → 短くなる */
const steps = [
  rows.slice(0, 5500),
  rows.slice(0, 5501),
  rows,
  rows.map((r, i) => (i === 2000 ? { ...r, userId: '100005', nickname: '配信者', text: '', avatarUrl: 'https://example.com/new.png' } : r)),
  rows.slice(0, 5200)
];

describe('大きな記録を、増えた行だけ数える', () => {
  it('人数・件数は毎回数えたときと同じ(配信者が途中で分かっても)', () => {
    for (const owner of ['', '100005']) {
      for (const list of steps) {
        expect(summarizeRecordedCommenters(list, { broadcasterUserId: owner })).toEqual(slowCommenters(list, owner));
      }
    }
  });

  it('配信者の推定は、名前が変わっても同じ名前の人から選ぶ', () => {
    for (const list of steps) {
      const n = list.filter((r) => r.userId && r.nickname === '配信者').length;
      expect(n).toBeGreaterThan(0);
      expect(inferBroadcasterUserIdDetailed(list, { broadcasterName: '配信者' })).toEqual({ uid: '100005', source: 'inferred', candidateCount: 1 });
      expect(inferBroadcasterUserIdDetailed(list, { broadcasterName: '居ない人' }).uid).toBe('');
    }
  });

  it('流れの鏡は、本文の無い行・時刻の前後する行が後から来ても同じ', () => {
    const text = rows.map((r) => ({ ...r, text: r.text.trim() || 'x' }));
    const lists = [
      text.slice(0, 5500),
      text,
      [...text, { ...row(6000), text: 'おそい行', capturedAt: 1_700_000_000_005 }],
      [...text, { ...row(6000), text: '', nickname: '', avatarUrl: '' }]
    ];
    for (const comments of lists) {
      const got = buildCommentTimelineMirrorSnapshot({ liveId: 'lv1', comments, capturedAt: 5 });
      const kept = comments.filter((r) => r.text || r.nickname || r.avatarUrl);
      const last = kept.map((r, i) => ({ r, i })).sort((a, b) => a.r.capturedAt - b.r.capturedAt || a.i - b.i).slice(-60);
      expect(got?.totalSeen).toBe(kept.length);
      expect(got?.rows.map((r) => r.text)).toEqual(last.map(({ r }) => r.text));
    }
  });
});
