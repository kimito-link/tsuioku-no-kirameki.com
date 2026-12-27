import { describe, expect, it } from 'vitest';
import {
  commentFeedSurfaceState,
  identitySurfaceCount,
  shouldMarkVideoWatch,
  videoSurfaceCountsAgree,
  videoSurfacePeople,
  videoSurfaceRecordedCount,
  videoSurfaceSnapshot,
} from './videoSurfaceRoster.js';

// 合成データだけを使う。名簿に入る人・入らない人の作り分け。
const withText = { id: 'sample_a', name: 'テストA', comments: [{ text: 'テスト本文A' }] };
const countOnly = { id: 'sample_b', name: 'テストB', commentCount: 2, comments: [] };
const avatarOnly = {
  id: 'sample_c',
  avatarUrl: 'https://example.test/a.png',
  commentCount: 1,
  comments: [{ text: '   ' }],
};
// 書いたものが全部返信の人。顔の列には出るが、会場の席は作らない。
const replyOnly = {
  id: 'sample_d',
  name: 'テストD',
  comments: [{ text: 'テスト返信D', parentId: 'sample_parent', replyTo: 'sample_e' }],
};
const anonymous = { id: 'sample_f', name: 'テストF', isAnonymous: true, comments: [{ text: 'テスト本文F' }] };

describe('videoSurfacePeople', () => {
  it('rows が配列でなければ空の名簿を返す', () => {
    for (const rows of [null, undefined, {}, 'sample_a', 3, true]) {
      expect(videoSurfacePeople(rows)).toEqual([]);
    }
    expect(videoSurfacePeople([])).toEqual([]);
  });

  it('本文がある人と、本文が無くても commentCount > 0 で名前か顔がある人を入れる', () => {
    const people = videoSurfacePeople([withText, countOnly, avatarOnly]);
    expect(people).toEqual([withText, countOnly, avatarOnly]);
  });

  it('匿名・id が空・本文が空白だけで件数も無い・名前も顔も無い人は数えない', () => {
    const rows = [
      anonymous,
      { id: '', name: 'テストG', comments: [{ text: 'テスト本文G' }] },
      { id: '   ', name: 'テストH', commentCount: 3 },
      { name: 'テストI', comments: [{ text: 'テスト本文I' }] },
      { id: 'sample_j', name: 'テストJ', comments: [{ text: '  ' }] },
      { id: 'sample_k', name: 'テストK' },
      { id: 'sample_l', commentCount: 5, comments: [] },
      { id: 'sample_m', name: '  ', avatarUrl: '', commentCount: 5 },
      { id: 'sample_n', name: 'テストN', commentCount: 0 },
      null,
      undefined,
    ];
    expect(videoSurfacePeople(rows)).toEqual([]);
  });

  it('返信だけの人も顔の列には入る', () => {
    expect(videoSurfacePeople([replyOnly, anonymous])).toEqual([replyOnly]);
  });

  it('元の rows は書き換えず、新しい配列を返す', () => {
    const rows = [withText, anonymous];
    const people = videoSurfacePeople(rows);
    expect(people).toHaveLength(1);
    expect(rows).toEqual([withText, anonymous]);
  });
});

describe('videoSurfaceRecordedCount', () => {
  it('本文の行があればその数を記録件数にする（小数は切り捨て、数字の文字列も読む）', () => {
    expect(videoSurfaceRecordedCount([withText], 7)).toBe(7);
    expect(videoSurfaceRecordedCount([withText, countOnly], 2.9)).toBe(2);
    expect(videoSurfaceRecordedCount([], '5')).toBe(5);
    expect(videoSurfaceRecordedCount(null, 1)).toBe(1);
  });

  it('本文の行が無ければ、名簿の人が書いた件数を足す（匿名は数えない）', () => {
    const rows = [withText, countOnly, anonymous];
    for (const bodyCount of [0, -3, null, undefined, '', 'abc', NaN]) {
      expect(videoSurfaceRecordedCount(rows, bodyCount)).toBe(3);
    }
  });

  it('rows が配列でなく本文も無ければ 0', () => {
    for (const rows of [null, undefined, {}, 'sample_a']) {
      expect(videoSurfaceRecordedCount(rows, 0)).toBe(0);
      expect(videoSurfaceRecordedCount(rows, undefined)).toBe(0);
    }
  });
});

