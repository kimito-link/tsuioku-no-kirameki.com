import { describe, it, expect } from 'vitest';
import {
  normalizeVideoComment,
  mergeVideoCommentLists,
  attachVideoCommentsToPeople,
  videoCommentMetaParts,
  videoCommentRepliesHtml,
  videoCommentsDetailHtml,
} from './videoCommentDetail.js';

const comment = (over = {}) => normalizeVideoComment({ id: 'sample-c1', text: 'テスト本文', ...over });
const reply = (over = {}) => ({ name: 'テスト返信者', text: 'テスト返信', ...over });

describe('normalizeVideoComment', () => {
  it('null・undefined・文字・数・真偽値でも空の形を返す', () => {
    const empty = {
      id: '', text: '', timeText: '', at: null, likes: '', likeCount: null,
      heart: false, pinned: false, edited: false, isCreator: false,
      member: '', badge: '', paid: '', timeMarks: [], replyCount: null,
      replies: [], replyTo: '', parentId: '',
    };
    for (const raw of [null, undefined, 'テスト', 123, true]) {
      expect(normalizeVideoComment(raw)).toEqual(empty);
    }
  });

  it('別名の項目（commentId / postedAtMs / replyToName）を取り、空白をそろえる', () => {
    const c = normalizeVideoComment({
      commentId: ' sample-c9 ', id: '使われない',
      text: '  テスト  A\tB\r\n次の行  ',
      postedAtMs: 1700000000000,
      replyToName: ' テスト相手 ',
      parentId: ' sample-parent ',
    });
    expect(c.id).toBe('sample-c9');
    expect(c.text).toBe('テスト A B\n次の行');
    expect(c.at).toBe(1700000000000);
    expect(c.replyTo).toBe('テスト相手');
    expect(c.parentId).toBe('sample-parent');
  });

  it('likeCount / replyCount は 0 以上の数だけ（小数は切り捨て、負や読めない値は null）', () => {
    const cases = [
      [0, 0], [3.9, 3], ['12', 12], [' 7 ', 7],
      [-1, null], ['', null], ['abc', null], [null, null],
      [undefined, null], [NaN, null], [Infinity, null],
    ];
    for (const [input, expected] of cases) {
      expect(normalizeVideoComment({ likeCount: input }).likeCount).toBe(expected);
      expect(normalizeVideoComment({ replyCount: input }).replyCount).toBe(expected);
    }
  });

  it('at は正の数だけ（0・負・読めない値は null、小数は切り捨て）', () => {
    const cases = [
      [1, 1], [1999.9, 1999], ['2000', 2000],
      [0, null], [-5, null], ['abc', null], [null, null], [Infinity, null],
    ];
    for (const [input, expected] of cases) {
      expect(normalizeVideoComment({ at: input }).at).toBe(expected);
    }
    // at が無ければ postedAtMs を使う
    expect(normalizeVideoComment({ at: null, postedAtMs: 5000 }).at).toBe(5000);
  });

  it('真偽の印は true のときだけ立つ', () => {
    const c = normalizeVideoComment({ heart: 'true', pinned: 1, edited: true, isCreator: true });
    expect([c.heart, c.pinned, c.edited, c.isCreator]).toEqual([false, false, true, true]);
  });

  it('時刻の印は空を除いて 5 件まで', () => {
    const c = normalizeVideoComment({ timeMarks: ['0:01', '', ' 1:02 ', '2:03', '3:04', '4:05', '5:06'] });
    expect(c.timeMarks).toEqual(['0:01', '1:02', '2:03', '3:04', '4:05']);
    expect(normalizeVideoComment({ timeMarks: '0:01' }).timeMarks).toEqual([]);
  });

  it('返信は名前か id がある物だけ残し、上限 12 件', () => {
    const replies = [
      { text: '名前も id も無い' },
      {},
      null,
      { id: 'sample-r1', text: 'id だけ' },
      { handle: '@sample', text: 'ハンドルだけ' },
      ...Array.from({ length: 15 }, (_, i) => reply({ name: `テスト${i}`, text: `返信${i}` })),
    ];
    const c = normalizeVideoComment({ replies });
    expect(c.replies).toHaveLength(12);
    expect(c.replies[0]).toMatchObject({ id: 'sample-r1', name: '', text: 'id だけ' });
    expect(c.replies[1]).toMatchObject({ id: '@sample', name: '@sample', handle: '@sample' });
    expect(c.replies.map((r) => r.text)).not.toContain('名前も id も無い');
    expect(normalizeVideoComment({ replies: 'x' }).replies).toEqual([]);
  });

  it('返信の顔 URL は https の物だけ残す', () => {
    const c = normalizeVideoComment({
      replies: [
        reply({ name: 'テストA', avatarUrl: 'https://example.test/a.png' }),
        reply({ name: 'テストB', avatarUrl: 'http://example.test/b.png' }),
        reply({ name: 'テストC', avatarUrl: '//example.test/c.png' }),
        reply({ name: 'テストD', iconUrl: 'https://example.test/d.png' }),
        reply({ name: 'テストE', avatarUrl: 'HTTPS://example.test/e.png' }),
      ],
    });
    expect(c.replies.map((r) => r.avatarUrl)).toEqual([
      'https://example.test/a.png', '', '', 'https://example.test/d.png', 'HTTPS://example.test/e.png',
    ]);
  });

  it('返信の投稿者の印は isCreator か kind が creator のとき', () => {
    const c = normalizeVideoComment({
      replies: [
        reply({ name: 'テストA', kind: 'creator' }),
        reply({ name: 'テストB', isCreator: true }),
        reply({ name: 'テストC', isCreator: 'true' }),
      ],
    });
    expect(c.replies.map((r) => r.isCreator)).toEqual([true, true, false]);
  });
});

