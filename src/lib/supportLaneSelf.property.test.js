// 応援の列(りんく段)の「自分」まわりの性質テスト(2026-12-14・テストだけ・動作は変えていない)。
//   - 同じ人が2回並ばない(自分のアイコンと匿名に分かれない)
//   - 入力の順番を入れ替えても、並びと中身が変わらない(入れ替えで変わってよいところ以外)
//   - 2回通しても同じ(呼び出しが重なっても自分が増えない)
//   乱数は固定の種(SEED)を使う。落ちたら同じ種でいつでも同じ入力を作り直せる。
import { describe, it, expect } from 'vitest';
import { appendViewerSelfLaneAggregate } from './viewerSelfLaneAggregate.js';
import { isViewerOwnPostedLaneUid } from './storyUserLaneContaminationGuard.js';
import { RECENT_TEXT_KEEP } from './recentTextRing.js';

const SEED = 20261214;

/** 固定の種から決まった並びを返す乱数(mulberry32)。 @param {number} seed */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @template T @param {ReadonlyArray<T>} arr @param {() => number} r @returns {T[]} */
function shuffle(arr, r) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const http = (/** @type {string} */ u) => /^https?:\/\//i.test(String(u || ''));
const ME = '12345';
const baseOpts = {
  viewerUserId: ME,
  viewerNickname: 'わたし',
  viewerAvatarUrl: 'https://example.com/me.jpg',
  liveId: 'lv1',
  ownPostedCount: 2,
  nowMs: 5000,
  isHttpUrl: http
};

/**
 * @param {string} userId
 * @param {number} at
 * @param {Partial<Record<string, unknown>>} [extra]
 */
const agg = (userId, at, extra = {}) => ({
  userId,
  nickname: '',
  avatarUrl: '',
  avatarObserved: false,
  liveId: 'lv1',
  commentCount: 1,
  giftCount: 0,
  _laneSortAt: at,
  ...extra
});

/** 他人(数値・匿名)と自分の匿名を混ぜた集約を作る。_laneSortAt はすべて別の値。 @param {() => number} r */
function makeLane(r) {
  const others = [];
  const nOthers = 1 + Math.floor(r() * 6);
  for (let i = 0; i < nOthers; i += 1) {
    const anon = r() < 0.5;
    others.push(agg(anon ? `a:Other${i}xyz` : String(900000 + i), 100 + i * 10, { commentCount: 1 + Math.floor(r() * 9) }));
  }
  const mine = [];
  const nMine = Math.floor(r() * 3);
  for (let i = 0; i < nMine; i += 1) {
    mine.push(agg(`a:Mine${i}hash`, 1000 + i * 7, {
      commentCount: 1 + Math.floor(r() * 5),
      giftCount: Math.floor(r() * 2),
      recentTexts: [`自分${i}-1`, `自分${i}-2`]
    }));
  }
  return { others, mine };
}

