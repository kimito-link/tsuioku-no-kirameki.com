import { describe, expect, it } from 'vitest';
import { mergeTailRowsIntoDisplay } from './mergeTailRowsIntoDisplay.js';

const LV = 'lv888888888';
const T0 = 1_800_000_000_000;

/** csummary.recent 由来の薄い行(commentNo/text/capturedAt のみ・id は合成) */
const thin = (n) => ({ id: `nls_tail_${LV}_${n - 1}`, liveId: LV, commentNo: String(n), text: `mock body ${n}`, capturedAt: T0 + n * 1000 });
/** ctail 由来の豊かな行 */
const rich = (n) => ({ id: `c-${n}`, liveId: LV, commentNo: String(n), text: `mock body ${n}`, userId: `u${n}`, nickname: `nick${n}`, avatarUrl: `https://example.com/${n}.jpg`, capturedAt: T0 + n * 1000 });

describe('mergeTailRowsIntoDisplay', () => {
  it('★summary 25 行 + tail 25 行(同じコメント)は 25 行になる(e2e の 25→50 の再現)', () => {
    const base = Array.from({ length: 25 }, (_, i) => thin(i + 1));
    const tail = Array.from({ length: 25 }, (_, i) => rich(i + 1));
    expect(mergeTailRowsIntoDisplay(base, tail, { liveId: LV })).toHaveLength(25);
  });

  it('★重複は捨てずに統合する: 薄い summary 行に tail の userId・ニックネーム・アイコンを補う', () => {
    const out = mergeTailRowsIntoDisplay([thin(1)], [rich(1)], { liveId: LV });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ commentNo: '1', userId: 'u1', nickname: 'nick1', avatarUrl: 'https://example.com/1.jpg' });
  });

  it('commentNo が無い行も、同じ人・同じ文言・近い時刻なら畳む(既存 storedCommentDedupeKey と同じ規則)', () => {
    const a = { liveId: LV, userId: 'u1', text: 'こんにちは', capturedAt: T0 };
    const b = { liveId: LV, userId: 'u1', text: 'こんにちは', capturedAt: T0 + 30_000 };
    expect(mergeTailRowsIntoDisplay([a], [b], { liveId: LV })).toHaveLength(1);
  });

  it('★重ならない行は両方残る(順序は base → 新規 tail)', () => {
    const base = [thin(1), thin(2)];
    const tail = [rich(2), rich(3), rich(4)];
    const out = mergeTailRowsIntoDisplay(base, tail, { liveId: LV });
    expect(out.map((r) => r.commentNo)).toEqual(['1', '2', '3', '4']);
  });

  it('★別バケット(10分以上あと)の同じ文言は別の発言として残す', () => {
    const a = { liveId: LV, userId: 'u1', text: '草', capturedAt: T0 };
    const b = { liveId: LV, userId: 'u1', text: '草', capturedAt: T0 + 11 * 60 * 1000 };
    expect(mergeTailRowsIntoDisplay([a], [b], { liveId: LV })).toHaveLength(2);
  });

  it('tail に liveId が無い行(書き出し側の生の行)でも、opts.liveId で base と同じキーになる', () => {
    const a = { liveId: LV, userId: 'u1', text: 'やあ', capturedAt: T0 };
    const b = { userId: 'u1', text: 'やあ', capturedAt: T0 + 1000 };
    expect(mergeTailRowsIntoDisplay([a], [b], { liveId: LV })).toHaveLength(1);
  });

  it('引数の配列は変更しない(新しい配列を返す)', () => {
    const base = [thin(1)];
    const tail = [rich(1), rich(2)];
    const baseCopy = JSON.stringify(base);
    const tailCopy = JSON.stringify(tail);
    const out = mergeTailRowsIntoDisplay(base, tail, { liveId: LV });
    expect(JSON.stringify(base)).toBe(baseCopy);
    expect(JSON.stringify(tail)).toBe(tailCopy);
    expect(out).not.toBe(base);
  });

  it('tail が空なら base をそのまま返す・base が空なら tail を返す', () => {
    const base = [thin(1)];
    expect(mergeTailRowsIntoDisplay(base, [], { liveId: LV })).toBe(base);
    const tail = [rich(1)];
    expect(mergeTailRowsIntoDisplay([], tail, { liveId: LV })).toEqual(tail);
  });

  it('壊れた入力でも落ちない(配列でない・null の要素)', () => {
    expect(() => mergeTailRowsIntoDisplay(/** @type {any} */ (null), /** @type {any} */ (undefined))).not.toThrow();
    expect(mergeTailRowsIntoDisplay(/** @type {any} */ (null), [rich(1)], { liveId: LV })).toHaveLength(1);
    expect(() => mergeTailRowsIntoDisplay([thin(1)], /** @type {any} */ ([null, 3, rich(2)]), { liveId: LV })).not.toThrow();
  });

  it('★大きい base(2万件)でも、キーを作る行数は tail に比例して小さい(毎回 O(N) にしない)', () => {
    const touched = new Set();
    const base = Array.from({ length: 20_000 }, (_, i) => ({ liveId: LV, get commentNo() { touched.add(i); return String(i + 1); }, text: `t${i + 1}`, capturedAt: T0 + i }));
    const tail = Array.from({ length: 300 }, (_, i) => ({ liveId: LV, commentNo: String(19_800 + i + 1), text: `t${19_800 + i + 1}`, capturedAt: T0 + i }));
    const out = mergeTailRowsIntoDisplay(base, tail, { liveId: LV });
    expect(touched.size).toBeLessThanOrEqual(300 * 2 + 64);
    // 末尾 200 件(19,801〜20,000)は tail と重なるので畳まれ、tail の残り100件だけ増える
    expect(out).toHaveLength(20_000 + 100);
  });

  it('★重なりが base の末尾にあれば大きい base でも畳める(畳み込み直後の想定)', () => {
    const base = Array.from({ length: 5000 }, (_, i) => ({ liveId: LV, commentNo: String(i + 1), text: `t${i + 1}`, capturedAt: T0 + i }));
    const tail = [base[4998], base[4999], { liveId: LV, commentNo: '5001', text: 't5001', capturedAt: T0 + 5001 }];
    const out = mergeTailRowsIntoDisplay(base, tail.map((r) => ({ ...r })), { liveId: LV });
    expect(out).toHaveLength(5001);
  });
});

