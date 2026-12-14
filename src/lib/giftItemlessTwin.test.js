import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  appendGiftEvents,
  aggregateGiftSenderTotals,
  giftThrowIdentityKey,
  isItemlessGiftTwin,
  ITEMLESS_GIFT_TWIN_WINDOW_MS,
  summarizeGiftEvents
} from './giftEventStore.js';
import { createItemlessGiftHold, takeItemlessGiftTwins, emptyItemlessHoldState } from './giftItemlessHold.js';
import { pickAppendedComeviewSnapshotRows } from './comeviewInstantRender.js';

/**
 * #1334・#1344: 実配信(v0.1.2467)では1回の投げごとに NDGR が2件送ってくる。
 *   1件目: itemId:"" / itemName:"" / 同じ pt / 同じ送り主 / meta.id M1
 *   2件目: 50〜220ms 後、本当の itemId / itemName / 同じ pt / 同じ送り主 / meta.id M2
 * 両方を保存すると回数・pt が倍になり、コメビュの行・会場の演出・声も2回出ていた。
 */
const NOW = 1_765_700_000_000;
const REAL_GAPS = [50, 130, 152, 217];

const named = {
  itemless: (/** @type {string} */ id) => ({ userId: '98765', nickname: '暇人', itemId: '', itemName: '', point: 600, messageId: id }),
  full: (/** @type {string} */ id) => ({ userId: '98765', nickname: '暇人', itemId: 'shark', itemName: 'ホホジロザメ', point: 600, messageId: id }),
  text: () => ({ userId: '', nickname: '暇人', itemName: 'ホホジロザメ', point: 600 })
};
const anon = {
  itemless: (/** @type {string} */ id) => ({ userId: '', nickname: '名無し', itemId: '', itemName: '', point: 500, messageId: id }),
  full: (/** @type {string} */ id) => ({ userId: '', nickname: '', itemId: 'rain', itemName: 'れいん思考中…', point: 500, messageId: id }),
  text: () => ({ userId: '', nickname: '名無し', itemName: 'れいん思考中…', point: 500 })
};

/** 1件ずつ、届いた時刻どおりに保存する。 @param {Array<[any, number]>} arrivals */
const storeOneByOne = (arrivals) =>
  arrivals.reduce((acc, [ev, at]) => appendGiftEvents(acc, [ev], at).next, /** @type {any[]} */ ([]));

/** @template T @param {T[]} arr @returns {T[][]} */
const permutations = (arr) =>
  arr.length <= 1 ? [arr] : arr.flatMap((v, i) => permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map((rest) => [v, ...rest]));

/** @param {any[]} events */
const shape = (events) => ({
  summary: summarizeGiftEvents(events),
  senders: aggregateGiftSenderTotals(events).map((t) => [t.userKey, t.totalPoints, t.throwCount])
});

describe('isItemlessGiftTwin: アイテム無しの1件と片割れの決まり(1か所)', () => {
  it('同じ人・同じ pt・2秒以内なら片割れ', () => {
    for (const gap of REAL_GAPS) {
      expect(isItemlessGiftTwin(named.itemless('M1'), named.full('M2'), NOW, NOW + gap)).toBe(true);
      expect(isItemlessGiftTwin(named.itemless('M1'), named.full('M2'), NOW + gap, NOW)).toBe(true);
    }
    expect(ITEMLESS_GIFT_TWIN_WINDOW_MS).toBe(2_000);
  });
  it('3秒離れた投げ直し・pt 違い・別の人は片割れではない', () => {
    expect(isItemlessGiftTwin(named.itemless('M1'), named.full('M2'), NOW, NOW + 3_000)).toBe(false);
    expect(isItemlessGiftTwin(named.itemless('M1'), { ...named.full('M2'), point: 10 }, NOW, NOW)).toBe(false);
    expect(isItemlessGiftTwin(named.itemless('M1'), { ...named.full('M2'), userId: '11111' }, NOW, NOW)).toBe(false);
    expect(isItemlessGiftTwin({ ...named.itemless('M1'), userId: '' }, { ...named.full('M2'), userId: '', nickname: 'てんわ' }, NOW, NOW)).toBe(false);
  });
  it('匿名は名前が空でも「名無し」でも同じ人とみなす', () => {
    expect(isItemlessGiftTwin(anon.itemless('M1'), anon.full('M2'), NOW, NOW + 217)).toBe(true);
    expect(isItemlessGiftTwin({ ...anon.itemless('M1'), nickname: '' }, { ...anon.full('M2'), nickname: '名無し' }, NOW, NOW)).toBe(true);
  });
  it('片割れの側がアイテム無しなら組にしない', () => {
    expect(isItemlessGiftTwin(named.itemless('M1'), named.itemless('M2'), NOW, NOW)).toBe(false);
  });
});

