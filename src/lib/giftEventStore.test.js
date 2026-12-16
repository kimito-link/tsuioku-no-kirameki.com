import { describe, it, expect } from 'vitest';
import {
  appendGiftEvents,
  buildContributionRankingFromEvents,
  buildGiftHistoryFromEvents,
  summarizeGiftEvents,
  aggregateGiftSenderTotals
} from './giftEventStore.js';

const NOW = 1_700_000_000_000;

describe('appendGiftEvents', () => {
  it('appends valid events with capturedAt = now', () => {
    const r = appendGiftEvents(
      [],
      [
        { userId: 'u1', nickname: 'よしださん', itemId: 'stamp_a', point: 100 }
      ],
      NOW
    );
    expect(r.added).toHaveLength(1);
    expect(r.added[0].userId).toBe('u1');
    expect(r.added[0].capturedAt).toBe(NOW);
    expect(r.storageTouched).toBe(true);
    expect(r.next).toHaveLength(1);
  });

  it('returns no-op for empty incoming', () => {
    const existing = [
      {
        userId: 'u1',
        nickname: '',
        itemId: '',
        itemName: '',
        point: 0,
        message: '',
        contributionRank: null,
        capturedAt: NOW - 1000
      }
    ];
    const r = appendGiftEvents(existing, [], NOW);
    expect(r.next).toBe(existing);
    expect(r.added).toEqual([]);
    expect(r.storageTouched).toBe(false);
  });

  it('skips events with no usable fields', () => {
    const r = appendGiftEvents([], [{}, { point: 100 }], NOW);
    expect(r.added).toEqual([]);
    expect(r.storageTouched).toBe(false);
  });

  it('keeps anonymous gift (advertiser_user_id missing) when itemId/itemName present', () => {
    const r = appendGiftEvents(
      [],
      [{ itemId: 'stamp_anon', itemName: 'バスケットボール', point: 100 }],
      NOW
    );
    expect(r.added).toHaveLength(1);
    expect(r.added[0].userId).toBe('');
    expect(r.added[0].itemId).toBe('stamp_anon');
  });

  it('文字化け送り主名（replacement char）は名前として採らず空にする（userId は保持）', () => {
    // U+FFFD を含む誤デコード名。実機: ギフト履歴に `▨▨ơ�?▨` が出た。
    const garbled = '��x';
    const r = appendGiftEvents(
      [],
      [{ userId: 'u123', nickname: garbled, itemId: 'stamp_1', point: 50 }],
      NOW
    );
    expect(r.added).toHaveLength(1);
    expect(r.added[0].userId).toBe('u123');
    expect(r.added[0].nickname).toBe('');
  });

  it('文字化け名だけのイベント（userId/itemId 無し）は丸ごと捨てる', () => {
    const r = appendGiftEvents([], [{ nickname: '��' }], NOW);
    expect(r.added).toEqual([]);
    expect(r.storageTouched).toBe(false);
  });

  it('正常な日本語/絵文字の送り主名は保持する', () => {
    const r = appendGiftEvents(
      [],
      [{ userId: 'u1', nickname: 'なちファン🎉', itemId: 'stamp_2', point: 100 }],
      NOW
    );
    expect(r.added).toHaveLength(1);
    expect(r.added[0].nickname).toBe('なちファン🎉');
  });

  it('文字化けギフトメッセージは空にする（名前は正常なら保持）', () => {
    const r = appendGiftEvents(
      [],
      [{ userId: 'u9', nickname: 'Alice', message: 'ok��', itemId: 's', point: 10 }],
      NOW
    );
    expect(r.added).toHaveLength(1);
    expect(r.added[0].nickname).toBe('Alice');
    expect(r.added[0].message).toBe('');
  });

  it('上限を超えた古い分は overflow で返す(黙って捨てない)', () => {
    const existing = [];
    for (let i = 0; i < 10; i++) {
      existing.push({
        userId: `u${i}`,
        nickname: '',
        itemId: '',
        itemName: '',
        point: 0,
        message: '',
        contributionRank: null,
        capturedAt: NOW - 10000 + i
      });
    }
    const r = appendGiftEvents(
      existing,
      [
        { userId: 'new1' },
        { userId: 'new2' }
      ],
      NOW,
      5
    );
    // 上限 5 を超えたら 1/5(1 件)の余裕を残して 4 件にし、古い 8 件は捨てずに overflow で返す(置き場へ移す分)
    expect(r.next).toHaveLength(4);
    expect(r.overflow).toHaveLength(8);
    expect([...r.overflow, ...r.next].map((e) => e.userId)).toEqual(['u0', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9', 'new1', 'new2']);
    expect(r.next[r.next.length - 1].userId).toBe('new2');
    expect(r.next[r.next.length - 2].userId).toBe('new1');
  });

  it('handles non-array existing gracefully', () => {
    const r = appendGiftEvents(null, [{ userId: 'u1' }], NOW);
    expect(r.next).toHaveLength(1);
    expect(r.storageTouched).toBe(true);
  });
});

describe('buildContributionRankingFromEvents', () => {
  it('returns empty array for empty input', () => {
    expect(buildContributionRankingFromEvents([])).toEqual([]);
    expect(buildContributionRankingFromEvents(null)).toEqual([]);
  });

  it('sorts by contributionRank ascending', () => {
    const events = [
      makeEvent({
        userId: 'u3',
        nickname: 'C',
        contributionRank: 3,
        point: 100,
        capturedAt: NOW
      }),
      makeEvent({
        userId: 'u1',
        nickname: 'A',
        contributionRank: 1,
        point: 11000,
        capturedAt: NOW
      }),
      makeEvent({
        userId: 'u2',
        nickname: 'B',
        contributionRank: 2,
        point: 5000,
        capturedAt: NOW
      })
    ];
    const r = buildContributionRankingFromEvents(events);
    expect(r.map((x) => x.rank)).toEqual([1, 2, 3]);
    expect(r[0].nickname).toBe('A');
    expect(r[0].point).toBe(11000);
  });

  it('keeps latest event per user when ranks repeat', () => {
    const events = [
      makeEvent({
        userId: 'u1',
        nickname: 'old',
        contributionRank: 1,
        point: 100,
        capturedAt: NOW
      }),
      makeEvent({
        userId: 'u1',
        nickname: 'new',
        contributionRank: 1,
        point: 200,
        capturedAt: NOW + 1000
      })
    ];
    const r = buildContributionRankingFromEvents(events);
    expect(r).toHaveLength(1);
    expect(r[0].nickname).toBe('new');
    expect(r[0].point).toBe(200);
  });

  it('skips events without contributionRank', () => {
    const events = [
      makeEvent({ userId: 'u1', contributionRank: null, capturedAt: NOW }),
      makeEvent({ userId: 'u2', contributionRank: 0, capturedAt: NOW }),
      makeEvent({ userId: 'u3', contributionRank: 5, capturedAt: NOW })
    ];
    const r = buildContributionRankingFromEvents(events);
    expect(r).toHaveLength(1);
    expect(r[0].userId).toBe('u3');
  });
});

describe('buildGiftHistoryFromEvents', () => {
  it('returns empty for empty input', () => {
    expect(buildGiftHistoryFromEvents([])).toEqual([]);
    expect(buildGiftHistoryFromEvents(null)).toEqual([]);
  });

  it('returns latest events first, capped at limit', () => {
    const events = [];
    for (let i = 0; i < 10; i++) {
      events.push(
        makeEvent({
          userId: `u${i}`,
          nickname: `name${i}`,
          point: i * 100,
          itemName: 'バスケットボール',
          capturedAt: NOW + i
        })
      );
    }
    const r = buildGiftHistoryFromEvents(events, 3);
    expect(r).toHaveLength(3);
    expect(r[0].senderName).toBe('name9');
    expect(r[0].points).toBe(900);
    expect(r[1].senderName).toBe('name8');
    expect(r[2].senderName).toBe('name7');
  });

  it('uses u/<uid> when nickname is empty', () => {
    const events = [
      makeEvent({ userId: 'u123', nickname: '', capturedAt: NOW })
    ];
    const r = buildGiftHistoryFromEvents(events);
    expect(r[0].senderName).toBe('u/u123');
  });

  it('uses 名無し when both nickname and userId are empty', () => {
    const events = [
      makeEvent({ userId: '', nickname: '', itemName: 'x', capturedAt: NOW })
    ];
    const r = buildGiftHistoryFromEvents(events);
    expect(r[0].senderName).toBe('名無し');
  });
});

describe('summarizeGiftEvents', () => {
  it('returns zero summary for empty', () => {
    expect(summarizeGiftEvents([])).toEqual({
      totalEvents: 0,
      totalPoints: 0,
      uniqueSenders: 0
    });
  });

  it('aggregates totalPoints and uniqueSenders', () => {
    const events = [
      makeEvent({ userId: 'u1', point: 100, capturedAt: NOW }),
      makeEvent({ userId: 'u2', point: 200, capturedAt: NOW }),
      makeEvent({ userId: 'u1', point: 50, capturedAt: NOW + 1 })
    ];
    const r = summarizeGiftEvents(events);
    expect(r.totalEvents).toBe(3);
    expect(r.totalPoints).toBe(350);
    expect(r.uniqueSenders).toBe(2);
  });

  it('handles anonymous events (no userId)', () => {
    const events = [
      makeEvent({ userId: '', itemName: 'x', point: 100, capturedAt: NOW })
    ];
    const r = summarizeGiftEvents(events);
    expect(r.totalEvents).toBe(1);
    expect(r.totalPoints).toBe(100);
    expect(r.uniqueSenders).toBe(0);
  });
});

describe('aggregateGiftSenderTotals', () => {
  it('空配列・非配列は空', () => {
    expect(aggregateGiftSenderTotals([])).toEqual([]);
    expect(aggregateGiftSenderTotals(/** @type {any} */ (null))).toEqual([]);
  });

  it('送信者別に合計pt集計し pt 降順で返す（uid キー）', () => {
    const events = [
      makeEvent({ userId: 'u1', nickname: 'A', point: 100, capturedAt: NOW }),
      makeEvent({ userId: 'u2', nickname: 'B', point: 500, capturedAt: NOW }),
      makeEvent({ userId: 'u1', nickname: 'A', point: 50, capturedAt: NOW + 1 })
    ];
    const r = aggregateGiftSenderTotals(events);
    expect(r.map((x) => [x.userKey, x.totalPoints, x.throwCount])).toEqual([
      ['u2', 500, 1],
      ['u1', 150, 2]
    ]);
    expect(r[1].nickname).toBe('A');
  });

  it('nickname 表記揺れは uid で合算し、表示名は最新 event を採用', () => {
    const events = [
      makeEvent({ userId: 'u1', nickname: '旧名', point: 100, capturedAt: NOW }),
      makeEvent({ userId: 'u1', nickname: '新名', point: 100, capturedAt: NOW + 10 })
    ];
    const r = aggregateGiftSenderTotals(events);
    expect(r).toHaveLength(1);
    expect(r[0].totalPoints).toBe(200);
    expect(r[0].nickname).toBe('新名'); // 最新優先
  });

  it('uid 無しは nickname でバケット、nickname も無ければ「名無し」に集約', () => {
    const events = [
      makeEvent({ userId: '', nickname: 'のっぽ', point: 30, capturedAt: NOW }),
      makeEvent({ userId: '', nickname: 'のっぽ', point: 20, capturedAt: NOW + 1 }),
      makeEvent({ userId: '', nickname: '', point: 10, capturedAt: NOW }),
      makeEvent({ userId: '', nickname: '', point: 5, capturedAt: NOW + 1 })
    ];
    const r = aggregateGiftSenderTotals(events);
    const noppo = r.find((x) => x.nickname === 'のっぽ');
    const nanashi = r.find((x) => x.nickname === '名無し');
    expect(noppo?.totalPoints).toBe(50);
    expect(noppo?.userKey).toBe('__gift_sender_のっぽ'); // uid 無し→合成キー（リンク化されない）
    expect(nanashi?.totalPoints).toBe(15);
    expect(nanashi?.userKey).toBe('__gift_sender_名無し');
    // のっぽ と 名無し は別バケット＝userKey 衝突しない
    expect(noppo?.userKey).not.toBe(nanashi?.userKey);
  });

  it('point 0/欠落は計上(0)だが throwCount は増える（無料ギフト）', () => {
    const events = [
      makeEvent({ userId: 'u1', nickname: 'A', point: 0, capturedAt: NOW }),
      makeEvent({ userId: 'u1', nickname: 'A', point: 100, capturedAt: NOW + 1 }),
      makeEvent({ userId: 'u1', nickname: 'A', point: /** @type {any} */ (undefined), capturedAt: NOW + 2 })
    ];
    const r = aggregateGiftSenderTotals(events);
    expect(r).toHaveLength(1);
    expect(r[0].totalPoints).toBe(100);
    expect(r[0].throwCount).toBe(3);
  });

  it('uid 行は userKey に実 uid を保持（後段でリンク化される）', () => {
    const events = [makeEvent({ userId: '4046119', nickname: 'タロウ', point: 10, capturedAt: NOW })];
    const r = aggregateGiftSenderTotals(events);
    expect(r[0].userKey).toBe('4046119');
    expect(r[0].nickname).toBe('タロウ');
  });

  it('プレースホルダ nick（… のみ等）は空に正規化（表示は u/<uid> へ）', () => {
    const events = [
      makeEvent({ userId: '46650056', nickname: '...', point: 600, capturedAt: NOW })
    ];
    const r = aggregateGiftSenderTotals(events);
    expect(r).toHaveLength(1);
    expect(r[0].nickname).toBe('');
    expect(r[0].totalPoints).toBe(600);
  });
});

/**
 * @param {Partial<import('./giftEventStore.js').StoredGiftEvent>} overrides
 */
function makeEvent(overrides) {
  return {
    userId: '',
    nickname: '',
    itemId: '',
    itemName: '',
    point: 0,
    message: '',
    contributionRank: null,
    capturedAt: NOW,
    ...overrides
  };
}

describe('appendGiftEvents: 同じ1回のギフトを NDGR とコメント本文の両方から足さない', () => {
  // NDGR のギフト(番号・アイテムIDつき)と、コメント欄の「○○さんがギフト「…（Npt）」を贈りました」
  // (番号もアイテムIDも無い)は同じ1回の投げ。両方を足すと、送り主が2人に分かれ回数とptが倍になる。
  const ndgr = { userId: '12345678', nickname: 'エマ', itemId: 'megaphone_yellow', itemName: '応援メガホン 黄', point: 10 };
  const fromText = { userId: '', nickname: 'エマ', itemName: '応援メガホン 黄', point: 10 };

  it('NDGR が先に届いたあと、同じ投げのコメント本文は足さない', () => {
    const first = appendGiftEvents([], [ndgr], NOW);
    const second = appendGiftEvents(first.next, [fromText], NOW + 2_000);
    expect(second.next).toHaveLength(1);
    expect(second.added).toEqual([]);
    // 件数は増えないが「この NDGR はもう本文の写しと組になった」印を保存する(次の本文は2回目として数える #1332)。
    expect(second.storageTouched).toBe(true);
    expect(second.next[0]).toMatchObject({ userId: '12345678', pairedWithText: true });
    const totals = aggregateGiftSenderTotals(second.next);
    expect(totals.map((t) => [t.userKey, t.totalPoints, t.throwCount])).toEqual([['12345678', 10, 1]]);
  });

  it('コメント本文が先に届いたら、あとの NDGR で番号を補い、1件のままにする', () => {
    const first = appendGiftEvents([], [fromText], NOW);
    const second = appendGiftEvents(first.next, [ndgr], NOW + 2_000);
    expect(second.next).toHaveLength(1);
    expect(second.storageTouched).toBe(true);
    expect(second.next[0]).toMatchObject({ userId: '12345678', itemId: 'megaphone_yellow', point: 10, capturedAt: NOW });
    const totals = aggregateGiftSenderTotals(second.next);
    expect(totals.map((t) => [t.userKey, t.totalPoints, t.throwCount])).toEqual([['12345678', 10, 1]]);
  });

  it('匿名(名無し)のギフトも、NDGR の名前が空でも1件にする', () => {
    const anonNdgr = { userId: '', nickname: '', itemId: 'megaphone_blue', itemName: '応援メガホン 青', point: 5 };
    const anonText = { userId: '', nickname: '名無し', itemName: '応援メガホン 青', point: 5 };
    const first = appendGiftEvents([], [anonNdgr], NOW);
    const second = appendGiftEvents(first.next, [anonText], NOW + 1_000);
    expect(second.next).toHaveLength(1);
    expect(aggregateGiftSenderTotals(second.next).map((t) => t.throwCount)).toEqual([1]);
  });

  it('同じ人が同じギフトを2回投げたら(NDGR が2件)、2回とも数える', () => {
    const first = appendGiftEvents([], [fromText], NOW);
    const second = appendGiftEvents(first.next, [ndgr, ndgr], NOW + 1_000);
    expect(second.next).toHaveLength(2);
    expect(aggregateGiftSenderTotals(second.next).map((t) => [t.totalPoints, t.throwCount])).toEqual([[20, 2]]);
  });

  it('アイテムやptが違えば別の投げとして足す', () => {
    const first = appendGiftEvents([], [ndgr], NOW);
    const other = appendGiftEvents(first.next, [{ ...fromText, point: 50, itemName: '応援メガホン 赤' }], NOW + 1_000);
    expect(other.next).toHaveLength(2);
  });

  it('時間が大きく離れたコメント本文は別の投げとして足す', () => {
    const first = appendGiftEvents([], [ndgr], NOW);
    const later = appendGiftEvents(first.next, [fromText], NOW + 10 * 60_000);
    expect(later.next).toHaveLength(2);
  });
});

describe('appendGiftEvents の再送(同じ meta.id)の扱い', () => {
  const g = { userId: '111', nickname: 'A', itemId: 'stamp_x', itemName: 'ハート', point: 100 };

  it('再接続で同じ meta.id のギフトがもう一度届いても、1件のまま', () => {
    const first = appendGiftEvents([], [{ ...g, messageId: 'm1' }], NOW);
    const replay = appendGiftEvents(first.next, [{ ...g, messageId: 'm1' }], NOW + 30_000);
    expect(replay.next).toHaveLength(1);
    expect(replay.storageTouched).toBe(false);
    expect(replay.next[0].messageId).toBe('m1');
  });

  it('同じ1回の中に同じ meta.id が2つ並んでも1件', () => {
    const r = appendGiftEvents([], [{ ...g, messageId: 'm1' }, { ...g, messageId: 'm1' }], NOW);
    expect(r.next).toHaveLength(1);
  });

  it('同じ人が同じギフトを2回投げた(meta.id が別)ときは2件とも残す', () => {
    const r = appendGiftEvents([], [{ ...g, messageId: 'm1' }, { ...g, messageId: 'm2' }], NOW);
    expect(r.next).toHaveLength(2);
  });

  it('meta.id が無いギフトは今までどおり、同じ内容でも2件とも残す', () => {
    const r = appendGiftEvents([], [g, g], NOW);
    expect(r.next).toHaveLength(2);
    expect('messageId' in r.next[0]).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 性質テスト(2026-12-14): ギフトの記録が「再送で二重にならない・届く順で数が変わらない・消えない」ことを固定する。
//   乱数は種つき(毎回同じ)。動作は変えていない。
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

describe('appendGiftEvents の性質', () => {
  /** meta.id つきの NDGR ギフトを n 件(どれも別の投げ)。 */
  const uniqueThrows = (n) =>
    Array.from({ length: n }, (_, i) => ({
      userId: String(100 + (i % 4)),
      nickname: `U${i % 4}`,
      itemId: `item_${i % 3}`,
      itemName: `アイテム${i % 3}`,
      point: 10 * ((i % 5) + 1),
      messageId: `m${i}`
    }));

  it('★再接続でばらばらに何度も届いても、別の投げはちょうど1件ずつ・合計 pt は投げた分だけ', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const rnd = seededRandom(seed);
      const throws = uniqueThrows(12);
      // 一部を何度も送り直し、順もばらばらにした受信列を、ばらばらの区切りで足していく。
      const stream = [...throws, ...throws.filter(() => rnd() < 0.5), ...throws.filter(() => rnd() < 0.3)].sort(() => rnd() - 0.5);
      let events = /** @type {any[]} */ ([]);
      for (let i = 0; i < stream.length; ) {
        const step = 1 + Math.floor(rnd() * 5);
        events = appendGiftEvents(events, stream.slice(i, i + step), NOW + i * 1000).next;
        i += step;
      }
      expect(events.map((e) => e.messageId).sort(), `seed=${seed}`).toEqual(throws.map((t) => t.messageId).sort());
      expect(summarizeGiftEvents(events).totalPoints, `seed=${seed}`).toBe(throws.reduce((s, t) => s + t.point, 0));
    }
  });

  it('★同じ受信をもう一度足しても変わらない(書き込み不要・同じ配列を返す)', () => {
    const first = appendGiftEvents([], uniqueThrows(6), NOW);
    const again = appendGiftEvents(first.next, uniqueThrows(6), NOW + 5_000);
    expect(again.storageTouched).toBe(false);
    expect(again.added).toEqual([]);
    expect(again.next).toBe(first.next);
  });

  it('★1回の投げは、NDGR とコメント本文がどの順・どのまとまりで届いても1件(送り主・回数・pt が同じ)', () => {
    const ndgr = { userId: '12345678', nickname: 'エマ', itemId: 'megaphone_yellow', itemName: '応援メガホン 黄', point: 10, messageId: 'mm1' };
    const fromText = { userId: '', nickname: 'エマ', itemName: '応援メガホン 黄', point: 10 };
    const arrangements = [
      () => appendGiftEvents(appendGiftEvents([], [ndgr], NOW).next, [fromText], NOW + 1_000).next,
      () => appendGiftEvents(appendGiftEvents([], [fromText], NOW).next, [ndgr], NOW + 1_000).next,
      () => appendGiftEvents([], [ndgr, fromText], NOW).next,
      () => appendGiftEvents([], [fromText, ndgr], NOW).next,
      // 補ったあとに NDGR が再送されても1件のまま
      () => appendGiftEvents(appendGiftEvents([], [fromText, ndgr], NOW).next, [ndgr], NOW + 2_000).next
    ];
    for (const run of arrangements) {
      const events = run();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ userId: '12345678', itemId: 'megaphone_yellow', messageId: 'mm1' });
      expect(aggregateGiftSenderTotals(events).map((t) => [t.userKey, t.totalPoints, t.throwCount])).toEqual([['12345678', 10, 1]]);
    }
  });

  it('コメント本文の1件を NDGR で補うときは、先に入れた時刻を残す(並び順が動かない)', () => {
    // 匿名の投げ: NDGR は名前が空、本文側は「名無し」。補ったあとの名前は本文側の「名無し」を残す。
    const fromText = { userId: '', nickname: '名無し', itemName: '応援メガホン 黄', point: 10 };
    const other = { userId: '9', nickname: 'B', itemId: 'x', itemName: 'スター', point: 1, messageId: 'o1' };
    const first = appendGiftEvents([], [fromText, other], NOW);
    const second = appendGiftEvents(first.next, [{ userId: '', nickname: '', itemId: 'mg', itemName: '応援メガホン 黄', point: 10, messageId: 'mm2' }], NOW + 60_000);
    expect(second.next.map((e) => e.messageId)).toEqual(['mm2', 'o1']);
    expect(second.next[0]).toMatchObject({ capturedAt: NOW, nickname: '名無し', itemId: 'mg' });
    expect(second.added).toEqual([]);
    expect(second.storageTouched).toBe(true);
  });

  it('引数の配列もその中の記録も書き換えない(凍らせても投げない・元の配列は同じ中身のまま)', () => {
    const fromText = Object.freeze({ userId: '', nickname: 'エマ', itemName: '応援メガホン 黄', point: 10, itemId: '', message: '', contributionRank: null, capturedAt: NOW });
    const existing = Object.freeze([fromText]);
    const before = structuredClone(existing);
    const r = appendGiftEvents(/** @type {any} */ (existing), [{ userId: '1', itemId: 'mg', itemName: '応援メガホン 黄', nickname: 'エマ', point: 10, messageId: 'z' }], NOW + 1_000);
    expect(r.next).toHaveLength(1);
    expect(existing).toEqual(before);
  });

  it('上限で古いものを削ったあとも、残っている投げの再送は足さない', () => {
    const throws = uniqueThrows(5);
    const r = appendGiftEvents([], throws, NOW, 3);
    expect(r.next.map((e) => e.messageId)).toEqual(['m2', 'm3', 'm4']);
    const replay = appendGiftEvents(r.next, throws.slice(2), NOW + 1_000, 3);
    expect(replay.storageTouched).toBe(false);
    expect(replay.next).toBe(r.next);
  });

  // issue #1332: NDGR の1件目が先に届くと、同じ人・同じギフトの「2回目」のコメント本文ギフトまで1件目の写しとみなして捨てていた。
  //   NDGR の2件目を取りこぼした(再接続のすき間など)とき、本文が先なら2回、NDGR が先だと1回になっていた。
  //   NDGR 1件と本文1件を1対1で組にすることで、届く順に関係なく2回と数える。
  it('NDGR が先でも、同じ人の同じギフトのコメント本文が2回あれば2回と数える(届く順で件数・pt が変わらない)', () => {
    const ndgr1 = { userId: '12345678', nickname: 'エマ', itemId: 'megaphone_yellow', itemName: '応援メガホン 黄', point: 10, messageId: 'k1' };
    const text = { userId: '', nickname: 'エマ', itemName: '応援メガホン 黄', point: 10 };
    const textFirst = appendGiftEvents([], [text, text, ndgr1], NOW).next;
    const ndgrFirst = appendGiftEvents([], [ndgr1, text, text], NOW).next;
    expect(summarizeGiftEvents(textFirst)).toMatchObject({ totalEvents: 2, totalPoints: 20 });
    expect(summarizeGiftEvents(ndgrFirst)).toMatchObject({ totalEvents: 2, totalPoints: 20 });
    // 2回とも同じ人(エマ = 12345678)の投げとして数える(送り主が2人に分かれない)。
    for (const events of [textFirst, ndgrFirst]) {
      expect(aggregateGiftSenderTotals(events).map((t) => [t.userKey, t.totalPoints, t.throwCount])).toEqual([['12345678', 20, 2]]);
    }
  });

  it('組にならなかった本文の1件も、あとから NDGR の2件目が届けばそれと組になる(3件にならない)', () => {
    const ndgr1 = { userId: '12345678', nickname: 'エマ', itemId: 'megaphone_yellow', itemName: '応援メガホン 黄', point: 10, messageId: 'k1' };
    const ndgr2 = { ...ndgr1, messageId: 'k2' };
    const text = { userId: '', nickname: 'エマ', itemName: '応援メガホン 黄', point: 10 };
    const first = appendGiftEvents([], [ndgr1, text, text], NOW).next;
    const late = appendGiftEvents(first, [ndgr2], NOW + 30_000).next;
    expect(late.map((e) => e.messageId).sort()).toEqual(['k1', 'k2']);
    expect(summarizeGiftEvents(late)).toMatchObject({ totalEvents: 2, totalPoints: 20, uniqueSenders: 1 });
  });

  it('同じ名前の別人が同じギフトを投げていたら、組にならなかった本文の1件はどちらの人にも決めつけない', () => {
    const a = { userId: '1', nickname: 'エマ', itemId: 'mg', itemName: '応援メガホン 黄', point: 10, messageId: 'a1' };
    const b = { userId: '2', nickname: 'エマ', itemId: 'mg', itemName: '応援メガホン 黄', point: 10, messageId: 'b1' };
    const text = { userId: '', nickname: 'エマ', itemName: '応援メガホン 黄', point: 10 };
    const events = appendGiftEvents([], [a, text, text, text, b], NOW).next;
    expect(summarizeGiftEvents(events)).toMatchObject({ totalEvents: 3, totalPoints: 30 });
    expect(events.filter((e) => !e.messageId).map((e) => e.userId)).toEqual(['']);
  });
});

describe('appendGiftEvents: NDGR とコメント本文は1対1で組になり、届く順で結果が変わらない(#1332)', () => {
  /** @template T @param {T[]} arr @returns {T[][]} */
  const permutations = (arr) =>
    arr.length <= 1 ? [arr] : arr.flatMap((v, i) => permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map((rest) => [v, ...rest]));

  const item = { itemName: '応援メガホン 黄', point: 10 };
  /** @param {string} id */
  const ndgr = (id) => ({ userId: '12345678', nickname: 'エマ', itemId: 'megaphone_yellow', ...item, messageId: id });
  const text = () => ({ userId: '', nickname: 'エマ', ...item });
  /** @param {string} id */
  const anonNdgr = (id) => ({ userId: '', nickname: '', itemId: 'megaphone_yellow', ...item, messageId: id });
  const anonText = () => ({ userId: '', nickname: '名無し', ...item });

  /** 届く順のほか、1件ずつ・まとめて・2つに分けて、の3通りで足す。 */
  const runAll = (/** @type {any[]} */ order) => [
    appendGiftEvents([], order, NOW).next,
    order.reduce((acc, ev, i) => appendGiftEvents(acc, [ev], NOW + i * 1_000).next, /** @type {any[]} */ ([])),
    appendGiftEvents(appendGiftEvents([], order.slice(0, 1), NOW).next, order.slice(1), NOW + 1_000).next
  ];

  /** 並びに依存しない形(送り主・回数・pt と、残った meta.id)。 */
  const shape = (/** @type {any[]} */ events) => ({
    summary: summarizeGiftEvents(events),
    senders: aggregateGiftSenderTotals(events).map((t) => [t.userKey, t.totalPoints, t.throwCount]),
    messageIds: events.map((e) => e.messageId || '').sort()
  });

  const cases = [
    { name: 'NDGR 1・本文 1', items: [ndgr('k1'), text()], events: 1, sender: '12345678' },
    { name: 'NDGR 1・本文 2', items: [ndgr('k1'), text(), text()], events: 2, sender: '12345678' },
    { name: 'NDGR 2・本文 1', items: [ndgr('k1'), ndgr('k2'), text()], events: 2, sender: '12345678' },
    { name: 'NDGR 2・本文 2', items: [ndgr('k1'), ndgr('k2'), text(), text()], events: 2, sender: '12345678' },
    { name: 'NDGR 1・本文 3', items: [ndgr('k1'), text(), text(), text()], events: 3, sender: '12345678' },
    { name: 'NDGR 2・本文 3', items: [ndgr('k1'), ndgr('k2'), text(), text(), text()], events: 3, sender: '12345678' },
    { name: '匿名 NDGR 1・名無し本文 2', items: [anonNdgr('a1'), anonText(), anonText()], events: 2, sender: '__gift_sender_名無し' }
  ];

  for (const c of cases) {
    it(`★${c.name}: どの順・どのまとまりで届いても件数 = max(NDGR, 本文)・送り主は1人`, () => {
      const orders = permutations(c.items);
      const expected = shape(appendGiftEvents([], c.items, NOW).next);
      expect(expected.summary).toMatchObject({ totalEvents: c.events, totalPoints: 10 * c.events });
      expect(expected.senders).toEqual([[c.sender, 10 * c.events, c.events]]);
      for (const order of orders) {
        for (const events of runAll(order)) {
          expect(shape(events), JSON.stringify(order.map((e) => e.messageId || 'text'))).toEqual(expected);
        }
      }
    });
  }
});
