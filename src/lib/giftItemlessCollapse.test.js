import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { isItemlessGiftTwin, ITEMLESS_GIFT_TWIN_WINDOW_MS } from './giftEventStore.js';
import {
  pairItemlessGiftTwins,
  collapseItemlessGiftTwins,
  takeDirectGiftRows,
  emptyDirectGiftState
} from './giftItemlessCollapse.js';
import { ndgrGiftsFromSegment } from './ndgrLiveFollow.js';

/**
 * #1334・#1344・#1361 の続き: 実配信では1回の投げごとに NDGR が2件送ってくる。
 *   1件目: itemId:"" / itemName:"" / 同じ pt / 同じ送り主
 *   2件目: 50〜220ms 後、本当のアイテム / 同じ pt / 同じ送り主 / 別の meta.id
 * 保存を通らない画面(スマホアプリ live-ranking の「💬 コメントを流す」)も1回=1行にする。
 */
const T0 = 1_765_700_000_000;
const REAL_GAPS = [50, 130, 152, 217];

/** @template T @param {T[]} arr @returns {T[][]} */
const permutations = (arr) =>
  arr.length <= 1 ? [arr.slice()] : arr.flatMap((x, i) => permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map((p) => [x, ...p]));

// ── 生の NDGR 行(ndgrGiftsFromSegment の形) ──────────────────────────
const named = {
  itemless: (at, id = `a${at}`) => ({ name: '暇人', itemName: '', point: 600, atMs: at, userId: '98765', messageId: id }),
  full: (at, id = `b${at}`) => ({ name: '暇人', itemName: 'ホホジロザメ', itemId: 'shark', point: 600, atMs: at, userId: '98765', messageId: id })
};
const anon = {
  itemless: (at, id = `a${at}`) => ({ name: '名無し', itemName: '', point: 500, atMs: at, messageId: id }),
  full: (at, id = `b${at}`) => ({ name: '', itemName: 'れいん思考中…', itemId: 'rain', point: 500, atMs: at, messageId: id })
};
/** @param {any} r */
const keyOf = (r) => `m:${r.messageId}`;

/** 届いた束の順に takeDirectGiftRows を回し、画面に残る行(置き換えも反映)を返す。 @param {any[][]} batches */
const screenAfter = (batches) => {
  let state = emptyDirectGiftState();
  /** @type {Map<string, any>} */
  const shown = new Map();
  for (const b of batches) {
    const r = takeDirectGiftRows(state, b, keyOf);
    state = r.state;
    for (const { key, row } of r.replace) {
      expect(shown.has(key)).toBe(true); // 置き換えるのは必ず並べた行
      shown.set(key, row);
    }
    for (const { key, row } of r.add) shown.set(key, row);
  }
  return [...shown.values()];
};