describe('mergeTailRowsIntoDisplay: vpos のある写しと無い写し(番号の無い行)', () => {
  const row = (/** @type {Record<string, unknown>} */ over) => ({ liveId: LV, userId: 'a:abcdefgh', text: '888', capturedAt: T0, ...over });

  it('同じ発言なら、どちらが先でも1件。vpos は残る', () => {
    for (const [a, b] of [[row({}), row({ vpos: 100, capturedAt: T0 + 1000 })], [row({ vpos: 100 }), row({ capturedAt: T0 + 1000 })]]) {
      const out = mergeTailRowsIntoDisplay([a], [b], { liveId: LV });
      expect(out).toHaveLength(1);
      expect(out[0].vpos).toBe(100);
    }
  });

  it('vpos の無い1件に、vpos の違う連投を全部まとめない', () => {
    const out = mergeTailRowsIntoDisplay([row({})], [row({ vpos: 100, capturedAt: T0 + 1000 }), row({ vpos: 300, capturedAt: T0 + 3000 })], { liveId: LV });
    expect(out.map((r) => r.vpos)).toEqual([100, 300]);
  });
});

describe('mergeTailRowsIntoDisplay: 変わらないなら同じ物を返す(v0.1.2023)', () => {
  const base = () => [
    { id: 'a', liveId: 'lv1', commentNo: '1', text: 'one', userId: 'u1', nickname: 'n1', avatarUrl: 'https://x/1.png', capturedAt: 1 },
    { id: 'b', liveId: 'lv1', commentNo: '2', text: 'two', userId: 'u2', nickname: 'n2', avatarUrl: '', capturedAt: 2 },
    { id: 'c', liveId: 'lv1', commentNo: '3', text: 'three', userId: null, capturedAt: 3 }
  ];
  it('テールが本体と同じ中身(別の物)なら base そのものを返す', () => {
    const b = base();
    const tail = b.slice(1).map((r) => ({ ...r }));
    expect(mergeTailRowsIntoDisplay(b, tail, { liveId: 'lv1' })).toBe(b);
  });
  it('1行だけ補われるなら、その行だけ新しく、他の行は元の物のまま', () => {
    const b = base();
    const tail = [{ ...b[1] }, { ...b[2], userId: 'u3', nickname: 'n3' }];
    const out = mergeTailRowsIntoDisplay(b, tail, { liveId: 'lv1' });
    expect(out).not.toBe(b);
    expect(out[0]).toBe(b[0]);
    expect(out[1]).toBe(b[1]);
    expect(out[2]).toEqual({ ...b[2], userId: 'u3', nickname: 'n3' });
    expect(b[2].userId).toBe(null);
  });
  it('新しい行が足されるなら新しい配列', () => {
    const b = base();
    const out = mergeTailRowsIntoDisplay(b, [{ id: 'd', liveId: 'lv1', commentNo: '4', text: 'four', userId: 'u4', capturedAt: 4 }], { liveId: 'lv1' });
    expect(out).not.toBe(b);
    expect(out.length).toBe(4);
  });
  it('統合で項目が増えるとき(userId の無い行に null が付く)は変わった扱い', () => {
    const b = [{ id: 'a', liveId: 'lv1', commentNo: '1', text: 'one', capturedAt: 1 }];
    const out = mergeTailRowsIntoDisplay(b, [{ ...b[0] }], { liveId: 'lv1' });
    expect(out).not.toBe(b);
    expect(out[0]).toEqual({ ...b[0], userId: null });
  });
});