describe('mergeVideoCommentLists', () => {
  it('配列でなければ []（片方だけ配列ならその分だけ）', () => {
    expect(mergeVideoCommentLists(null, undefined)).toEqual([]);
    expect(mergeVideoCommentLists('x', {})).toEqual([]);
    expect(mergeVideoCommentLists(null, [{ id: 'sample-c1', text: 'テスト' }]).map((c) => c.id)).toEqual(['sample-c1']);
    expect(mergeVideoCommentLists([{ id: 'sample-c2', text: 'テスト' }], null).map((c) => c.id)).toEqual(['sample-c2']);
  });

  it('本文も id も無い行は捨て、id だけの行は残す', () => {
    const merged = mergeVideoCommentLists([{ text: '  ' }, null, { id: 'sample-c1' }], []);
    expect(merged.map((c) => c.id)).toEqual(['sample-c1']);
  });

  it('同じ id は後の中身で上書きし、後が空の項目は前を残す', () => {
    const before = [{
      id: 'sample-c1', text: '前の本文', timeText: '1分前', likeCount: 5,
      heart: true, replies: [reply({ text: '前の返信' })],
    }];
    const after = [{
      id: 'sample-c1', text: '', timeText: '2分前', likeCount: 0,
      heart: false, pinned: true, replies: [],
    }];
    const [c] = mergeVideoCommentLists(before, after);
    expect(c.text).toBe('前の本文');
    expect(c.timeText).toBe('2分前');
    expect(c.likeCount).toBe(0);
    expect(c.heart).toBe(true);
    expect(c.pinned).toBe(true);
    expect(c.replies.map((r) => r.text)).toEqual(['前の返信']);
  });

  it('後の返信があれば返信も置き換わる', () => {
    const [c] = mergeVideoCommentLists(
      [{ id: 'sample-c1', text: 'テスト', replies: [reply({ text: '前の返信' })] }],
      [{ id: 'sample-c1', text: 'テスト', replies: [reply({ text: '後の返信' })] }],
    );
    expect(c.replies.map((r) => r.text)).toEqual(['後の返信']);
  });

  it('id の無い行は本文と時刻が同じなら重ねず、時刻が違えば両方残す', () => {
    const merged = mergeVideoCommentLists(
      [{ text: 'テスト本文', timeText: '1分前', likes: '3' }],
      [
        { text: 'テスト本文', timeText: '1分前', likes: '9' },
        { text: 'テスト本文', timeText: '2分前' },
      ],
    );
    expect(merged).toHaveLength(2);
    expect(merged.map((c) => c.timeText).sort()).toEqual(['1分前', '2分前']);
    expect(merged.find((c) => c.timeText === '1分前').likes).toBe('3');
  });

  it('新しい順に並び、時刻の無い物は来た順のまま後ろ', () => {
    const merged = mergeVideoCommentLists([
      { id: 'sample-a', text: 'A', at: 300 },
      { id: 'sample-b', text: 'B' },
      { id: 'sample-c', text: 'C', at: 500 },
      { id: 'sample-d', text: 'D' },
      { id: 'sample-e', text: 'E', at: 300 },
    ], []);
    expect(merged.map((c) => c.id)).toEqual(['sample-c', 'sample-a', 'sample-e', 'sample-b', 'sample-d']);
  });

  it('1人 8 件まで（新しい物が残る）', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ id: `sample-c${i}`, text: `テスト${i}`, at: 1000 + i }));
    const merged = mergeVideoCommentLists(rows, []);
    expect(merged).toHaveLength(8);
    expect(merged.map((c) => c.id)).toEqual([
      'sample-c9', 'sample-c8', 'sample-c7', 'sample-c6',
      'sample-c5', 'sample-c4', 'sample-c3', 'sample-c2',
    ]);
  });
});