describe('pairItemlessGiftTwins / collapseItemlessGiftTwins(1つの束の中)', () => {
  const evOf = (/** @type {any} */ r) => ({ userId: r.userId || '', nickname: r.name, itemId: r.itemId || '', itemName: r.itemName, point: r.point });
  const opts = { timeOf: (/** @type {any} */ r) => r.atMs, eventOf: evOf };

  for (const gap of REAL_GAPS) {
    for (const [label, who] of [['名前のある人', named], ['匿名の人', anon]]) {
      it(`${label}: +${gap}ms の2件は、どの順で並んでいても1件(アイテム付きが残る)`, () => {
        for (const perm of permutations([who.itemless(T0), who.full(T0 + gap)])) {
          const out = collapseItemlessGiftTwins(perm, opts);
          expect(out).toHaveLength(1);
          expect(out[0].itemName).not.toBe('');
          expect(out[0]).toMatchObject({ mergedItemless: true, itemlessMessageId: `a${T0}` });
        }
      });
    }
  }

  it('本当に2回投げた(3秒あけて)なら2件のまま', () => {
    const rows = [named.itemless(T0), named.full(T0 + 130), named.itemless(T0 + 3000), named.full(T0 + 3152)];
    for (const perm of permutations(rows)) {
      const out = collapseItemlessGiftTwins(perm, opts);
      expect(out).toHaveLength(2);
      expect(out.every((r) => r.itemName === 'ホホジロザメ')).toBe(true);
    }
  });

  it('同じ人が1秒あけて同じものを投げても、それぞれ自分の片割れと組む', () => {
    const rows = [named.itemless(T0), named.full(T0 + 217), named.itemless(T0 + 1000), named.full(T0 + 1050)];
    for (const perm of permutations(rows)) {
      const pairs = pairItemlessGiftTwins(perm, opts).map(([i, j]) => [perm[i].atMs, perm[j].atMs]).sort((a, b) => a[0] - b[0]);
      expect(pairs).toEqual([[T0, T0 + 217], [T0 + 1000, T0 + 1050]]);
    }
  });

  it('アイテム無しの1件だけ(片割れが来ない)なら、それを1回として残す', () => {
    expect(collapseItemlessGiftTwins([named.itemless(T0)], opts)).toEqual([named.itemless(T0)]);
    expect(collapseItemlessGiftTwins([anon.itemless(T0)], opts)).toHaveLength(1);
  });

  it('違う人・違う pt・2秒より離れたものは組にしない', () => {
    expect(collapseItemlessGiftTwins([named.itemless(T0), anon.full(T0 + 100)], opts)).toHaveLength(2);
    expect(collapseItemlessGiftTwins([named.itemless(T0), { ...named.full(T0 + 100), point: 300 }], opts)).toHaveLength(2);
    expect(collapseItemlessGiftTwins([named.itemless(T0), named.full(T0 + ITEMLESS_GIFT_TWIN_WINDOW_MS + 1)], opts)).toHaveLength(2);
  });

  it('もうアイテム無しを組み込んだ記録(mergedItemless)は片割れにしない', () => {
    const merged = { ...named.full(T0 + 100), mergedItemless: true };
    expect(collapseItemlessGiftTwins([named.itemless(T0 + 300), merged], opts)).toHaveLength(2);
  });

  it('保存された形(nickname)も、時刻の読み方を渡せば同じ決まりで組にできる', () => {
    const a = { userId: '1', nickname: 'x', itemId: '', itemName: '', point: 90, capturedAt: T0, messageId: 'M1' };
    const b = { userId: '1', nickname: 'x', itemId: 'i', itemName: 'はなまる', point: 90, capturedAt: T0 + 152, messageId: 'M2' };
    expect(collapseItemlessGiftTwins([b, a], { timeOf: (r) => r.capturedAt })).toEqual([{ ...b, mergedItemless: true, itemlessMessageId: 'M1' }]);
  });

  it('★組にするかどうかは isItemlessGiftTwin と必ず一致する(別の決まりを持たない)', () => {
    const cands = [
      named.full(T0 + 50), named.full(T0 + 2500), anon.full(T0 + 130), { ...named.full(T0 + 100), point: 1 },
      { ...named.full(T0 + 100), userId: '' }, { ...anon.full(T0 + 100), name: '名無し' }, { ...named.full(T0 + 100), userId: '11' }
    ];
    for (const a of [named.itemless(T0), anon.itemless(T0), { ...anon.itemless(T0), name: '' }]) {
      for (const b of cands) {
        const expected = isItemlessGiftTwin(evOf(a), evOf(b), a.atMs, b.atMs);
        expect(pairItemlessGiftTwins([a, b], opts).length === 1).toBe(expected);
      }
    }
  });

  it('★この部品は giftEventStore.isItemlessGiftTwin を使い、送り主・pt・時刻の比べ方を自分で書かない', () => {
    const src = fs.readFileSync(path.join(__dirname, 'giftItemlessCollapse.js'), 'utf8');
    expect(src).toMatch(/import \{[^}]*\bisItemlessGiftTwin\b[^}]*\} from '\.\/giftEventStore\.js'/);
    expect(src).not.toMatch(/名無し/);
    expect(src).not.toMatch(/\.point\s*===|\.point\s*!==/);
  });
});

describe('takeDirectGiftRows(束をまたぐ・スマホの「💬 コメントを流す」)', () => {
  for (const gap of REAL_GAPS) {
    for (const [label, who] of [['名前のある人', named], ['匿名の人', anon]]) {
      const a = who.itemless(T0);
      const b = who.full(T0 + gap);
      it(`${label} +${gap}ms: 同じ束でも別の束でも、どの順で届いても1行(アイテム付き)`, () => {
        const ways = [[[a, b]], [[b, a]], [[a], [b]], [[b], [a]]];
        for (const batches of ways) {
          const rows = screenAfter(batches);
          expect(rows).toHaveLength(1);
          expect(rows[0].itemName).toBe(b.itemName);
          expect(rows[0].point).toBe(b.point);
        }
      });
    }
  }

  it('先にアイテム無しの行を出していたら、片割れが来たときにその行を置き換える(行は増えない)', () => {
    const s1 = takeDirectGiftRows(emptyDirectGiftState(), [named.itemless(T0)], keyOf);
    expect(s1.add.map((x) => x.key)).toEqual([`m:a${T0}`]);
    const s2 = takeDirectGiftRows(s1.state, [named.full(T0 + 152)], keyOf);
    expect(s2.add).toEqual([]);
    expect(s2.replace).toEqual([{ key: `m:a${T0}`, row: expect.objectContaining({ itemName: 'ホホジロザメ', name: '暇人' }) }]);
    // もう組になったので、同じ人の次の束のアイテム付きは別の1回として並べる。
    const s3 = takeDirectGiftRows(s2.state, [named.full(T0 + 400, 'other')], keyOf);
    expect(s3.add).toHaveLength(1);
    expect(s3.replace).toEqual([]);
  });

  it('匿名の人(名前が「名無し」と空)の片割れは、行の名前を「名無し」のまま残す', () => {
    const rows = screenAfter([[anon.itemless(T0)], [anon.full(T0 + 217)]]);
    expect(rows).toEqual([expect.objectContaining({ name: '名無し', itemName: 'れいん思考中…' })]);
  });

  it('本当に2回投げた(3秒あけて)なら2行のまま(束の分かれ方に関係なし)', () => {
    const throws = [named.itemless(T0), named.full(T0 + 130), named.itemless(T0 + 3000), named.full(T0 + 3217)];
    for (const perm of permutations(throws)) {
      expect(screenAfter([perm])).toHaveLength(2);
      expect(screenAfter(perm.map((r) => [r]))).toHaveLength(2);
    }
  });

  it('アイテム無しの1件しか来なかった投げも1行として残る', () => {
    expect(screenAfter([[named.itemless(T0)]])).toHaveLength(1);
    expect(screenAfter([[anon.itemless(T0)], [named.full(T0 + 5000)]])).toHaveLength(2);
  });

  it('覚えておく行は古いものから捨てる(長い配信でも増え続けない)', () => {
    let state = emptyDirectGiftState();
    for (let k = 0; k < 500; k++) state = takeDirectGiftRows(state, [named.full(T0 + k * 1000, `x${k}`)], keyOf).state;
    expect(state.recent.length).toBeLessThanOrEqual(200);
    expect(state.recent.every((r) => T0 + 499_000 - r.row.atMs <= ITEMLESS_GIFT_TWIN_WINDOW_MS * 4)).toBe(true);
  });
});

