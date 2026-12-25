import { describe, expect, it } from 'vitest';
import { normalizeStoredCommentEntries, createStoredCommentEntriesFolder } from './storedCommentEntriesNormalize.js';
import { DEDUPE_TIME_BUCKET_MS } from './storedCommentDedupeKey.js';

/**
 * characterization test（元の挙動を固定）。
 * popup-entry.js から Track A で切り出した normalizeStoredCommentEntries の
 * 入出力を、切り出し前と同じであることを固定する。
 *
 * dedupe キーは storedCommentDedupeKey が正本。数字 commentNo は `no:<num>` で
 * 一意に決まるので、テストは主に数字 commentNo を使って決定的に組む。
 */

const row = (e) => ({ commentNo: '', liveId: 'lv1', userId: '', text: '', ...e });

describe('normalizeStoredCommentEntries（切り出し前と同じ）', () => {
  it('配列でなければ next=[]・changed=false', () => {
    expect(normalizeStoredCommentEntries(/** @type {any} */ (null))).toEqual({
      next: [],
      changed: false
    });
  });

  it('要素1件以下はそのまま返す（同一参照・changed=false）', () => {
    const one = [row({ commentNo: '1', text: 'あ' })];
    const r = normalizeStoredCommentEntries(one);
    expect(r.next).toBe(one);
    expect(r.changed).toBe(false);
  });

  it('異なる数字 commentNo は重複しない（全件残る・changed=false）', () => {
    const list = [
      row({ commentNo: '1', text: 'あ' }),
      row({ commentNo: '2', text: 'い' }),
      row({ commentNo: '3', text: 'う' })
    ];
    const r = normalizeStoredCommentEntries(list);
    expect(r.next).toHaveLength(3);
    expect(r.changed).toBe(false);
  });

  it('同じ数字 commentNo は 1 行にマージ（changed=true・件数が減る）', () => {
    const list = [
      row({ commentNo: '10', text: 'やあ', userId: '111' }),
      row({ commentNo: '10', text: 'やあ', userId: '111' })
    ];
    const r = normalizeStoredCommentEntries(list);
    expect(r.next).toHaveLength(1);
    expect(r.changed).toBe(true);
  });

  it('マージ後も最初の出現位置に残る（順序保存）', () => {
    const list = [
      row({ commentNo: '1', text: 'first' }),
      row({ commentNo: '2', text: 'dup-a', userId: '1' }),
      row({ commentNo: '3', text: 'last' }),
      row({ commentNo: '2', text: 'dup-a', userId: '1' })
    ];
    const r = normalizeStoredCommentEntries(list);
    expect(r.next.map((e) => e.commentNo)).toEqual(['1', '2', '3']);
    expect(r.changed).toBe(true);
  });

  it('数字でない commentNo は text/uid/時刻バケットで判定（同一なら統合）', () => {
    // commentNo が空 → t:<liveId>|<uid>|<text>|<bucket> キー。
    const list = [
      row({ commentNo: '', liveId: 'lvX', userId: 'u1', text: 'こんばんは', capturedAt: 1000 }),
      row({ commentNo: '', liveId: 'lvX', userId: 'u1', text: 'こんばんは', capturedAt: 1000 })
    ];
    const r = normalizeStoredCommentEntries(list);
    expect(r.next).toHaveLength(1);
    expect(r.changed).toBe(true);
  });
});

/**
 * ★実害(2026-12-13): 番号の無いコメントの写し(数秒ずれ)が10分の区切りの両側に落ちると、
 *   一覧に2回出て、その人の件数(人の一覧・順位)も1つ多くなっていた。
 */