describe('videoCommentMetaParts', () => {
  it('無い項目は出さない', () => {
    expect(videoCommentMetaParts(comment())).toEqual([]);
    expect(videoCommentMetaParts(comment({ member: '1年', badge: 'テスト札', timeMarks: ['0:01'] }))).toEqual([]);
  });

  it('いいね 0 は出さず、数があれば 3 桁区切りで出す', () => {
    expect(videoCommentMetaParts(comment({ likeCount: 0 }))).toEqual([]);
    expect(videoCommentMetaParts(comment({ likeCount: 1200 }))).toEqual(['👍 1,200']);
  });

  it('表示用のいいね文字列があれば数を出さない', () => {
    expect(videoCommentMetaParts(comment({ likes: '1.2万', likeCount: 12345 }))).toEqual(['👍 1.2万']);
  });

  it('そろった項目は決まった順で出る', () => {
    const c = comment({
      replyTo: 'テスト相手', timeText: '3分前', likes: '12',
      heart: true, pinned: true, paid: '¥500', edited: true,
    });
    expect(videoCommentMetaParts(c)).toEqual([
      'テスト相手 への返信', '3分前', '👍 12',
      '❤ 投稿者がハート', '📌 固定', '💲 ¥500', '編集済み',
    ]);
  });
});