describe('mergeTailRowsIntoDisplay: 10分の区切りをまたいだ同じ発言(2026-12-13)', () => {
  const EDGE = Math.ceil(T0 / 600_000) * 600_000 + 600_000;
  it('★本体の行と tail の写しが区切りの両側に落ちても1行に畳む(一覧に2回出さない)', () => {
    const a = { liveId: LV, userId: 'u1', text: 'こんにちは', capturedAt: EDGE - 1000 };
    const b = { userId: 'u1', text: 'こんにちは', nickname: 'nick1', capturedAt: EDGE + 1000 };
    const out = mergeTailRowsIntoDisplay([a], [b], { liveId: LV });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ capturedAt: EDGE - 1000, nickname: 'nick1' });
  });

  it('区切りをまたいでも10分以上離れていれば別の発言として残す', () => {
    const a = { liveId: LV, userId: 'u1', text: '草', capturedAt: EDGE - 9 * 60_000 };
    const b = { liveId: LV, userId: 'u1', text: '草', capturedAt: EDGE + 2 * 60_000 };
    expect(mergeTailRowsIntoDisplay([a], [b], { liveId: LV })).toHaveLength(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 性質テスト(2026-12-14): テールを足しても「行が消えない・二重にならない・同じ物を返す」ことを乱数でまとめて確かめる。
//   重なりは本体の末尾にしか起きない前提(このファイルの冒頭)なので、本体は見る範囲(tail*2+64 件)に収まる長さで作る。
// ─────────────────────────────────────────────────────────────────────────────

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 本体(番号 1..n の薄い行)と、末尾と重なるテール(重なり分は豊かな行・続きは新しい番号)を作る。
 * テールの中では番号が重ならない(テール同士の重複はこの関数の対象外=冒頭の規則)。
 */
function randomBaseAndTail(seed) {
  const rnd = seededRandom(seed);
  const n = 5 + Math.floor(rnd() * 40);
  const overlap = Math.floor(rnd() * Math.min(n, 20));
  const fresh = Math.floor(rnd() * 20);
  const base = Array.from({ length: n }, (_, i) => thin(i + 1));
  const tail = [];
  for (let k = n - overlap + 1; k <= n; k += 1) tail.push(rnd() < 0.5 ? rich(k) : thin(k));
  for (let k = n + 1; k <= n + fresh; k += 1) tail.push(rich(k));
  return { base, tail };
}

const PROP_SEEDS = Array.from({ length: 40 }, (_, i) => 500 + i * 13);

describe('mergeTailRowsIntoDisplay の性質(乱数の本体とテールで確かめる)', () => {
  it('★同じテールをもう一度足しても変わらない(2回目は1回目の配列そのものを返す)', () => {
    for (const seed of PROP_SEEDS) {
      const { base, tail } = randomBaseAndTail(seed);
      const once = mergeTailRowsIntoDisplay(base, tail, { liveId: LV });
      const twice = mergeTailRowsIntoDisplay(once, tail, { liveId: LV });
      expect(twice, `seed=${seed}`).toBe(once);
    }
  });

  it('★本体とテールのどの番号も、結果にちょうど1回ずつ出る(消えない・二重にならない)', () => {
    for (const seed of PROP_SEEDS) {
      const { base, tail } = randomBaseAndTail(seed);
      const out = mergeTailRowsIntoDisplay(base, tail, { liveId: LV });
      const want = [...new Set([...base, ...tail].map((r) => Number(r.commentNo)))].sort((a, b) => a - b);
      expect(out.map((r) => Number(r.commentNo)), `seed=${seed}`).toEqual(want);
    }
  });

  it('★本体の行は並びも中身も保ったまま先頭に残り、補われるのは ID・名前・アイコンだけ', () => {
    for (const seed of PROP_SEEDS) {
      const { base, tail } = randomBaseAndTail(seed);
      const out = mergeTailRowsIntoDisplay(base, tail, { liveId: LV });
      base.forEach((b, i) => {
        expect(out[i], `seed=${seed} i=${i}`).toMatchObject({ id: b.id, commentNo: b.commentNo, text: b.text, capturedAt: b.capturedAt });
      });
    }
  });

  it('テールを2回に分けて足しても、1回でまとめて足したのと同じ行になる', () => {
    for (const seed of PROP_SEEDS) {
      const { base, tail } = randomBaseAndTail(seed);
      const cut = Math.floor(seededRandom(seed + 1)() * (tail.length + 1));
      const together = mergeTailRowsIntoDisplay(base, tail, { liveId: LV });
      const stepwise = mergeTailRowsIntoDisplay(
        mergeTailRowsIntoDisplay(base, tail.slice(0, cut), { liveId: LV }),
        tail.slice(cut),
        { liveId: LV }
      );
      expect(stepwise, `seed=${seed} cut=${cut}`).toEqual(together);
    }
  });

  it('番号の無いテール行も、同じテールを2回足して二重にならない(同じ人・同じ文言・近い時刻)', () => {
    const noNo = (n, uid) => ({ id: `t-${n}`, liveId: LV, commentNo: '', userId: uid, text: `free ${n}`, capturedAt: T0 + n * 1000 });
    const base = [noNo(1, 'u1'), noNo(2, 'u2')];
    const tail = [noNo(2, 'u2'), noNo(3, 'u3')];
    const once = mergeTailRowsIntoDisplay(base, tail, { liveId: LV });
    expect(once.map((r) => r.text)).toEqual(['free 1', 'free 2', 'free 3']);
    expect(mergeTailRowsIntoDisplay(once, tail, { liveId: LV })).toBe(once);
  });

  it('テール内に同じ番号の画面の行と印付きの通信の行(ndgrUpgrade)が両方あっても1行に畳み、印を残さない', () => {
    const base = [
      { id: 'c1', liveId: LV, commentNo: '1', text: 'one', userId: 'u1', capturedAt: T0 + 1000 }
    ];
    const dom4 = { id: 'c4', liveId: LV, commentNo: '4', text: 'abc', userId: 'u4', nickname: '画面名', capturedAt: T0 + 4000 };
    const up4 = { id: 'c4u', liveId: LV, commentNo: '4', text: 'abc😀', userId: 'u4', vpos: 400, arrivalCapture: 'ndgr', ndgrUpgrade: true, capturedAt: T0 + 3900 };
    const out = mergeTailRowsIntoDisplay(base, [dom4, up4], { liveId: LV });
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ id: 'c4', commentNo: '4', text: 'abc😀', nickname: '画面名', vpos: 400 });
    expect(out.some((r) => r.ndgrUpgrade === true)).toBe(false);
  });

  it('本体が空でもテール内の ndgrUpgrade を畳み、印を残さない', () => {
    const dom4 = { id: 'c4', liveId: LV, commentNo: '4', text: 'abc', userId: 'u4', nickname: '画面名', capturedAt: T0 + 4000 };
    const up4 = { id: 'c4u', liveId: LV, commentNo: '4', text: 'abc😀', userId: 'u4', vpos: 400, arrivalCapture: 'ndgr', ndgrUpgrade: true, capturedAt: T0 + 3900 };
    const out = mergeTailRowsIntoDisplay([], [dom4, up4], { liveId: LV });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'c4', commentNo: '4', text: 'abc😀', nickname: '画面名', vpos: 400 });
    expect(out.some((r) => r.ndgrUpgrade === true)).toBe(false);
  });

  it('画面の行が見つからない孤立した ndgrUpgrade 行は印を外して1行として残す', () => {
    const base = [
      { id: 'c1', liveId: LV, commentNo: '1', text: 'one', userId: 'u1', capturedAt: T0 + 1000 }
    ];
    const orphan = { id: 'c9u', liveId: LV, commentNo: '9', text: '孤立😀', userId: 'u9', vpos: 900, arrivalCapture: 'ndgr', ndgrUpgrade: true, capturedAt: T0 + 9000 };
    const out = mergeTailRowsIntoDisplay(base, [orphan], { liveId: LV });
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ id: 'c9u', commentNo: '9', text: '孤立😀', vpos: 900 });
    expect(out[1].ndgrUpgrade).toBeUndefined();
  });
});