describe('appendGiftEvents: 1回の投げの2件(アイテム無し+アイテム付き)を1件にする(#1334)', () => {
  for (const sender of [
    { name: '記名', g: named, userKey: '98765', item: 'ホホジロザメ', pt: 600 },
    { name: '匿名(名無し)', g: anon, userKey: '__gift_sender_名無し', item: 'れいん思考中…', pt: 500 }
  ]) {
    for (const gap of REAL_GAPS) {
      it(`★${sender.name}: +${gap}ms の2件はどちらが先でも1件・本当のアイテム名・pt は1回分`, () => {
        const itemlessFirst = storeOneByOne([[sender.g.itemless('M1'), NOW], [sender.g.full('M2'), NOW + gap]]);
        const fullFirst = storeOneByOne([[sender.g.full('M2'), NOW], [sender.g.itemless('M1'), NOW + gap]]);
        const sameBatch = appendGiftEvents([], [sender.g.itemless('M1'), sender.g.full('M2')], NOW).next;
        for (const events of [itemlessFirst, fullFirst, sameBatch]) {
          expect(events).toHaveLength(1);
          expect(events[0].itemName).toBe(sender.item);
          expect(shape(events).senders).toEqual([[sender.userKey, sender.pt, 1]]);
        }
      });
    }

    it(`★${sender.name}: 2件とコメント本文がどの順で届いても1件`, () => {
      const items = [sender.g.itemless('M1'), sender.g.full('M2'), sender.g.text()];
      for (const gap of REAL_GAPS) {
        for (const order of permutations(items)) {
          const events = storeOneByOne(order.map((ev, i) => [ev, NOW + i * gap]));
          const label = `${gap}ms ${order.map((e) => e.messageId || 'text').join(',')}`;
          expect(shape(events).senders, label).toEqual([[sender.userKey, sender.pt, 1]]);
          expect(events[0].itemName, label).toBe(sender.item);
          // まとめて1回で届いても同じ
          expect(shape(appendGiftEvents([], order, NOW).next), label).toEqual(shape(events));
        }
      }
    });
  }

  it('★同じ人が同じギフトを3秒間隔で2回投げたら2回(4件の NDGR → 2件・600pt)', () => {
    const lobster = (/** @type {string} */ id, /** @type {boolean} */ hasItem) => ({
      userId: '24680', nickname: 'れい', itemId: hasItem ? 'lobster' : '', itemName: hasItem ? 'ロブスター' : '', point: 300, messageId: id
    });
    const runs = [
      // アイテム無しが先
      [[lobster('a1', false), NOW], [lobster('b1', true), NOW + 130], [lobster('a2', false), NOW + 3_000], [lobster('b2', true), NOW + 3_130]],
      // アイテム付きが先
      [[lobster('b1', true), NOW], [lobster('a1', false), NOW + 152], [lobster('b2', true), NOW + 3_000], [lobster('a2', false), NOW + 3_152]],
      // 2回目のアイテム無しが1回目のアイテム付きより先に届く並び
      [[lobster('a1', false), NOW], [lobster('b1', true), NOW + 217], [lobster('a2', false), NOW + 3_000], [lobster('b2', true), NOW + 3_050]]
    ];
    for (const run of runs) {
      const events = storeOneByOne(/** @type {any} */ (run));
      expect(summarizeGiftEvents(events)).toMatchObject({ totalEvents: 2, totalPoints: 600 });
      expect(events.map((e) => e.itemName)).toEqual(['ロブスター', 'ロブスター']);
      // あとからコメント本文が2つ届いても2回のまま
      const after = appendGiftEvents(events, [{ userId: '', nickname: 'れい', itemName: 'ロブスター', point: 300 }, { userId: '', nickname: 'れい', itemName: 'ロブスター', point: 300 }], NOW + 8_000).next;
      expect(summarizeGiftEvents(after)).toMatchObject({ totalEvents: 2, totalPoints: 600 });
    }
  });

  it('コメント本文が数秒先に届いていても、あとの2件と合わせて1件', () => {
    const events = storeOneByOne([[named.text(), NOW], [named.itemless('M1'), NOW + 5_000], [named.full('M2'), NOW + 5_130]]);
    expect(shape(events).senders).toEqual([['98765', 600, 1]]);
    expect(events[0]).toMatchObject({ itemName: 'ホホジロザメ', capturedAt: NOW, pairedWithText: true });
  });

  it('★アイテム無しの1件しか届かなくても1回と数える', () => {
    const events = appendGiftEvents([], [named.itemless('M1')], NOW).next;
    expect(summarizeGiftEvents(events)).toMatchObject({ totalEvents: 1, totalPoints: 600 });
    // 片割れの来ないまま2秒より後に別の投げ(アイテム付き)が来たら、それは別の1回
    const later = appendGiftEvents(events, [named.full('M9')], NOW + 2_500).next;
    expect(summarizeGiftEvents(later)).toMatchObject({ totalEvents: 2, totalPoints: 1_200 });
  });

  it('アイテム無しの1件にあとからコメント本文が来たら、アイテム名を補って1件のまま(会場・コメビュの鍵は変わらない)', () => {
    const first = appendGiftEvents([], [named.itemless('M1')], NOW).next;
    const keyBefore = giftThrowIdentityKey(first[0]);
    const after = appendGiftEvents(first, [named.text()], NOW + 5_000).next;
    expect(after).toHaveLength(1);
    expect(after[0].itemName).toBe('ホホジロザメ');
    expect(giftThrowIdentityKey(after[0])).toBe(keyBefore);
  });

  it('アイテム無しの1件を先に保存して片割れが組み込まれても、会場・コメビュの鍵は最初のまま', () => {
    const first = appendGiftEvents([], [named.itemless('M1')], NOW).next;
    const keyBefore = giftThrowIdentityKey(first[0]);
    const merged = appendGiftEvents(first, [named.full('M2')], NOW + 130).next;
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ itemId: 'shark', itemName: 'ホホジロザメ', messageId: 'M2', itemlessMessageId: 'M1', capturedAt: NOW });
    expect(giftThrowIdentityKey(merged[0])).toBe(keyBefore);
    expect(pickAppendedComeviewSnapshotRows(first, merged, 'gift')).toEqual([]);
  });

  it('アイテム付きが先なら、あとのアイテム無しの1件で鍵も行も変わらない', () => {
    const first = appendGiftEvents([], [named.full('M2')], NOW).next;
    const after = appendGiftEvents(first, [named.itemless('M1')], NOW + 130).next;
    expect(after).toHaveLength(1);
    expect(giftThrowIdentityKey(after[0])).toBe(giftThrowIdentityKey(first[0]));
    expect(pickAppendedComeviewSnapshotRows(first, after, 'gift')).toEqual([]);
  });

  it('組み込んだ2件のどちらの再送(同じ meta.id)も足さない', () => {
    const events = storeOneByOne([[named.itemless('M1'), NOW], [named.full('M2'), NOW + 130]]);
    for (const resend of [named.itemless('M1'), named.full('M2')]) {
      const r = appendGiftEvents(events, [resend], NOW + 10_000);
      expect(r.storageTouched).toBe(false);
    }
    const reversed = storeOneByOne([[named.full('M2'), NOW], [named.itemless('M1'), NOW + 130]]);
    expect(appendGiftEvents(reversed, [named.itemless('M1')], NOW + 10_000).storageTouched).toBe(false);
  });
});