describe('videoCommentRepliesHtml', () => {
  it('返信が 0 件と分かっていれば空', () => {
    expect(videoCommentRepliesHtml(comment({ replyCount: 0 }))).toBe('');
    expect(videoCommentRepliesHtml(comment({ replyCount: null }))).toBe('');
  });

  it('全部読み込めていて投稿者の返信が無ければ「なし」', () => {
    const html = videoCommentRepliesHtml(comment({
      replyCount: 2,
      replies: [reply({ text: '返信A', at: 100 }), reply({ text: '返信B', at: 200 })],
    }));
    expect(html).toContain('返信 2件');
    expect(html).toContain('data-replies-loaded="2"');
    expect(html).toContain('data-replies-total="2"');
    expect(html).toContain('投稿者の返信 なし');
    expect(html).not.toContain('未読み込み');
  });

  it('replyCount が無ければ読み込めた分が全体になる', () => {
    const html = videoCommentRepliesHtml(comment({ replies: [reply({ text: '返信A' })] }));
    expect(html).toContain('返信 1件');
    expect(html).toContain('投稿者の返信 なし');
  });

  it('1件も読み込めていなければ「（未読み込み）」で「なし」とは言わない', () => {
    const html = videoCommentRepliesHtml(comment({ replyCount: 1234 }));
    expect(html).toContain('返信 1,234件');
    expect(html).toContain('（未読み込み）');
    expect(html).not.toContain('投稿者の返信 なし');
    expect(html).not.toContain('あと');
  });

  it('一部だけ読み込めていれば残りの件数を出し、「なし」とは言わない', () => {
    const html = videoCommentRepliesHtml(comment({
      replyCount: 5,
      replies: [reply({ text: '返信A', at: 100 }), reply({ text: '返信B', at: 200 })],
    }));
    expect(html).toContain('（あと3件は未読み込み）');
    expect(html).not.toContain('投稿者の返信 なし');
    expect(html).not.toContain('投稿者の返信 あり');
  });

  it('投稿者の返信があれば未読み込みがあっても「あり」', () => {
    const html = videoCommentRepliesHtml(comment({
      replyCount: 5,
      replies: [reply({ name: 'テスト投稿者', text: '返信A', kind: 'creator' })],
    }));
    expect(html).toContain('投稿者の返信 あり');
    expect(html).toContain('data-owner-reply="1"');
    expect(html).toContain('data-reply-creator="1"');
    expect(html).toContain('（あと4件は未読み込み）');
  });

  it('replyCount より読み込めた分が多ければ読み込めた分が全体になる', () => {
    const html = videoCommentRepliesHtml(comment({
      replyCount: 1,
      replies: [reply({ text: '返信A', at: 100 }), reply({ text: '返信B', at: 200 })],
    }));
    expect(html).toContain('返信 2件');
    expect(html).toContain('投稿者の返信 なし');
    expect(html).not.toContain('未読み込み');
  });

  it('返信は古い順に並ぶ', () => {
    const html = videoCommentRepliesHtml(comment({
      replies: [
        reply({ text: '返信C', at: 300 }),
        reply({ text: '返信A', at: 100 }),
        reply({ text: '返信B', at: 200 }),
      ],
    }));
    expect(html.indexOf('返信A')).toBeLessThan(html.indexOf('返信B'));
    expect(html.indexOf('返信B')).toBeLessThan(html.indexOf('返信C'));
    expect(html).not.toContain('返信をもっと見る');
  });

  it('4 件目からは「返信をもっと見る」に入る', () => {
    const html = videoCommentRepliesHtml(comment({
      replies: [400, 100, 300, 200].map((at, i) => reply({ text: `返信${at}`, at, name: `テスト${i}` })),
    }));
    expect(html).toContain('返信をもっと見る（ほか 1 件）');
    expect(html.indexOf('返信300')).toBeLessThan(html.indexOf('返信をもっと見る'));
    expect(html.indexOf('返信をもっと見る')).toBeLessThan(html.indexOf('返信400'));
  });

  it('返信の本文は逃げられ、時刻といいねが付く', () => {
    const html = videoCommentRepliesHtml(comment({
      replies: [reply({ text: '<テスト> & 本文', timeText: '2分前', likes: '7' })],
    }));
    expect(html).toContain('&lt;テスト&gt; &amp; 本文');
    expect(html).not.toContain('<テスト>');
    expect(html).toContain('2分前 ・ 👍 7');
  });
});