describe('videoSurfaceSnapshot', () => {
  it('card が null でも全部 0 で落ちない', () => {
    const zero = { faces: 0, recorded: 0, venuePeople: 0, venueItems: 0 };
    expect(videoSurfaceSnapshot(null)).toEqual(zero);
    expect(videoSurfaceSnapshot(undefined)).toEqual(zero);
    expect(videoSurfaceSnapshot({})).toEqual(zero);
    expect(videoSurfaceSnapshot({ behavior: null, venue: null, commentFeed: null })).toEqual(zero);
    expect(videoSurfaceSnapshot({ behavior: { rows: 'sample_a' } })).toEqual(zero);
  });

  it('venue.seatCount が正ならそれを会場の人数にする（小数は切り捨て）', () => {
    const card = {
      behavior: { rows: [withText, countOnly] },
      readComments: 9,
      venue: { seatCount: 4 },
      commentFeed: { loaded: 6 },
    };
    expect(videoSurfaceSnapshot(card)).toEqual({
      faces: 2,
      recorded: 9,
      venuePeople: 4,
      venueItems: 9,
    });
    expect(videoSurfaceSnapshot({ ...card, venue: { seatCount: 3.9 } }).venuePeople).toBe(3);
    expect(videoSurfaceSnapshot({ ...card, venue: { seatCount: '8' } }).venuePeople).toBe(8);
  });

  it('seatCount が無い・0・負・読めないときは席の人数から数える', () => {
    const base = { behavior: { rows: [withText, countOnly, anonymous] } };
    for (const seatCount of [undefined, null, 0, -2, 'abc', NaN, Infinity]) {
      expect(videoSurfaceSnapshot({ ...base, venue: { seatCount } })).toEqual({
        faces: 2,
        recorded: 3,
        venuePeople: 2,
        venueItems: 3,
      });
    }
    expect(videoSurfaceSnapshot(base).venuePeople).toBe(2);
  });

  it('返信だけの人は顔と記録には入るが、席の人数には入らない', () => {
    expect(videoSurfaceSnapshot({ behavior: { rows: [replyOnly] } })).toEqual({
      faces: 1,
      recorded: 1,
      venuePeople: 0,
      venueItems: 1,
    });
    // seatCount が正なら、返信だけの人しかいなくても会場の人数はそちらを使う
    expect(
      videoSurfaceSnapshot({ behavior: { rows: [replyOnly] }, venue: { seatCount: 5 } }).venuePeople,
    ).toBe(5);
  });

  it('venueItems は記録・読み込み済み・会場の人数の最大', () => {
    const rows = [withText];
    // 読み込み済みが一番多い
    expect(
      videoSurfaceSnapshot({
        behavior: { rows },
        readComments: 3,
        venue: { seatCount: 2 },
        commentFeed: { loaded: 11 },
      }).venueItems,
    ).toBe(11);
    // 会場の人数が一番多い
    expect(
      videoSurfaceSnapshot({
        behavior: { rows },
        readComments: 3,
        venue: { seatCount: 12 },
        commentFeed: { loaded: 11 },
      }).venueItems,
    ).toBe(12);
    // 記録が一番多い。loaded の小数・負・読めない値は 0 扱いで最大を下げない
    for (const loaded of [2.9, -5, 'abc', null, undefined]) {
      expect(
        videoSurfaceSnapshot({
          behavior: { rows },
          readComments: 13,
          venue: { seatCount: 2 },
          commentFeed: { loaded },
        }).venueItems,
      ).toBe(13);
    }
  });

  it('本文がまだ無くても、記録と会場を 0 のままにしない', () => {
    expect(videoSurfaceSnapshot({ behavior: { rows: [countOnly, avatarOnly] } })).toEqual({
      faces: 2,
      recorded: 3,
      venuePeople: 2,
      venueItems: 3,
    });
  });
});