describe('giftItemlessHold: 保存の前にアイテム無しの1件を少し待たせる(コメビュ・会場に「ギフト」の行を出さない)', () => {
  it('アイテム無し→アイテム付き: アイテム無しは保存せず、アイテム付きに番号を残す', () => {
    let st = emptyItemlessHoldState();
    const a = takeItemlessGiftTwins(st, 'lv1', [named.itemless('M1')], NOW);
    expect(a.pass).toEqual([]);
    st = a.state;
    const b = takeItemlessGiftTwins(st, 'lv1', [named.full('M2')], NOW + 130);
    expect(b.pass).toEqual([{ ...named.full('M2'), mergedItemless: true, itemlessMessageId: 'M1' }]);
    expect(b.state.held).toEqual([]);
  });

  it('アイテム付き→アイテム無し: あとのアイテム無しは捨てる', () => {
    const a = takeItemlessGiftTwins(emptyItemlessHoldState(), 'lv1', [anon.full('M2')], NOW);
    expect(a.pass).toEqual([anon.full('M2')]);
    const b = takeItemlessGiftTwins(a.state, 'lv1', [anon.itemless('M1')], NOW + 217);
    expect(b.pass).toEqual([]);
    expect(b.state.held).toEqual([]);
  });

  it('別の配信の片割れとは組にしない', () => {
    const a = takeItemlessGiftTwins(emptyItemlessHoldState(), 'lv1', [named.itemless('M1')], NOW);
    const b = takeItemlessGiftTwins(a.state, 'lv2', [named.full('M2')], NOW + 50);
    expect(b.pass).toEqual([named.full('M2')]);
    expect(b.state.held).toHaveLength(1);
  });

  it('★片割れが来なければ、待ったあとで1回として保存する(届いた時刻のまま)', () => {
    /** @type {Array<() => void>} */
    const timers = [];
    let clock = NOW;
    const flushed = vi.fn();
    const hold = createItemlessGiftHold({ onFlush: flushed, now: () => clock, setTimer: (fn) => timers.push(fn) });
    expect(hold.take('lv1', [named.itemless('M1')])).toEqual([]);
    expect(hold.heldCount()).toBe(1);
    clock = NOW + ITEMLESS_GIFT_TWIN_WINDOW_MS;
    timers.shift()?.();
    expect(flushed).toHaveBeenCalledWith('lv1', [named.itemless('M1')], NOW);
    expect(hold.heldCount()).toBe(0);
  });

  it('★取り込み口→保存→コメビュ・会場: どちらの順・実際の間隔でも、行と演出の鍵は1つ・本当のアイテム名', () => {
    for (const gap of REAL_GAPS) {
      for (const order of [['itemless', 'full'], ['full', 'itemless']]) {
        /** @type {Array<() => void>} */
        const timers = [];
        let clock = NOW;
        /** @type {any[]} */
        let stored = [];
        /** @type {string[]} */
        const comeviewRows = [];
        const venueKeys = new Set();
        let venueThrows = 0;
        const save = (/** @type {any[]} */ events, /** @type {number} */ at) => {
          const prev = stored;
          stored = appendGiftEvents(stored, events, at).next;
          // コメビュは前回との差分だけ行にする・会場は giftThrowIdentityKey で投げ済みを見る(同じ決まり)
          for (const row of pickAppendedComeviewSnapshotRows(prev, stored, 'gift')) comeviewRows.push(String(row.itemName));
          for (const ev of stored) {
            const k = giftThrowIdentityKey(ev);
            if (venueKeys.has(k)) continue;
            venueKeys.add(k);
            venueThrows += 1;
          }
        };
        const hold = createItemlessGiftHold({ onFlush: (_lv, evs, at) => save(evs, at), now: () => clock, setTimer: (fn) => timers.push(fn) });
        for (const [i, kind] of order.entries()) {
          clock = NOW + i * gap;
          const ev = kind === 'full' ? named.full('M2') : named.itemless('M1');
          const pass = hold.take('lv1', [ev]);
          if (pass.length) save(pass, clock);
        }
        clock = NOW + 10_000;
        while (timers.length) timers.shift()?.();
        expect(stored, `${gap} ${order}`).toHaveLength(1);
        expect(comeviewRows, `${gap} ${order}`).toEqual(['ホホジロザメ']);
        expect(venueThrows, `${gap} ${order}`).toBe(1);
      }
    }
  });
});