describe('attachVideoCommentsToPeople', () => {
  it('行が無ければ people をそのまま返す', () => {
    const people = [{ id: 'sample-a' }];
    expect(attachVideoCommentsToPeople(people, [])).toBe(people);
    expect(attachVideoCommentsToPeople(people, null)).toBe(people);
    expect(attachVideoCommentsToPeople(null, [])).toEqual([]);
  });

  it('親コメントと返信を分け、返信だけ書いた人にも本人の書いたことが付く', () => {
    const people = [
      { channelId: 'sample-ch-a', name: 'テストA' },
      { channelId: 'sample-ch-b', name: 'テストB' },
      { channelId: 'sample-ch-c', name: 'テストC' },
    ];
    const rows = [
      { commentId: 'sample-p1', channelId: 'sample-ch-a', name: 'テストA', text: '親の本文', at: 1000 },
      { commentId: 'sample-r1', parentId: 'sample-p1', channelId: 'sample-ch-b', name: 'テストB', text: '返信の本文', at: 2000 },
    ];
    const out = attachVideoCommentsToPeople(people, rows);
    // 親の投稿者: 親コメントの下に返信がぶら下がる
    expect(out[0].comments).toHaveLength(1);
    expect(out[0].comments[0].text).toBe('親の本文');
    expect(out[0].comments[0].replies.map((r) => r.text)).toEqual(['返信の本文']);
    // 返信だけ書いた人: 誰への返信か付きで本人の書いたことになる
    expect(out[1].comments).toHaveLength(1);
    expect(out[1].comments[0]).toMatchObject({
      text: '返信の本文', parentId: 'sample-p1', replyTo: 'テストA', replies: [],
    });
    // 書いていない人はそのまま
    expect(out[2]).toBe(people[2]);
    // 元の people は書き換えない
    expect(people[0].comments).toBeUndefined();
    expect(out[0]).not.toBe(people[0]);
  });

  it('人のキー（channelId / userId / id / handle）のどれかが合えば同じ人', () => {
    const people = [
      { channelId: 'sample-ch' },
      { userId: 'sample-user' },
      { id: 'sample-person' },
      { handle: '@sample' },
    ];
    const rows = [
      { commentId: 'sample-c1', channelId: 'sample-ch', text: '本文1', at: 100 },
      { commentId: 'sample-c2', userId: 'sample-user', text: '本文2', at: 100 },
      { commentId: 'sample-c3', handle: 'sample-person', text: '本文3', at: 100 },
      { commentId: 'sample-c4', handle: '@sample', text: '本文4', at: 100 },
    ];
    const out = attachVideoCommentsToPeople(people, rows);
    expect(out.map((p) => p.comments?.map((c) => c.text))).toEqual([
      ['本文1'], ['本文2'], ['本文3'], ['本文4'],
    ]);
  });

  it('複数のキーが合っても同じコメントは重ならない', () => {
    const people = [{ channelId: 'sample-ch', handle: '@sample' }];
    const rows = [{ commentId: 'sample-c1', channelId: 'sample-ch', handle: '@sample', text: 'テスト本文' }];
    expect(attachVideoCommentsToPeople(people, rows)[0].comments).toHaveLength(1);
  });

  it('replyLevel とドット付き id から親をたどる', () => {
    const people = [{ channelId: 'sample-ch-a' }, { channelId: 'sample-ch-b' }];
    const rows = [
      { commentId: 'sample-p1', channelId: 'sample-ch-a', name: 'テストA', text: '親の本文', at: 1000 },
      { commentId: 'sample-p1.2', replyLevel: 1, channelId: 'sample-ch-b', name: 'テストB', text: '返信の本文', at: 2000 },
    ];
    const out = attachVideoCommentsToPeople(people, rows);
    expect(out[0].comments[0].replies.map((r) => r.text)).toEqual(['返信の本文']);
    expect(out[1].comments[0]).toMatchObject({ parentId: 'sample-p1', replyTo: 'テストA' });
  });

  it('親が一覧に無い返信も、書いた本人には付く（返信先の名前は作らない）', () => {
    const people = [{ channelId: 'sample-ch-b' }];
    const rows = [
      { commentId: 'sample-r1', parentId: 'sample-missing', channelId: 'sample-ch-b', name: 'テストB', text: '返信の本文' },
    ];
    const out = attachVideoCommentsToPeople(people, rows);
    expect(out[0].comments).toHaveLength(1);
    expect(out[0].comments[0]).toMatchObject({ text: '返信の本文', parentId: 'sample-missing', replyTo: '' });
  });

  it('既に持っているコメントとまとめる', () => {
    const people = [{
      channelId: 'sample-ch-a',
      comments: [{ id: 'sample-c1', text: '前の本文', at: 100 }],
    }];
    const rows = [
      { commentId: 'sample-c1', channelId: 'sample-ch-a', text: '後の本文', at: 100 },
      { commentId: 'sample-c2', channelId: 'sample-ch-a', text: '新しい本文', at: 200 },
    ];
    const out = attachVideoCommentsToPeople(people, rows);
    expect(out[0].comments.map((c) => c.text)).toEqual(['新しい本文', '後の本文']);
  });

  it('行でない物は無視する', () => {
    const people = [{ channelId: 'sample-ch-a' }];
    const out = attachVideoCommentsToPeople(people, [null, 'テスト', 123]);
    expect(out[0]).toBe(people[0]);
  });
});