describe('10分の区切りをまたいだ同じ発言', () => {
  const EDGE = Math.ceil(1_800_000_000_000 / DEDUPE_TIME_BUCKET_MS) * DEDUPE_TIME_BUCKET_MS;
  const say = (/** @type {number} */ at, extra = {}) => row({ userId: 'u1', text: 'わこつ', capturedAt: at, ...extra });

  it('★区切りの1秒前と1秒後の写しは1行に畳む(区切りの内側の2秒差と同じ扱い)', () => {
    const inside = normalizeStoredCommentEntries([say(EDGE - 5000), say(EDGE - 3000)]);
    const across = normalizeStoredCommentEntries([say(EDGE - 1000), say(EDGE + 1000, { nickname: 'なまえ' })]);
    expect(inside.next).toHaveLength(1);
    expect(across.next).toHaveLength(1);
    expect(across.changed).toBe(true);
    // 捨てずに統合する(あとから来た写しの名前を補う)・時刻は先の行のまま
    expect(across.next[0]).toMatchObject({ capturedAt: EDGE - 1000, nickname: 'なまえ' });
  });

  it('区切りをまたいでも10分以上離れた同じ文言は別の発言として残す', () => {
    const r = normalizeStoredCommentEntries([say(EDGE - 6 * 60_000), say(EDGE + 5 * 60_000)]);
    expect(r.next).toHaveLength(2);
  });

  it('別の人の同じ文言は区切りをまたいでも畳まない', () => {
    const r = normalizeStoredCommentEntries([say(EDGE - 1000), say(EDGE + 1000, { userId: 'u2' })]);
    expect(r.next).toHaveLength(2);
  });

  it('分けて渡す版(createStoredCommentEntriesFolder)も全件版と同じ結果', () => {
    const rows = [say(EDGE - 1000), row({ commentNo: '5', text: 'x' }), say(EDGE + 1000), say(EDGE + 20 * 60_000)];
    const whole = normalizeStoredCommentEntries(rows);
    const folder = createStoredCommentEntriesFolder();
    folder.add(rows.slice(0, 2));
    const parts = folder.add(rows.slice(2));
    expect(parts.next).toEqual(whole.next);
    expect(parts.changed).toBe(whole.changed);
    expect(whole.next).toHaveLength(3);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 性質テスト(2026-12-14): 記録が「消えない・二重にならない」ことを、乱数で作った行でまとめて確かめる。
//   乱数は種つき(毎回同じ行)なので、落ちたら同じ種で再現できる。動作は変えていない(今の正しい挙動を固定するだけ)。
// ─────────────────────────────────────────────────────────────────────────────

/** 種つきの乱数(mulberry32)。 */
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROP_LV = 'lv900';
/** 10分の区切りちょうどの時刻(この前後15分に行をばらまく=区切りを2〜3回またぐ)。 */
const PROP_EDGE = DEDUPE_TIME_BUCKET_MS * 3_000_000;
const ARRIVAL_TEXT = '放送者のサポーターが1人来場しました';

/**
 * 番号つき・番号なし・来場が混ざった、重複だらけの行を作る。
 * @param {number} seed
 * @param {number} n
 */
function randomStoredRows(seed, n) {
  const rnd = seededRandom(seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  /** @type {Record<string, unknown>[]} */
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const kind = rnd();
    if (kind < 0.1) {
      // 来場(同じ文面が何度も本物として来る)。時刻は少ない候補から選ぶ=同じ時刻の二重も混ぜる。
      rows.push({ id: `a${i}`, liveId: PROP_LV, commentNo: '', userId: '', text: ARRIVAL_TEXT, capturedAt: PROP_EDGE + pick([0, 1000, 2000]) });
      continue;
    }
    /** @type {Record<string, unknown>} */
    const r = {
      id: `r${i}`,
      liveId: PROP_LV,
      commentNo: kind < 0.5 ? String(1 + Math.floor(rnd() * 15)) : '',
      userId: pick(['', 'u1', 'u2', 'u3']),
      text: pick(['草', 'こんにちは', '888', 'わこつ']),
      capturedAt: PROP_EDGE + Math.floor((rnd() - 0.5) * 30 * 60 * 1000)
    };
    if (rnd() < 0.3) r.nickname = pick(['あ', 'い']);
    if (rnd() < 0.2) r.avatarObserved = true;
    if (rnd() < 0.1) r.selfPosted = true;
    rows.push(r);
  }
  return rows;
}

/** 行をそのまま凍らせる(関数が引数を書き換えたら投げる)。 */
function deepFreezeRows(rows) {
  for (const r of rows) Object.freeze(r);
  return Object.freeze(rows);
}

const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7);

describe('normalizeStoredCommentEntries の性質(乱数の行で確かめる)', () => {
  it('★2回かけても1回と同じ(畳んだ結果をもう一度畳んでも行は減らず・changed=false)', () => {
    for (const seed of SEEDS) {
      const once = normalizeStoredCommentEntries(randomStoredRows(seed, 80));
      const twice = normalizeStoredCommentEntries(once.next);
      expect(twice.next, `seed=${seed}`).toEqual(once.next);
      expect(twice.changed, `seed=${seed}`).toBe(false);
    }
  });

  it('★番号つきのコメントは、どの番号もちょうど1行だけ残る(消えない・二重にならない)', () => {
    for (const seed of SEEDS) {
      const input = randomStoredRows(seed, 80);
      const want = [...new Set(input.map((r) => String(r.commentNo)).filter((no) => /^\d+$/.test(no)))].sort();
      const got = normalizeStoredCommentEntries(input).next.map((r) => String(r.commentNo)).filter((no) => /^\d+$/.test(no));
      expect(got.slice().sort(), `seed=${seed}`).toEqual(want);
    }
  });

  it('★番号なしの行も消えない: どの入力行にも、同じ人・同じ文言で10分未満の差の行が結果に残る', () => {
    for (const seed of SEEDS) {
      const input = randomStoredRows(seed, 80);
      const out = normalizeStoredCommentEntries(input).next;
      for (const r of input) {
        if (/^\d+$/.test(String(r.commentNo))) continue;
        const kept = out.some(
          (o) =>
            !/^\d+$/.test(String(o.commentNo)) &&
            String(o.userId ?? '') === String(r.userId ?? '') &&
            o.text === r.text &&
            Math.abs(Number(o.capturedAt) - Number(r.capturedAt)) < DEDUPE_TIME_BUCKET_MS
        );
        expect(kept, `seed=${seed} id=${r.id}`).toBe(true);
      }
    }
  });

  it('来場は時刻ごとに1行: 同じ時刻の二重だけ畳み、別の時刻の来場は全部残す', () => {
    for (const seed of SEEDS) {
      const input = randomStoredRows(seed, 80);
      const want = [...new Set(input.filter((r) => r.text === ARRIVAL_TEXT).map((r) => r.capturedAt))].sort();
      const got = normalizeStoredCommentEntries(input).next.filter((r) => r.text === ARRIVAL_TEXT).map((r) => r.capturedAt);
      expect(got.slice().sort(), `seed=${seed}`).toEqual(want);
    }
  });

  it('★vpos のある写しと無い写しが混ざっても、人・文・vpos の組はちょうど1行ずつ残る', () => {
    for (const seed of SEEDS) {
      const rnd = seededRandom(seed);
      const input = randomStoredRows(seed, 80).map((r) => (r.commentNo === '' && r.userId && rnd() < 0.6 ? { ...r, vpos: 1 + Math.floor(rnd() * 8) } : r));
      const said = (/** @type {Record<string, unknown>[]} */ rows) => rows.filter((r) => r.commentNo === '' && r.vpos != null).map((r) => `${r.userId}|${r.text}|${r.vpos}`).sort();
      const once = normalizeStoredCommentEntries(input).next;
      expect(said(once), `seed=${seed}`).toEqual([...new Set(said(input))]);
      expect(normalizeStoredCommentEntries(once).next, `seed=${seed}`).toEqual(once);
    }
  });

  it('時刻の無い来場は id ごとに別の行(同じ id の二重だけ畳む)', () => {
    const a = { id: 'x1', liveId: PROP_LV, commentNo: '', userId: '', text: ARRIVAL_TEXT };
    const b = { id: 'x2', liveId: PROP_LV, commentNo: '', userId: '', text: ARRIVAL_TEXT };
    expect(normalizeStoredCommentEntries([a, b, { ...a }]).next.map((r) => r.id)).toEqual(['x1', 'x2']);
  });

  it('★分けて渡す版(createStoredCommentEntriesFolder)は、どこで分けても全件版と同じ結果', () => {
    for (const seed of SEEDS) {
      const input = randomStoredRows(seed, 80);
      const whole = normalizeStoredCommentEntries(input);
      const rnd = seededRandom(seed + 1);
      const folder = createStoredCommentEntriesFolder();
      let last = { next: /** @type {Record<string, unknown>[]} */ ([]), changed: false };
      for (let i = 0; i < input.length; ) {
        const step = 1 + Math.floor(rnd() * 12);
        last = folder.add(input.slice(i, i + step));
        i += step;
      }
      expect(last.next, `seed=${seed}`).toEqual(whole.next);
      expect(last.changed, `seed=${seed}`).toBe(whole.changed);
    }
  });

  it('分けて渡す版が前に返した配列は、あとで足しても変わらない(写しを返す)', () => {
    const folder = createStoredCommentEntriesFolder();
    const first = folder.add([row({ commentNo: '1', text: 'あ' }), row({ commentNo: '2', text: 'い' })]);
    const snapshot = first.next.slice();
    folder.add([row({ commentNo: '3', text: 'う' }), row({ commentNo: '1', text: 'あ', userId: 'u9' })]);
    expect(first.next).toEqual(snapshot);
    expect(first.next).toHaveLength(2);
  });

  it('★番号つきの行の並びを入れ替えても、残る番号の集合は同じ', () => {
    for (const seed of SEEDS.slice(0, 15)) {
      const input = randomStoredRows(seed, 60).filter((r) => /^\d+$/.test(String(r.commentNo)));
      const rnd = seededRandom(seed + 2);
      const shuffled = input.slice().sort(() => rnd() - 0.5);
      const a = normalizeStoredCommentEntries(input).next.map((r) => r.commentNo).sort();
      const b = normalizeStoredCommentEntries(shuffled).next.map((r) => r.commentNo).sort();
      expect(b, `seed=${seed}`).toEqual(a);
    }
  });

  it('引数の配列も行も書き換えない(凍らせた入力でも投げない)', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const input = deepFreezeRows(randomStoredRows(seed, 60));
      expect(() => normalizeStoredCommentEntries(/** @type {any} */ (input))).not.toThrow();
      expect(() => createStoredCommentEntriesFolder().add(/** @type {any} */ (input))).not.toThrow();
    }
  });
});

describe('normalizeStoredCommentEntries: 同じコメントの写しを畳むとき情報を落とさない', () => {
  const base = row({ id: 'first', commentNo: '7', text: 'こんにちは', capturedAt: 1_000 });
  const withUser = row({ id: 'second', commentNo: '7', text: 'こんにちは', userId: 'u7', capturedAt: 2_000 });
  const withFace = row({ id: 'third', commentNo: '7', text: 'こんにちは', nickname: 'なな', avatarUrl: 'https://example.com/7.jpg', avatarObserved: true, selfPosted: true, capturedAt: 3_000 });

  it('★どの順で届いても、ID・名前・アイコン・観測フラグ・自分の投稿フラグが全部そろう', () => {
    const orders = [
      [base, withUser, withFace],
      [withFace, withUser, base],
      [withUser, base, withFace],
      [withFace, base, withUser]
    ];
    for (const order of orders) {
      const { next } = normalizeStoredCommentEntries(order);
      expect(next).toHaveLength(1);
      expect(next[0]).toMatchObject({
        userId: 'u7',
        nickname: 'なな',
        avatarUrl: 'https://example.com/7.jpg',
        avatarObserved: true,
        selfPosted: true
      });
    }
  });

  it('あとから来た薄い写し(ID・フラグ無し)で、先に覚えた ID・フラグを消さない', () => {
    const rich = row({ id: 'a', commentNo: '8', text: 'x', userId: 'u8', nickname: 'はち', avatarObserved: true, selfPosted: true });
    const thinCopy = row({ id: 'b', commentNo: '8', text: 'x' });
    const { next } = normalizeStoredCommentEntries([rich, thinCopy, thinCopy]);
    expect(next).toEqual([expect.objectContaining({ id: 'a', userId: 'u8', nickname: 'はち', avatarObserved: true, selfPosted: true })]);
  });

  it('畳んだ行は最初に来た行の id・取得時刻を保つ(読み直しで時刻が振り直されても動かない)', () => {
    const { next } = normalizeStoredCommentEntries([base, withUser, withFace]);
    expect(next[0].id).toBe('first');
    expect(next[0].capturedAt).toBe(1_000);
  });
});