// ── 公開の型(n-air-app/nicolive-comment-protobuf)どおりの segment の模型 ─────────
const ev = (/** @type {number} */ v) => {
  const b = [];
  while (v > 0x7f) {
    b.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  b.push(v);
  return b;
};
const tag = (/** @type {number} */ f, /** @type {number} */ w) => ev((f << 3) | w);
const ld = (/** @type {number} */ f, /** @type {number[]} */ p) => [...tag(f, 2), ...ev(p.length), ...p];
const vi = (/** @type {number} */ f, /** @type {number} */ v) => [...tag(f, 0), ...ev(v)];
const st = (/** @type {number} */ f, /** @type {string} */ s) => ld(f, [...new TextEncoder().encode(s)]);
const frame = (/** @type {number[]} */ p) => [...ev(p.length), ...p];
const ts = (/** @type {number} */ ms) => [...vi(1, Math.floor(ms / 1000)), ...vi(2, (ms % 1000) * 1e6)];
/** @param {{ id: string, atMs: number, uid?: number, name?: string, itemId?: string, itemName?: string, point: number }} g */
const giftFrame = (g) =>
  frame([
    ...ld(1, [...st(1, g.id), ...ld(2, ts(g.atMs))]),
    ...ld(2, ld(8, [
      ...(g.itemId ? st(1, g.itemId) : []),
      ...(g.uid ? vi(2, g.uid) : []),
      ...(g.name ? st(3, g.name) : []),
      ...vi(4, g.point),
      ...(g.itemName ? st(6, g.itemName) : [])
    ]))
  ]);

describe('実配信と同じ形の segment から(ndgrGiftsFromSegment → takeDirectGiftRows)', () => {
  const t = 1_765_700_000_000;
  it('名前のある人の1回の投げ(アイテム無し→+152ms でアイテム付き)は1行', () => {
    const bytes = new Uint8Array([
      ...giftFrame({ id: 'M1', atMs: t, uid: 98765, name: '暇人', point: 600 }),
      ...giftFrame({ id: 'M2', atMs: t + 152, uid: 98765, name: '暇人', itemId: 'shark', itemName: 'ホホジロザメ', point: 600 })
    ]);
    const raw = ndgrGiftsFromSegment(bytes);
    expect(raw).toHaveLength(2); // 生では2件届いている
    expect(screenAfter([raw])).toEqual([expect.objectContaining({ itemName: 'ホホジロザメ', point: 600, mergedItemless: true, itemlessMessageId: 'M1' })]);
  });

  it('★匿名の人のアイテム無しの1件(名前もアイテムも空・pt だけ)も捨てずに取り出す=片割れが来なくても1回', () => {
    const only = ndgrGiftsFromSegment(new Uint8Array(giftFrame({ id: 'M9', atMs: t, point: 500 })));
    expect(only).toEqual([{ name: '', itemName: '', point: 500, atMs: t, messageId: 'M9' }]);
    expect(screenAfter([only])).toHaveLength(1);
    const pair = ndgrGiftsFromSegment(new Uint8Array([
      ...giftFrame({ id: 'M1', atMs: t, point: 500 }),
      ...giftFrame({ id: 'M2', atMs: t + 50, itemId: 'rain', itemName: 'れいん思考中…', point: 500 })
    ]));
    expect(screenAfter([pair])).toHaveLength(1);
  });

  it('名前もアイテムも pt も無い壊れた1件は今までどおり捨てる', () => {
    expect(ndgrGiftsFromSegment(new Uint8Array(giftFrame({ id: 'X', atMs: t, point: 0 })))).toEqual([]);
  });
});
