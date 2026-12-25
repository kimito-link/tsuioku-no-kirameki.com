import { describe, it, expect, afterEach } from 'vitest';
import {
  chunkIndexKey,
  planAppendRowsAsChunks,
  readChunkedComments,
  isChunkIndex,
  chunkKeysFromIndex
} from './commentChunkStore.js';
import { countRecordRows, foldNdgrUpgradeRows } from './ndgrSameNoUpgrade.js';

/**
 * 大きな記録の全件読み(readChunkedComments)が、チャンクの数に比例して遅くならないことの試験(2026-12-25)。
 *
 * ■ 何が遅かったか
 *   記録は畳み込みのたびに「新しく足した分だけ」の小さなチャンクを1つ増やす(commentTailBuffer.js: 大きな記録では
 *   200行ごと)。全件読みはチャンクを順に `rows = rows.concat(part)` でつないでいたので、チャンクごとにそれまでの
 *   全行を写していた(写す行の数 ≒ 行の数 × チャンクの数 / 2)。
 *   15万行・750チャンク(200行ずつ)で 205ms、1,500チャンクで 391ms(直す前・node の手元の計測)。
 *   横の欄・会場・コメビュを開くたび、HTML レポート・分析レポート(前の配信の分も)を作るたびに走る。
 *   直したあとは同じ記録で 8〜11ms。
 *
 * ■ ここで確かめること
 *   1. 直す前の読み方(concat でつなぐ)と、返す行・並び・完全かどうかが同じ(本物の形の15万行で)。
 *   2. 写す行の数が行の数に比例する(concat で写した数を数える。時間ではなく仕事の量)。
 *   3. 1行ずつのチャンクが6万個あっても速い(総当たりなら数秒・直したあとは数ms。余裕の大きい上限で見張る)。
 */

const LV = 'lv350000001';

/** 決まった乱数(毎回同じ記録を作る)。 */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const WORDS = ['草', '8888', 'こんばんは', 'かわいい', 'すごい', 'わこつ', 'それな', 'ｗｗｗ', 'おつ', '初見です', 'がんばれ', '神回'];
const ARRIVALS = [
  '放送者のサポーターが1人来場しました',
  '好きなタグ「ゲーム」から2人が来場しました',
  '放送者の好み「歌ってみた」に興味のある1人が来場しました'
];
const PLATFORMS = ['', '', '', 'youtube', 'twitch', 'tiktok'];

/**
 * 本物の形の大きな記録: 何千人もの人・ニコ生と他サービス・ギフト・来場のお知らせ・番号の無い画面の行・
 * 印付きの通信の行(ndgrUpgrade・読むときに同じ番号の画面の行へ畳まれる)。
 * @param {number} n
 * @param {number} people
 */
function makeBigRecord(n, people) {
  const r = rng(7);
  /** @type {Record<string, unknown>[]} */
  const rows = [];
  let t = 1_766_000_000_000;
  for (let i = 0; i < n; i += 1) {
    t += Math.floor(r() * 400);
    const p = Math.floor(Math.pow(r(), 2.2) * people);
    const anon = p % 5 === 0;
    const platform = PLATFORMS[i % PLATFORMS.length];
    const uid = anon ? `a:${(Math.imul(p, 2654435761) >>> 0).toString(36)}` : String(10_000_000 + p * 37);
    const roll = r();
    /** @type {Record<string, unknown>} */
    const row = {
      id: `${platform || 'nico'}_${i}`,
      liveId: LV,
      text: WORDS[Math.floor(r() * WORDS.length)] + (roll < 0.3 ? ` ${i % 97}` : ''),
      userId: platform === 'youtube' ? `UC${uid.padStart(22, 'x')}` : uid,
      nickname: anon ? '' : `ユーザー${p}`,
      avatarUrl: anon ? '' : `https://example.invalid/usericon/${10_000_000 + p * 37}.jpg`,
      avatarObserved: !anon && p % 3 === 0,
      capturedAt: t,
      vpos: Math.floor(i * 37),
      accountStatus: p % 4 === 0 ? 1 : 0
    };
    if (platform) row.ytPlatform = platform;
    else if (r() < 0.8) {
      row.commentNo = String(i + 1);
      row.arrivalCapture = 'ndgr';
      row.ndgrMessageId = `m${i}`;
    } else row.arrivalCapture = 'dom';
    if (anon) row.is184 = true;
    if (roll > 0.985) {
      row.text = ARRIVALS[i % ARRIVALS.length];
      row.userId = '';
      row.nickname = '';
      row.commentType = 'generalSystemMessage';
    } else if (roll > 0.975) {
      row.kind = platform === 'tiktok' ? 'superchat' : 'gift';
      row.isGift = true;
      row.gift = { name: 'ギフト', point: 100 };
    }
    rows.push(row);
    // 少しだけ: 先に保存された画面の行(番号あり)に、あとから同じ番号の通信の行が印付きで足された形
    if (row.commentNo && i % 500 === 0) {
      rows.push({ liveId: LV, commentNo: row.commentNo, text: `${row.text}!`, vpos: 1, capturedAt: t + 1, ndgrUpgrade: true });
    }
  }
  return rows;
}

/**
 * 記録を content と同じ決まり(planAppendRowsAsChunks)で、perChunk 行ずつの畳み込みとしてチャンクに書く。
 * @param {Record<string, unknown>[]} rows
 * @param {number} perChunk
 */
function storeAsFolds(rows, perChunk) {
  /** @type {Record<string, unknown>} */
  const store = {};
  /** @type {any} */
  let index = { seqs: [], total: 0 };
  for (let i = 0; i < rows.length; i += perChunk) {
    const plan = planAppendRowsAsChunks(LV, index, rows.slice(i, i + perChunk));
    Object.assign(store, plan.writes);
    index = plan.index;
  }
  store[chunkIndexKey(LV)] = index;
  return { store, index };
}

