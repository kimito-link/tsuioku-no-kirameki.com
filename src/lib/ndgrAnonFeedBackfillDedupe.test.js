/**
 * 同じ匿名(184)コメントが「ライブの流れ(feed)」と「過去の取り込み(backward/backfill)」の
 * 両方から届いたとき、記録に1回だけ残ることを、実際の受信の形(protobuf の bytes)から確かめる。
 *
 * 2つの経路の違い(実装どおり):
 *  - feed: ChunkedMessage を decodeChunkedMessage → ndgrChatsToMergeRows(chats, now)。
 *          capturedAt は付かない → createCommentEntry が「保存した瞬間」を押す。
 *  - backfill: PackedSegment を decodePackedSegment → ndgrChatsToMergeRows(chats)。
 *          capturedAt = 配信開始 + vpos(deriveBackfillCapturedAt)。
 * 番号(no)があれば鍵は番号だけ。番号が無い匿名行は、受け取った時刻の「秒」が鍵に入っていたので、
 * 2つの経路で時刻がずれると同じコメントが2行になっていた。
 */
import { describe, it, expect } from 'vitest';
import { decodeChunkedMessage, decodePackedSegment } from './ndgrDecode.js';
import { ndgrChatsToMergeRows } from './ndgrChatRows.js';
import { deriveBackfillCapturedAt } from './backfillCapturedAt.js';
import {
  mergeNewComments,
  buildCommentDedupeState,
  mergeNewCommentsIncremental
} from './commentRecord.js';

function encodeVarint(value) {
  const bytes = [];
  let v = value;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  bytes.push(v & 0x7f);
  return bytes;
}
const tag = (fn, wt) => encodeVarint((fn << 3) | wt);
const lenDelimited = (fn, payload) => [...tag(fn, 2), ...encodeVarint(payload.length), ...payload];
const varintField = (fn, value) => [...tag(fn, 0), ...encodeVarint(value)];
const strField = (fn, s) => lenDelimited(fn, [...new TextEncoder().encode(s)]);

/** 匿名コメントの Chat(no@8 は任意・raw_user_id 無し・hashed_user_id@6・modifier.anonymity=1)。 */
function anonChat({ no, content, vpos, hashed }) {
  const chat = [
    ...strField(1, content),
    ...varintField(3, vpos),
    ...varintField(4, 0),
    ...strField(6, hashed),
    ...lenDelimited(7, varintField(1, 1))
  ];
  if (no != null) chat.push(...varintField(8, no));
  return chat;
}

/** ChunkedMessage { meta{ id, at } = 1; message{ chat = 1 } = 2 } */
function chunkedMessage(chatBytes, { id = 'mid-1', atSec = 1_765_000_000 } = {}) {
  const meta = [...strField(1, id), ...lenDelimited(2, varintField(1, atSec))];
  return [...lenDelimited(1, meta), ...lenDelimited(2, lenDelimited(1, chatBytes))];
}

const LIVE_ID = 'lv350000001';
const PROGRAM_START_MS = 1_765_000_000_000;
const HASHED = 'a:Xy12AbCdEf34GhIj';

/** feed 経路の行(実装どおり capturedAt 無し)。 */
function feedRows(chatBytes) {
  const r = decodeChunkedMessage(new Uint8Array(chunkedMessage(chatBytes)));
  return ndgrChatsToMergeRows(r.chats, Date.now());
}

/** backfill 経路の行(実装どおり 配信開始+vpos を capturedAt に)。 */
function backfillRows(chatBytes) {
  const packed = new Uint8Array(lenDelimited(1, chunkedMessage(chatBytes)));
  const chats = decodePackedSegment(packed).flatMap((x) => x.chats);
  const rows = ndgrChatsToMergeRows(chats);
  for (const row of rows) {
    const cap = deriveBackfillCapturedAt({ vpos: row.vpos, programStartMs: PROGRAM_START_MS });
    if (cap != null) row.capturedAt = cap;
  }
  return rows;
}