describe('appendViewerSelfLaneAggregate の性質(固定の種)', () => {
  it('どんな並びでも同じ userId は1回だけ・自分は先頭に1枚', () => {
    const r = rng(SEED);
    for (let round = 0; round < 200; round += 1) {
      const { others, mine } = makeLane(r);
      const input = shuffle([...others, ...mine], r);
      const out = appendViewerSelfLaneAggregate(input, {
        ...baseOpts,
        ownPostedUserIds: new Set(mine.map((a) => a.userId))
      });
      const uids = out.aggregates.map((a) => a.userId);
      expect(new Set(uids).size).toBe(uids.length);
      expect(uids[0]).toBe(ME);
      expect(uids.filter((u) => u === ME)).toHaveLength(1);
      // 自分の匿名はすべて畳まれ、他人は1人も消えない
      for (const m of mine) expect(uids).not.toContain(m.userId);
      expect(uids.slice(1).sort()).toEqual(others.map((a) => a.userId).sort());
    }
  });

  it('自分以外の並びは入力の順番のまま(自分の匿名を抜いただけ)', () => {
    const r = rng(SEED + 1);
    for (let round = 0; round < 100; round += 1) {
      const { others, mine } = makeLane(r);
      const input = shuffle([...others, ...mine], r);
      const mineSet = new Set(mine.map((a) => a.userId));
      const out = appendViewerSelfLaneAggregate(input, { ...baseOpts, ownPostedUserIds: mineSet });
      expect(out.aggregates.slice(1).map((a) => a.userId)).toEqual(
        input.filter((a) => !mineSet.has(a.userId)).map((a) => a.userId)
      );
    }
  });

  it('入力の順番を入れ替えても、自分の1枚(件数・ギフト・直近の発言)は変わらない', () => {
    const r = rng(SEED + 2);
    for (let round = 0; round < 100; round += 1) {
      const { others, mine } = makeLane(r);
      const opts = { ...baseOpts, ownPostedUserIds: new Set(mine.map((a) => a.userId)) };
      const a = appendViewerSelfLaneAggregate(shuffle([...others, ...mine], r), opts).aggregates[0];
      const b = appendViewerSelfLaneAggregate(shuffle([...others, ...mine], r), opts).aggregates[0];
      expect(b).toEqual(a);
    }
  });

  it('2回通しても結果は同じ(自分が2枚にならず、件数も増えない)', () => {
    const r = rng(SEED + 3);
    for (let round = 0; round < 100; round += 1) {
      const { others, mine } = makeLane(r);
      const opts = { ...baseOpts, ownPostedUserIds: new Set(mine.map((a) => a.userId)) };
      const once = appendViewerSelfLaneAggregate(shuffle([...others, ...mine], r), opts);
      const twice = appendViewerSelfLaneAggregate(once.aggregates, opts);
      expect(twice.aggregates).toEqual(once.aggregates);
      expect(twice.viewerUserId).toBe(ME);
    }
  });

  it('入力の配列と中の集約を書き換えない', () => {
    const r = rng(SEED + 4);
    for (let round = 0; round < 50; round += 1) {
      const { others, mine } = makeLane(r);
      const input = shuffle([...others, ...mine], r);
      const before = JSON.parse(JSON.stringify(input));
      appendViewerSelfLaneAggregate(input, { ...baseOpts, ownPostedUserIds: new Set(mine.map((a) => a.userId)) });
      expect(input).toEqual(before);
    }
  });

  it('新しく足す自分の件数は「送った件数」と「畳んだ匿名の件数の合計」の大きい方・ギフトは匿名の合計', () => {
    const mine = [agg('a:MineAhash', 900, { commentCount: 3, giftCount: 1 }), agg('a:MineBhash', 950, { commentCount: 4, giftCount: 2 })];
    const ids = new Set(mine.map((a) => a.userId));
    const few = appendViewerSelfLaneAggregate(mine, { ...baseOpts, ownPostedCount: 2, ownPostedUserIds: ids }).aggregates[0];
    expect(few).toMatchObject({ commentCount: 7, giftCount: 3 });
    const many = appendViewerSelfLaneAggregate(mine, { ...baseOpts, ownPostedCount: 10, ownPostedUserIds: ids }).aggregates[0];
    expect(many).toMatchObject({ commentCount: 10, giftCount: 3 });
  });

  it('畳んだ直近の発言は新しい集約の分から並び、続けて同じ発言は1つ・最大 RECENT_TEXT_KEEP 件', () => {
    const older = agg('a:OldMinehash', 100, { recentTexts: ['古い1', '古い2', '古い3'] });
    const newer = agg('a:NewMinehash', 200, { recentTexts: ['新しい1', '新しい1', '新しい2', '新しい3'] });
    const out = appendViewerSelfLaneAggregate([older, newer], {
      ...baseOpts,
      ownPostedUserIds: ['a:OldMinehash', 'a:NewMinehash']
    }).aggregates[0];
    expect(out.recentTexts).toEqual(['新しい1', '新しい2', '新しい3', '古い1', '古い2']);
    expect(out.recentTexts).toHaveLength(RECENT_TEXT_KEEP);
  });

  it('畳む匿名に直近の発言が無ければ recentTexts を付けない', () => {
    const out = appendViewerSelfLaneAggregate([agg('a:Minehash1', 10)], {
      ...baseOpts,
      ownPostedUserIds: ['a:Minehash1']
    }).aggregates[0];
    expect(out).not.toHaveProperty('recentTexts');
  });

  it('own-posted に自分の数値IDや数値の他人・空・空白が入っていても、畳むのは匿名だけ', () => {
    const lane = [agg('777777', 10), agg('a:Minehash1', 20), agg('a:x', 30)];
    const out = appendViewerSelfLaneAggregate(lane, {
      ...baseOpts,
      ownPostedUserIds: [ME, '777777', '', '   ', ' a:Minehash1 ', 'a:x']
    });
    // 'a:x' は本体1文字なので匿名の形ではない(畳まない)・前後の空白は落として照合する
    expect(out.aggregates.map((a) => a.userId)).toEqual([ME, '777777', 'a:x']);
  });

  it('nowMs が無いときは自分を最前面(MAX_SAFE_INTEGER)にする', () => {
    const out = appendViewerSelfLaneAggregate([], { ...baseOpts, nowMs: 0 });
    expect(out.aggregates[0]._laneSortAt).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('数値IDは5〜14桁だけ(4桁・15桁・前後の空白は)', () => {
    expect(appendViewerSelfLaneAggregate([], { ...baseOpts, viewerUserId: '1234' }).injected).toBe(false);
    expect(appendViewerSelfLaneAggregate([], { ...baseOpts, viewerUserId: '123456789012345' }).injected).toBe(false);
    expect(appendViewerSelfLaneAggregate([], { ...baseOpts, viewerUserId: '12345678901234' }).injected).toBe(true);
    const trimmed = appendViewerSelfLaneAggregate([], { ...baseOpts, viewerUserId: '  12345  ' });
    expect(trimmed.viewerUserId).toBe('12345');
    expect(trimmed.aggregates[0].userId).toBe('12345');
  });

  it('足さないときは入力をそのまま返し、自分の匿名も残す(配列でない入力は空配列)', () => {
    const lane = [agg('a:Minehash1', 20)];
    const out = appendViewerSelfLaneAggregate(lane, { ...baseOpts, ownPostedCount: 0, ownPostedUserIds: ['a:Minehash1'] });
    expect(out.aggregates).toBe(lane);
    expect(out.viewerUserId).toBe('');
    expect(appendViewerSelfLaneAggregate(null, { ...baseOpts, ownPostedCount: 0 }).aggregates).toEqual([]);
  });

  it('既にある自分の集約は呼び名を新しいものにし、無ければ前の呼び名を残す', () => {
    const existing = agg(ME, 10, { nickname: '前の名前', avatarUrl: 'https://example.com/old.jpg' });
    const renamed = appendViewerSelfLaneAggregate([existing], baseOpts).aggregates[0];
    expect(renamed).toMatchObject({ nickname: 'わたし', avatarUrl: 'https://example.com/old.jpg', avatarObserved: true });
    const kept = appendViewerSelfLaneAggregate([existing], { ...baseOpts, viewerNickname: '  ' }).aggregates[0];
    expect(kept.nickname).toBe('前の名前');
  });
});

describe('isViewerOwnPostedLaneUid の性質(固定の種)', () => {
  const VIEWER = '4046119';
  const LIVE = 'lv352008242';
  const base = { candidateUserId: VIEWER, viewerUserId: VIEWER, broadcasterUserId: '99999', inOwnPostedSet: false, liveId: LIVE };
  /** @param {Record<string, unknown>} extra */
  const row = (extra) => ({ liveId: LIVE, userId: VIEWER, text: 'こんばんは', ...extra });

  it('行の順番を入れ替えても答えは同じ', () => {
    const r = rng(SEED + 10);
    const kinds = [
      () => row({}),
      () => row({ vpos: 100 }),
      () => row({ accountStatus: 0 }),
      () => row({ vpos: 100, is184: true }),
      () => row({ vpos: 100, liveId: 'lv1' }),
      () => row({ vpos: 100, text: ' ' }),
      () => row({ vpos: 100, userId: '777' })
    ];
    for (let round = 0; round < 200; round += 1) {
      const n = 1 + Math.floor(r() * 5);
      const rows = Array.from({ length: n }, () => kinds[Math.floor(r() * kinds.length)]());
      const a = isViewerOwnPostedLaneUid({ ...base, rows });
      const b = isViewerOwnPostedLaneUid({ ...base, rows: shuffle(rows, r) });
      expect(b).toBe(a);
    }
  });

  it('vpos / accountStatus は数のときだけ通信の印(文字列・NaN・無限は印にならない)', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ vpos: '100' })] })).toBe(false);
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ vpos: Number.NaN })] })).toBe(false);
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ accountStatus: Infinity })] })).toBe(false);
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ vpos: 0 })] })).toBe(true);
  });

  it('配信の番号は大文字・lv 無し・行の lvId でも同じ配信として数える', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, liveId: 'LV352008242', rows: [row({ vpos: 1 })] })).toBe(true);
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ vpos: 1, liveId: '352008242' })] })).toBe(true);
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [{ lvId: LIVE, userId: VIEWER, text: 'x', vpos: 1 }] })).toBe(true);
  });

  it('配信の番号が無い・行が配列でないときは本人扱いしない', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, liveId: '', rows: [row({ vpos: 1 })] })).toBe(false);
    expect(isViewerOwnPostedLaneUid({ ...base, rows: /** @type {any} */ ({ length: 1, 0: row({ vpos: 1 }) }) })).toBe(false);
    expect(isViewerOwnPostedLaneUid({ ...base, rows: null })).toBe(false);
  });

  it('送信記録に入っていれば、配信者でも視聴者と違っても本人扱い(送信記録が最優先)', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, inOwnPostedSet: true, broadcasterUserId: VIEWER })).toBe(true);
    expect(isViewerOwnPostedLaneUid({ ...base, inOwnPostedSet: true, candidateUserId: 'a:Minehash1' })).toBe(true);
  });

  it('UID の前後の空白は落として比べる・視聴者が分からないときは本人扱いしない', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, candidateUserId: ` ${VIEWER} `, rows: [row({ vpos: 1 })] })).toBe(true);
    expect(isViewerOwnPostedLaneUid({ ...base, viewerUserId: '', candidateUserId: '', rows: [row({ vpos: 1, userId: '' })] })).toBe(false);
  });
});