/** @param {Record<string, unknown>} store */
const getManyFrom = (store) => async (/** @type {string[]} */ keys) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of keys) if (k in store) out[k] = store[k];
  return out;
};

/**
 * 直す前の読み方(チャンクの部分だけ・比べるための写し)。
 * @param {Record<string, unknown>} store
 */
function readChunksTheOldWay(store) {
  const index = /** @type {any} */ (store[chunkIndexKey(LV)]);
  if (!isChunkIndex(index, LV)) throw new Error('index が無い');
  const keys = chunkKeysFromIndex(LV, index);
  /** @type {unknown[]} */
  let rows = [];
  let complete = true;
  for (const key of keys) {
    const part = store[key];
    if (Array.isArray(part)) rows = rows.concat(part);
    else complete = false;
  }
  const expectedTotal = Math.max(0, Math.floor(Number(index.total) || 0));
  if (complete && expectedTotal > 0 && countRecordRows(rows) < expectedTotal) complete = false;
  return { rows: foldNdgrUpgradeRows(rows).rows, fromChunks: true, index, complete };
}

/**
 * fn の間に Array.prototype.concat が写した要素の数(呼んだ配列と渡した配列の長さの和)。
 * @param {() => Promise<unknown>} fn
 */
async function countConcatCopies(fn) {
  const orig = Array.prototype.concat;
  let copied = 0;
  Array.prototype.concat = function (...args) {
    if (Array.isArray(this)) copied += this.length;
    for (const a of args) if (Array.isArray(a)) copied += a.length;
    return orig.apply(this, args);
  };
  try {
    await fn();
  } finally {
    Array.prototype.concat = orig;
  }
  return copied;
}

describe('readChunkedComments: 大きな記録の全件読みはチャンクの数に比例して遅くならない', () => {
  const origConcat = Array.prototype.concat;
  afterEach(() => {
    Array.prototype.concat = origConcat;
  });

  const big = makeBigRecord(150_000, 3_000);

  it('15万行・750チャンク(200行ずつの畳み込み): 直す前の読み方と同じ行・同じ並び・同じ完全さ', async () => {
    const { store, index } = storeAsFolds(big, 200);
    expect(index.seqs.length).toBeGreaterThanOrEqual(750);
    const got = await readChunkedComments(LV, `nls_comments_${LV}`, getManyFrom(store));
    const want = readChunksTheOldWay(store);
    expect(got.complete).toBe(true);
    expect(got.fromChunks).toBe(true);
    expect(got.index).toBe(want.index);
    expect(got.rows.length).toBe(want.rows.length);
    expect(got.rows.length).toBe(index.total);
    // 畳んでいない行は同じ物(写していない)・畳んだ行は同じ中身
    let same = 0;
    for (let i = 0; i < want.rows.length; i += 1) {
      if (got.rows[i] === want.rows[i]) same += 1;
      else expect(got.rows[i]).toEqual(want.rows[i]);
    }
    expect(same).toBeGreaterThan(want.rows.length - 1_000);
    expect(got.rows).toEqual(want.rows);
  });

  it('チャンクが1つ読めないとき: 直す前と同じく部分読み(complete=false)で、読めた行は同じ', async () => {
    const { store, index } = storeAsFolds(big.slice(0, 40_000), 200);
    const lost = `nls_cchunk_${LV}_${index.seqs[37]}`;
    delete store[lost];
    const got = await readChunkedComments(LV, `nls_comments_${LV}`, getManyFrom(store));
    const want = readChunksTheOldWay(store);
    expect(got.complete).toBe(false);
    expect(want.complete).toBe(false);
    expect(got.rows).toEqual(want.rows);
  });

  it('写す行の数は行の数に比例する(直す前は 行×チャンク/2 ≒ 5,600万回)', async () => {
    const { store } = storeAsFolds(big, 200);
    let got = /** @type {any} */ (null);
    const copied = await countConcatCopies(async () => {
      got = await readChunkedComments(LV, `nls_comments_${LV}`, getManyFrom(store));
    });
    expect(got.rows.length).toBeGreaterThan(149_000);
    expect(copied).toBeLessThanOrEqual(2 * big.length);
    // 比べる: 直す前の読み方は同じ記録で行×チャンクの桁を写す(この試験が総当たりを見分けられることの確かめ)
    const oldCopied = await countConcatCopies(async () => {
      readChunksTheOldWay(store);
    });
    expect(oldCopied).toBeGreaterThan(100 * big.length);
  });

  it('1行ずつのチャンクが6万個でも速い(総当たりなら数秒・直したあとは数ms)', async () => {
    const n = 60_000;
    /** @type {Record<string, unknown>} */
    const store = {};
    const seqs = [];
    for (let i = 0; i < n; i += 1) {
      store[`nls_cchunk_${LV}_${i}`] = [{ liveId: LV, commentNo: String(i + 1), text: 'わこつ', userId: String(i % 3000), capturedAt: 1_766_000_000_000 + i }];
      seqs.push(i);
    }
    store[chunkIndexKey(LV)] = { v: 1, liveId: LV, seqs, total: n, maxPerChunk: 1000 };
    const t0 = performance.now();
    const got = await readChunkedComments(LV, `nls_comments_${LV}`, getManyFrom(store));
    const ms = performance.now() - t0;
    expect(got.rows.length).toBe(n);
    expect(got.complete).toBe(true);
    // 直したあとは手元で数ms。直す前の読み方はこの形で 6秒前後(手元)なので、混んだ CI でも落ちない広い上限。
    expect(ms).toBeLessThan(1_500);
  });
});