/** 実際の保存と同じ順で入れる(feed は受信から少し遅れて保存される)。 */
function storeBoth(first, second) {
  const a = mergeNewComments(LIVE_ID, [], first);
  return mergeNewComments(LIVE_ID, a.next, second).next;
}

function storeBothIncremental(first, second) {
  const state = buildCommentDedupeState(LIVE_ID, []);
  const a = mergeNewCommentsIncremental(LIVE_ID, state, first).added;
  const b = mergeNewCommentsIncremental(LIVE_ID, state, second).added;
  return [...a, ...b];
}

describe('匿名コメント: feed と backfill の両方から届いても1回だけ記録する', () => {
  const VPOS = 4_567_890; // 約12.7時間目(センチ秒)

  it('番号(no)ありの匿名コメント: 両経路とも同じ行になり、どちらが先でも1行', () => {
    const bytes = anonChat({ no: 12345, content: '草', vpos: VPOS, hashed: HASHED });
    const f = feedRows(bytes);
    const b = backfillRows(bytes);
    expect(f).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(f[0].userId).toBe(HASHED);
    expect(b[0].userId).toBe(HASHED);
    expect(storeBoth(f, b)).toHaveLength(1);
    expect(storeBoth(b, f)).toHaveLength(1);
    expect(storeBothIncremental(f, b)).toHaveLength(1);
    expect(storeBothIncremental(b, f)).toHaveLength(1);
  });

  it('番号の無い匿名コメント: feed が先(保存時刻)・backfill が後(配信開始+vpos)でも1行', () => {
    const bytes = anonChat({ no: null, content: '草', vpos: VPOS, hashed: HASHED });
    const f = feedRows(bytes);
    const b = backfillRows(bytes);
    expect(f).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(f[0].commentNo).toBe('');
    expect(storeBoth(f, b)).toHaveLength(1);
    expect(storeBothIncremental(f, b)).toHaveLength(1);
  });

  it('番号の無い匿名コメント: backfill が先・feed が後でも1行', () => {
    const bytes = anonChat({ no: null, content: '草', vpos: VPOS, hashed: HASHED });
    expect(storeBoth(backfillRows(bytes), feedRows(bytes))).toHaveLength(1);
    expect(storeBothIncremental(backfillRows(bytes), feedRows(bytes))).toHaveLength(1);
  });

  it('同じ人・同じ本文でも、vpos が違う(=別の発言)なら2行のまま', () => {
    const one = anonChat({ no: null, content: '草', vpos: VPOS, hashed: HASHED });
    const two = anonChat({ no: null, content: '草', vpos: VPOS + 300, hashed: HASHED });
    expect(storeBoth(feedRows(one), backfillRows(two))).toHaveLength(2);
    expect(storeBothIncremental(feedRows(one), backfillRows(two))).toHaveLength(2);
  });

  it('同じ1秒に同じ人が同じ本文を2回(vpos 違い)送ったら、同じ経路でも2行', () => {
    const one = anonChat({ no: null, content: '8888', vpos: VPOS, hashed: HASHED });
    const two = anonChat({ no: null, content: '8888', vpos: VPOS + 5, hashed: HASHED });
    const rows = [...backfillRows(one), ...backfillRows(two)];
    expect(mergeNewComments(LIVE_ID, [], rows).next).toHaveLength(2);
  });

  it('同じ本文・同じ vpos でも別の人なら2行', () => {
    const one = anonChat({ no: null, content: '草', vpos: VPOS, hashed: HASHED });
    const two = anonChat({ no: null, content: '草', vpos: VPOS, hashed: 'a:Zz98YxWv76UtSr54' });
    expect(storeBoth(feedRows(one), backfillRows(two))).toHaveLength(2);
  });

  it('番号ありの別コメント(同じ本文・同じ人)は番号で別々に残る', () => {
    const one = anonChat({ no: 100, content: '草', vpos: VPOS, hashed: HASHED });
    const two = anonChat({ no: 101, content: '草', vpos: VPOS, hashed: HASHED });
    expect(storeBoth(feedRows(one), backfillRows(two))).toHaveLength(2);
  });
});
