// 1回のギフトで会場の投げ演出・効果音・読み上げ、コメビュの行と声が2回出ないこと(giftEventStore.giftThrowIdentityKey)。
//   同じ1回がコメント本文と NDGR の両方から届く。保存は1件にまとまる(appendGiftEvents・#1332)が、
//   見る側の「もう出したか」の鍵に送り主の番号やメッセージが入っていると、本文の1件に NDGR が組になった瞬間に
//   鍵が変わり、同じ1回をもう一度出していた。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { appendGiftEvents, giftThrowIdentityKey } from './giftEventStore.js';
import { pickAppendedComeviewSnapshotRows } from './comeviewInstantRender.js';

const NOW = 1_700_000_000_000;
const ndgr = { userId: '12345678', nickname: 'エマ', itemId: 'megaphone_yellow', itemName: '応援メガホン 黄', point: 10, message: 'がんばれ' };
const fromText = { userId: '', nickname: 'エマ', itemName: '応援メガホン 黄', point: 10 };

/**
 * 会場と同じ見方: 保存の変化ごとに全件を見て、まだ出していない鍵だけ出す。
 * @param {Record<string, any>[][]} snapshots
 */
function firedPerSnapshot(snapshots) {
  const seen = new Set();
  return snapshots.map((events) => {
    let fired = 0;
    for (const ev of events) {
      const key = giftThrowIdentityKey(ev);
      if (seen.has(key)) continue;
      seen.add(key);
      fired += 1;
    }
    return fired;
  });
}

describe('giftThrowIdentityKey: 1回の投げは1回だけ出す', () => {
  it('本文が先・NDGR があと: 組になっても鍵は変わらない(2回目は出さない)', () => {
    const first = appendGiftEvents([], [fromText], NOW);
    const second = appendGiftEvents(first.next, [ndgr], NOW + 2_000);
    expect(second.next).toHaveLength(1);
    expect(second.next[0].userId).toBe('12345678');
    expect(firedPerSnapshot([first.next, second.next])).toEqual([1, 0]);
  });

  it('NDGR が先・本文があと: 2回目は出さない', () => {
    const first = appendGiftEvents([], [ndgr], NOW);
    const second = appendGiftEvents(first.next, [fromText], NOW + 2_000);
    expect(firedPerSnapshot([first.next, second.next])).toEqual([1, 0]);
  });

  it('本文が2件先に来て NDGR が1件: 組にならない方に送り主が付いても出し直さない', () => {
    const first = appendGiftEvents([], [fromText], NOW);
    const second = appendGiftEvents(first.next, [fromText], NOW + 1_000);
    const third = appendGiftEvents(second.next, [ndgr], NOW + 2_000);
    expect(third.next).toHaveLength(2);
    expect(third.next.map((e) => e.userId)).toEqual(['12345678', '12345678']);
    expect(firedPerSnapshot([first.next, second.next, third.next])).toEqual([1, 1, 0]);
  });

  it('匿名(名無し): 本文が先でも NDGR が先でも1回', () => {
    const anonNdgr = { userId: '', nickname: '', itemId: 'megaphone_blue', itemName: '応援メガホン 青', point: 5 };
    const anonText = { userId: '', nickname: '名無し', itemName: '応援メガホン 青', point: 5 };
    const a1 = appendGiftEvents([], [anonText], NOW);
    const a2 = appendGiftEvents(a1.next, [anonNdgr], NOW + 1_000);
    expect(firedPerSnapshot([a1.next, a2.next])).toEqual([1, 0]);
    const b1 = appendGiftEvents([], [anonNdgr], NOW);
    const b2 = appendGiftEvents(b1.next, [anonText], NOW + 1_000);
    expect(firedPerSnapshot([b1.next, b2.next])).toEqual([1, 0]);
  });

  it('本当の2回目(同じ人・同じギフト・あとで投げた)はもう一度出す', () => {
    const first = appendGiftEvents([], [ndgr], NOW);
    const second = appendGiftEvents(first.next, [fromText], NOW + 1_000);
    const third = appendGiftEvents(second.next, [ndgr], NOW + 60_000);
    expect(firedPerSnapshot([first.next, second.next, third.next])).toEqual([1, 0, 1]);
  });

  it('コメビュの行(at)と保存の行(capturedAt)で同じ鍵になる', () => {
    const stored = appendGiftEvents([], [ndgr], NOW).next[0];
    const timelineItem = { kind: 'gift', at: NOW, key: 'g:x', userId: '12345678', nickname: 'エマ', itemName: '応援メガホン 黄', point: 10, message: 'がんばれ', avatarUrl: '' };
    expect(giftThrowIdentityKey(timelineItem)).toBe(giftThrowIdentityKey(stored));
  });
});

describe('コメビュ: 本文の1件に NDGR が組になっても新しい行として足さない', () => {
  it('組になった更新は追加行にならない(2行出ない・2回読まない)', () => {
    const first = appendGiftEvents([], [fromText], NOW);
    const second = appendGiftEvents(first.next, [ndgr], NOW + 2_000);
    expect(pickAppendedComeviewSnapshotRows(first.next, second.next, 'gift')).toEqual([]);
  });

  it('本当の2回目は追加行になる', () => {
    const first = appendGiftEvents([], [ndgr], NOW);
    const second = appendGiftEvents(first.next, [ndgr], NOW + 60_000);
    expect(pickAppendedComeviewSnapshotRows(first.next, second.next, 'gift')).toHaveLength(1);
  });
});

describe('会場: 投げ演出・効果音・読み上げの「もう出したか」はこの鍵で見る', () => {
  it('venueBar.js の thrownGiftEventKeys は giftThrowIdentityKey を使う', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(here, '..', 'extension', 'venueBar.js'), 'utf8');
    const start = src.indexOf('const handleNewGiftEvents');
    expect(start).toBeGreaterThan(0);
    const body = src.slice(start, src.indexOf('thrownGiftEventKeys.add(key)', start));
    expect(body).toMatch(/const key = giftThrowIdentityKey\(ev\);/);
  });
});