describe('videoSurfaceCountsAgree', () => {
  it('顔が無ければ、まだ読んでいないものとして true', () => {
    expect(videoSurfaceCountsAgree(null)).toBe(true);
    expect(videoSurfaceCountsAgree({})).toBe(true);
    expect(videoSurfaceCountsAgree({ behavior: { rows: [anonymous] } })).toBe(true);
    // 記録だけ先に読めていても、顔が無ければ食い違いにはしない
    expect(videoSurfaceCountsAgree({ behavior: { rows: [] }, readComments: 5 })).toBe(true);
  });

  it('顔があり、記録と会場も 0 でなければ true', () => {
    expect(videoSurfaceCountsAgree({ behavior: { rows: [withText, countOnly] } })).toBe(true);
    expect(
      videoSurfaceCountsAgree({
        behavior: { rows: [withText] },
        readComments: 1,
        venue: { seatCount: 1 },
      }),
    ).toBe(true);
  });

  it('顔があるのに会場が 0 なら false（返信だけの人しかおらず seatCount も無い）', () => {
    expect(videoSurfaceCountsAgree({ behavior: { rows: [replyOnly] } })).toBe(false);
    // seatCount が正なら会場は 0 にならないので true に戻る
    expect(
      videoSurfaceCountsAgree({ behavior: { rows: [replyOnly] }, venue: { seatCount: 1 } }),
    ).toBe(true);
  });
});

describe('commentFeedSurfaceState', () => {
  it('本文もフィードも 0 で、読み込み中でも失敗でもなければ null', () => {
    expect(commentFeedSurfaceState(null, 0)).toBeNull();
    expect(commentFeedSurfaceState(undefined, undefined)).toBeNull();
    expect(commentFeedSurfaceState({ done: true, loaded: 0 }, 0)).toBeNull();
    expect(commentFeedSurfaceState({ done: true, loaded: 0, loading: false, error: '' }, 'abc')).toBeNull();
    expect(commentFeedSurfaceState({ loaded: -2 }, -1)).toBeNull();
  });

  it('0 件でも読み込み中・失敗なら、終わっていない状態として返す', () => {
    expect(commentFeedSurfaceState({ loading: true, loaded: 0, done: true }, 0)).toEqual({
      loading: true,
      loaded: 0,
      done: false,
    });
    expect(commentFeedSurfaceState({ error: 'sample_error', loaded: 0 }, 0)).toEqual({
      error: 'sample_error',
      loaded: 0,
      done: false,
    });
  });

  it('画面の本文がフィードより多ければ done にせず、loaded は本文の数に合わせる', () => {
    expect(commentFeedSurfaceState({ done: true, loaded: 0 }, 3)).toEqual({ done: false, loaded: 3 });
    expect(commentFeedSurfaceState({ done: true, loaded: 2 }, 5)).toEqual({ done: false, loaded: 5 });
  });

  it('フィードが画面の本文以上で done なら完了のまま', () => {
    expect(commentFeedSurfaceState({ done: true, loaded: 3 }, 3)).toEqual({ done: true, loaded: 3 });
    expect(commentFeedSurfaceState({ done: true, loaded: 5 }, 3)).toEqual({ done: true, loaded: 5 });
    expect(commentFeedSurfaceState({ done: true, loaded: 5 }, 0)).toEqual({ done: true, loaded: 5 });
  });

  it('done が true そのものでなければ完了にしない', () => {
    for (const done of [false, 1, 'true', undefined, null]) {
      expect(commentFeedSurfaceState({ done, loaded: 4 }, 2)).toMatchObject({ loaded: 4, done: false });
    }
  });

  it('フィードが無くても画面の本文があれば、その件数で未完了を返す', () => {
    expect(commentFeedSurfaceState(null, 3)).toEqual({ loaded: 3, done: false });
    expect(commentFeedSurfaceState(undefined, '4')).toEqual({ loaded: 4, done: false });
    expect(commentFeedSurfaceState('sample_feed', 2)).toEqual({ loaded: 2, done: false });
  });

  it('件数は小数を切り捨て、フィードのほかの項目はそのまま残す', () => {
    expect(
      commentFeedSurfaceState({ done: true, loaded: '6.9', next: 'sample_next' }, 2.9),
    ).toEqual({ done: true, loaded: 6, next: 'sample_next' });
    expect(commentFeedSurfaceState({ done: true, loaded: 2.9 }, 5.9)).toEqual({
      done: false,
      loaded: 5,
    });
  });
});