describe('配線: 取り込み口・コメビュ・会場が同じ決まりを使う', () => {
  const read = (/** @type {string} */ p) => fs.readFileSync(path.resolve(p), 'utf8').split('\r\n').join('\n');

  it('★content-entry は NDGR のギフトを取り込み口(giftItemlessHold)に通してから保存し、待った1件も同じ保存関数で書く', () => {
    const src = read('src/extension/content-entry.js');
    expect(src).toMatch(/import \{ createItemlessGiftHold \} from '\.\.\/lib\/giftItemlessHold\.js';/);
    expect(src).toMatch(/const ndgrGiftItemlessHold = createItemlessGiftHold\(\{ onFlush: writeNdgrGiftUsers \}\);/);
    const at = src.indexOf("if (e.data.type === 'NLS_INTERCEPT_GIFT_USERS') {");
    const body = src.slice(at, src.indexOf("if (e.data.type === 'NLS_INTERCEPT_COMMENT_POST') {", at));
    expect(body).toMatch(/const pass = ndgrGiftItemlessHold\.take\(liveId, raw\);/);
    expect(body).toMatch(/writeNdgrGiftUsers\(liveId, pass, Date\.now\(\)\)/);
    // 生の raw をそのまま保存していない
    expect(body).not.toMatch(/appendGiftEvents\(existing, raw/);
  });

  it('★取り込み口は保存と同じ isItemlessGiftTwin を使う', () => {
    expect(read('src/lib/giftItemlessHold.js')).toMatch(/import \{ ITEMLESS_GIFT_TWIN_WINDOW_MS, isItemlessGiftEvent, isItemlessGiftTwin \} from '\.\/giftEventStore\.js';/);
  });

  it('★会場とコメビュは「もう出したか」を giftEventStore.giftThrowIdentityKey で見る', () => {
    const venue = read('src/extension/venueBar.js');
    expect(venue).toMatch(/import \{ giftThrowIdentityKey \} from '\.\.\/lib\/giftEventStore\.js';/);
    expect(venue).toMatch(/const key = giftThrowIdentityKey\(ev\); if \(thrownGiftEventKeys\.has\(key\)\) continue;/);
    const comeview = read('src/lib/comeviewInstantRender.js');
    expect(comeview).toMatch(/import \{ giftThrowIdentityKey \} from '\.\/giftEventStore\.js';/);
    expect(comeview).toMatch(/return `g\$\{giftThrowIdentityKey\(source\)\}`;/);
  });
});