describe('videoCommentsDetailHtml', () => {
  it('コメントが無ければ空', () => {
    expect(videoCommentsDetailHtml([])).toBe('');
    expect(videoCommentsDetailHtml(null)).toBe('');
    expect(videoCommentsDetailHtml(undefined)).toBe('');
    expect(videoCommentsDetailHtml('テスト')).toBe('');
    expect(videoCommentsDetailHtml([{ text: '  ' }, null])).toBe('');
  });

  it('本文と小さな印が出る', () => {
    const html = videoCommentsDetailHtml([
      { id: 'sample-c1', text: 'テスト本文', timeText: '3分前', likeCount: 12 },
    ]);
    expect(html).toContain('この動画で書いたこと');
    expect(html).toContain('data-comment-id="sample-c1"');
    expect(html).toContain('テスト本文');
    expect(html).toContain('3分前 ・ 👍 12');
  });

  it('本文の < > & と引用符が逃げられる', () => {
    const html = videoCommentsDetailHtml([
      { id: 'sample"><x', text: '<テスト> & "引用" \'印\'' },
    ]);
    expect(html).toContain('&lt;テスト&gt; &amp; &quot;引用&quot; &#39;印&#39;');
    expect(html).not.toContain('<テスト>');
    expect(html).toContain('data-comment-id="sample&quot;&gt;&lt;x"');
  });

  it('3 件まではそのまま、4 件目からは「詳しく（ほか N 件）」', () => {
    const rows = [1, 2, 3, 4, 5].map((i) => ({ id: `sample-c${i}`, text: `テスト本文${i}` }));
    const html = videoCommentsDetailHtml(rows);
    expect(html).toContain('詳しく（ほか 2 件）');
    expect(html.indexOf('テスト本文3')).toBeLessThan(html.indexOf('詳しく（ほか 2 件）'));
    expect(html.indexOf('詳しく（ほか 2 件）')).toBeLessThan(html.indexOf('テスト本文4'));
    expect(videoCommentsDetailHtml(rows.slice(0, 3))).not.toContain('詳しく（ほか');
  });

  it('渡した順のまま出す（並べ替えない）', () => {
    const html = videoCommentsDetailHtml([
      { id: 'sample-c1', text: '古い本文', at: 100 },
      { id: 'sample-c2', text: '新しい本文', at: 900 },
    ]);
    expect(html.indexOf('古い本文')).toBeLessThan(html.indexOf('新しい本文'));
  });

  it('細かい項目（正確ないいね数・メンバー・札・時刻の印）は「詳しく」に入る', () => {
    const html = videoCommentsDetailHtml([{
      id: 'sample-c1', text: 'テスト本文', likes: '1.2万', likeCount: 12345,
      member: '1年', badge: 'テスト札', timeMarks: ['0:01', '1:02'],
    }]);
    expect(html).toContain('<summary>詳しく</summary>');
    expect(html).toContain('いいね 12,345 ・ メンバー 1年 ・ テスト札 ・ 動画の時刻 0:01、1:02');
  });

  it('いいねの表示と数が同じなら正確な数は重ねて出さない', () => {
    const html = videoCommentsDetailHtml([
      { id: 'sample-c1', text: 'テスト本文', likes: '1,200', likeCount: 1200 },
    ]);
    expect(html).not.toContain('<summary>詳しく</summary>');
    expect(html).toContain('👍 1,200');
  });

  it('返信の行もコメントの下に出る', () => {
    const html = videoCommentsDetailHtml([{
      id: 'sample-c1', text: 'テスト本文', replyCount: 3,
      replies: [reply({ text: '返信の本文' })],
    }]);
    expect(html).toContain('返信 3件');
    expect(html).toContain('（あと2件は未読み込み）');
    expect(html).toContain('返信の本文');
  });

  it('話題の判定が落ちても本文は出る', () => {
    const html = videoCommentsDetailHtml(
      [{ id: 'sample-c1', text: 'テスト本文' }],
      { topicOf: () => { throw new Error('テスト'); } },
    );
    expect(html).toContain('テスト本文');
  });
});