describe('shouldMarkVideoWatch', () => {
  it('入力が無い・オブジェクトでないなら false', () => {
    for (const input of [null, undefined, 0, '', 'sample_html', true]) {
      expect(shouldMarkVideoWatch(input)).toBe(false);
    }
    expect(shouldMarkVideoWatch()).toBe(false);
    expect(shouldMarkVideoWatch({})).toBe(false);
    expect(shouldMarkVideoWatch([])).toBe(false);
  });

  it('動画カードの HTML があれば、ほかの印が無くても true', () => {
    expect(shouldMarkVideoWatch({ html: '<section></section>' })).toBe(true);
    expect(shouldMarkVideoWatch({ html: '' })).toBe(false);
    expect(shouldMarkVideoWatch({ html: null })).toBe(false);
    expect(shouldMarkVideoWatch({ html: 0 })).toBe(false);
  });

  it('ytHold / ytKindVideo / urlIsVideoOnly のどれかが立てば HTML が空でも true', () => {
    expect(shouldMarkVideoWatch({ ytHold: true, html: '' })).toBe(true);
    expect(shouldMarkVideoWatch({ ytKindVideo: true, html: '' })).toBe(true);
    expect(shouldMarkVideoWatch({ urlIsVideoOnly: true, html: '' })).toBe(true);
    expect(shouldMarkVideoWatch({ ytHold: 1 })).toBe(true);
  });

  it('印が全部寝ていて HTML も無ければ false（ライブのカード）', () => {
    expect(
      shouldMarkVideoWatch({ ytHold: false, ytKindVideo: 0, urlIsVideoOnly: '', html: '' }),
    ).toBe(false);
  });
});

describe('identitySurfaceCount', () => {
  const card = {
    behavior: { rows: [withText, countOnly] },
    readComments: 9,
    venue: { seatCount: 4 },
  };

  it('identity が無い・card が無い・card がオブジェクトでないときは 0', () => {
    for (const identity of [null, undefined, {}, 'sample_identity', 3]) {
      expect(identitySurfaceCount(identity)).toBe(0);
    }
    expect(identitySurfaceCount({ card: null })).toBe(0);
    expect(identitySurfaceCount({ card: 'sample_card' })).toBe(0);
    expect(identitySurfaceCount({ card: 42 })).toBe(0);
    expect(identitySurfaceCount({ card: {} })).toBe(0);
  });

  it('{ card } でも保存の包み { card: { card } } でも同じ人数を見る', () => {
    // 顔 2・記録 9・会場 4 の最大は記録の 9
    expect(identitySurfaceCount({ card })).toBe(9);
    expect(identitySurfaceCount({ card: { card } })).toBe(9);
  });

  it('顔・記録・会場のうち一番大きい数を返す', () => {
    // 会場が一番多い
    expect(
      identitySurfaceCount({
        card: { behavior: { rows: [withText] }, readComments: 2, venue: { seatCount: 7 } },
      }),
    ).toBe(7);
    // 顔が一番多い（記録は本文の行数 1、会場は seatCount 1）
    expect(
      identitySurfaceCount({
        card: {
          behavior: { rows: [withText, countOnly, avatarOnly] },
          readComments: 1,
          venue: { seatCount: 1 },
        },
      }),
    ).toBe(3);
    // 本文が無くても、名簿の人が書いた件数を返す
    expect(identitySurfaceCount({ card: { card: { behavior: { rows: [countOnly] } } } })).toBe(2);
  });

  it('包みの内側の card がオブジェクトでなければ、外側をカードとして読む', () => {
    expect(
      identitySurfaceCount({
        card: { card: 'sample_card', behavior: { rows: [withText, countOnly] } },
      }),
    ).toBe(3);
  });
});
