import { describe, it, expect } from 'vitest';
import { tcVodListUrl, readTcVodListPage, createTcVodCommentWalk, mergeTcVodRows, TC_VOD_WALK_PAGE } from './tcVodCommentWalk.js';

const person = (n) => ({ id: `u${n}`, name: `ユーザー${n}`, screenName: `u${n}`, profileImage: '' });
/** ツイキャスの一覧の1行(ソケットと同じ形) */
const row = (id, n = id % 7) => ({ type: 'comment', id, message: `こんにちは${id}`, createdAt: 1_700_000_000_000 + id * 1000, author: person(n), isAnonymous: false });

describe('tcVodListUrl(ページ自身と同じ一覧の口)', () => {
  it('c=list・n=24・f=飛ばす数。大文字や不正な値は空', () => {
    const u = tcVodListUrl('C:Yuucho311', '843584323', 48, 5);
    expect(u).toBe('https://twitcasting.tv/c:yuucho311/userajax.php?c=list&m=843584323&n=24&f=48&k=0&format=json&__n=5');
    expect(tcVodListUrl('a b', '1', 0)).toBe('');
    expect(tcVodListUrl('abc', 'x', 0)).toBe('');
    expect(tcVodListUrl('abc', '1', -1)).toBe('');
  });
});

describe('readTcVodListPage', () => {
  it('コメントだけ残し、伏せられた行(filtered_comment)・お知らせ・本文なしは捨てる。raw は返った件数', () => {
    const json = { comments: [row(1), { type: 'filtered_comment', id: 2 }, { ...row(3), message: '  ' }, { type: 'gift', id: 4 }, row(5)] };
    const r = readTcVodListPage(json);
    expect(r.raw).toBe(5);
    expect(r.rows.map((x) => x.id)).toEqual([1, 5]);
  });
  it('形が違えば空', () => {
    expect(readTcVodListPage(null)).toEqual({ raw: 0, rows: [] });
    expect(readTcVodListPage({ comments: 'x' })).toEqual({ raw: 0, rows: [] });
  });
});

describe('createTcVodCommentWalk', () => {
  /** 新しい方から数えて f 番目から最大 24 件を、古い順に返す一覧(全 total 件・cap 件までしか見せない) */
  const server = (total, cap = 1000) => {
    const calls = [];
    const fetchJson = async (url) => {
      calls.push(url);
      const f = Number(new URL(url).searchParams.get('f'));
      const visible = Math.min(total, cap);
      const n = Math.max(0, Math.min(TC_VOD_WALK_PAGE, visible - f));
      // 新しい方から f 件目から n 件(id は 古い=小さい)
      const out = [];
      for (let k = n - 1; k >= 0; k -= 1) out.push(row(total - f - k));
      return { comments: out };
    };
    return { calls, fetchJson };
  };
  const walker = (total, extra = {}) => {
    const s = server(total, extra.cap);
    const w = createTcVodCommentWalk({ fetchJson: s.fetchJson, sleep: async () => {}, now: () => 1000, ...extra });
    return { ...s, w };
  };

  it('公式の一覧と同じ口を f=0,24,48… の順にたどり、最後(空か24未満)で止まる', async () => {
    const { w, calls } = walker(60);
    await w.ensure('c:yuucho311', '1');
    expect(calls.map((u) => new URL(u).searchParams.get('f'))).toEqual(['0', '24', '48']);
    const rows = w.rows('c:yuucho311', '1');
    expect(rows.length).toBe(60);
    expect(rows[0].id).toBe(60); // 新しいものが先頭
    expect(w.state('c:yuucho311', '1')).toBe('done');
  });
  it('ちょうど24の倍数なら、空のページで止まる', async () => {
    const { w, calls } = walker(48);
    await w.ensure('abc', '9');
    expect(calls.length).toBe(3);
    expect(w.rows('abc', '9').length).toBe(48);
  });
  it('ツイキャスが見せる約1,000件までで止まり、回数の上限も守る', async () => {
    const { w, calls } = walker(7666, { cap: 1008 });
    await w.ensure('abc', '9');
    expect(w.rows('abc', '9').length).toBe(1008);
    expect(calls.length).toBeLessThanOrEqual(45);
  });
  it('コメントが無い録画(ログインが要るなど)は 1 回読んで終わり、何も入れない', async () => {
    const { w, calls } = walker(0);
    await w.ensure('abc', '9');
    expect(calls.length).toBe(1);
    expect(w.rows('abc', '9')).toEqual([]);
    expect(w.state('abc', '9')).toBe('done');
  });
  it('同じ録画は1回しかたどらない(読んでいる最中・読み終えたあとの ensure は何もしない)', async () => {
    const { w, calls } = walker(30);
    const p = w.ensure('abc', '9');
    expect(w.ensure('abc', '9')).toBeNull();
    await p;
    const n = calls.length;
    expect(w.ensure('abc', '9')).toBeNull();
    expect(calls.length).toBe(n);
  });
  it('1ページごとに onProgress を呼び、間(sleep)をあける', async () => {
    const sleeps = [];
    let progress = 0;
    const s = server(50);
    const w = createTcVodCommentWalk({ fetchJson: s.fetchJson, sleep: async (ms) => { sleeps.push(ms); }, onProgress: () => { progress += 1; } });
    await w.ensure('abc', '9');
    expect(progress).toBe(3);
    expect(sleeps.length).toBe(2);
    expect(sleeps.every((ms) => ms >= 200)).toBe(true);
  });
  it('読み損ねたら failed。ここまでの分は残し、1分あけるまで再試行しない', async () => {
    let t = 0;
    let n = 0;
    const w = createTcVodCommentWalk({
      now: () => t,
      sleep: async () => {},
      fetchJson: async (url) => {
        n += 1;
        if (n === 2) throw new Error('tc_vod_list_500');
        return { comments: Array.from({ length: 24 }, (_, k) => row(1000 + Number(new URL(url).searchParams.get('f')) + k)) };
      },
    });
    await w.ensure('abc', '9');
    expect(w.state('abc', '9')).toBe('failed');
    expect(w.rows('abc', '9').length).toBe(24);
    t = 30_000;
    expect(w.ensure('abc', '9')).toBeNull();
    t = 61_000;
    expect(w.ensure('abc', '9')).not.toBeNull();
  });
  it('配信者の名前が不正なら読まない', () => {
    const { w, calls } = walker(10);
    expect(w.ensure('bad name!', '9')).toBeNull();
    expect(w.ensure('abc', 'x')).toBeNull();
    expect(calls.length).toBe(0);
  });
});

describe('mergeTcVodRows', () => {
  it('読めた分が無ければ DOM の一覧のまま', () => {
    const dom = [row(3), row(2)];
    expect(mergeTcVodRows([], dom)).toBe(dom);
  });
  it('重なる id は1つにし、DOM にだけある新しい行は足す。新しい順', () => {
    const merged = mergeTcVodRows([row(5), row(4), row(3)], [row(7), { ...row(5), id: '5' }, { ...row(1), id: '' }]);
    expect(merged.map((r) => Number(r.id))).toEqual([7, 5, 4, 3]);
  });
});
