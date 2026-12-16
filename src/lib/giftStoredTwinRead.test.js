import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  appendGiftEvents,
  aggregateGiftSenderTotals,
  summarizeGiftEvents,
  buildGiftHistoryFromEvents
} from './giftEventStore.js';
import { readStoredGiftEvents } from './giftItemlessCollapse.js';

/**
 * #1361 より前に保存されたギフト(nls_gift_events_<lv>)は、1回の投げが2件のまま残っている:
 *   1件目: NDGR が先に送る「アイテム無し」(itemId/itemName が空・pt と送り主は本物)
 *   2件目: 50〜220ms 後の本当のアイテム付き(同じ pt・同じ送り主・別の番号)
 * 保存は書き換えずに、読むところ1か所(readStoredGiftEvents)で1回=1件にそろえる。
 * 片割れの決まりは giftEventStore.isItemlessGiftTwin の1つだけ(ここに別の決まりを書かない)。
 */
const T0 = 1_760_000_000_000; // #1361 より前の放送

/** #1361 より前の appendGiftEvents が実際に残した形(normalizeGiftEvent の出力そのまま)。 */
const storedNamed = (at, gap, id) => [
  { userId: '98765', nickname: '暇人', itemId: '', itemName: '', point: 600, message: '', contributionRank: null, capturedAt: at, messageId: `${id}a` },
  { userId: '98765', nickname: '暇人', itemId: 'shark', itemName: 'ホホジロザメ', point: 600, message: '', contributionRank: null, capturedAt: at + gap, messageId: `${id}b` }
];
const storedAnon = (at, gap, id) => [
  { userId: '', nickname: '名無し', itemId: '', itemName: '', point: 500, message: '', contributionRank: null, capturedAt: at, messageId: `${id}a` },
  { userId: '', nickname: '', itemId: 'rain', itemName: 'れいん思考中…', point: 500, message: '', contributionRank: null, capturedAt: at + gap, messageId: `${id}b` }
];
/** 古い放送の保存(記名の人が2回、匿名の人が1回、それぞれ2件ずつ残っている)。 */
const oldBroadcast = () => [
  ...storedNamed(T0, 130, 'm1'),
  ...storedAnon(T0 + 60_000, 217, 'm2'),
  ...storedNamed(T0 + 120_000, 50, 'm3')
];

describe('過去の放送の保存(#1361 より前)は1回の投げが2件のまま', () => {
  it('前提: 読むところでそろえないと pt・回数が倍に見える(これが直したい不具合)', () => {
    const raw = oldBroadcast();
    expect(summarizeGiftEvents(raw)).toMatchObject({ totalEvents: 6, totalPoints: 3_400 });
    expect(aggregateGiftSenderTotals(raw)[0]).toMatchObject({ userKey: '98765', totalPoints: 2_400, throwCount: 4 });
  });
});

describe('readStoredGiftEvents: 保存されたギフトを読むときに1回=1件にそろえる', () => {
  it('★記名・匿名どちらも、2件のうちアイテム付きの1件だけを数える', () => {
    const events = readStoredGiftEvents(oldBroadcast());
    expect(events.map((e) => e.itemName)).toEqual(['ホホジロザメ', 'れいん思考中…', 'ホホジロザメ']);
    expect(summarizeGiftEvents(events)).toEqual({ totalEvents: 3, totalPoints: 1_700, uniqueSenders: 1 });
    expect(aggregateGiftSenderTotals(events).map((t) => [t.userKey, t.totalPoints, t.throwCount])).toEqual([
      ['98765', 1_200, 2],
      ['__gift_sender_名無し', 500, 1]
    ]);
    expect(buildGiftHistoryFromEvents(events, 10).map((h) => h.itemName)).not.toContain('');
  });

  it('アイテム付きの1件にはアイテム無しの番号を残す(どの2件をまとめたか後から分かる)', () => {
    const [first] = readStoredGiftEvents(storedNamed(T0, 130, 'm1'));
    expect(first).toMatchObject({ messageId: 'm1b', itemName: 'ホホジロザメ', mergedItemless: true, itemlessMessageId: 'm1a', capturedAt: T0 + 130 });
  });

  it('アイテム付きが先に保存されていても1件', () => {
    const [itemless, full] = storedNamed(T0, 130, 'm1');
    expect(readStoredGiftEvents([{ ...full, capturedAt: T0 }, { ...itemless, capturedAt: T0 + 130 }])).toHaveLength(1);
  });

  it('本文と組んだアイテム付き(ndgrAt)は NDGR が届いた時刻で比べる', () => {
    const [itemless, full] = storedNamed(T0, 130, 'm1');
    const textPaired = { ...full, capturedAt: T0 - 5_000, ndgrAt: T0 + 130, pairedWithText: true };
    expect(readStoredGiftEvents([textPaired, itemless])).toEqual([{ ...textPaired, mergedItemless: true, itemlessMessageId: 'm1a' }]);
  });

  it('★別々の2回は消さない: 両方アイテム付きなら、同じ人・同じ pt・同じ時刻でも2回', () => {
    const [, full] = storedNamed(T0, 0, 'm1');
    const twice = [full, { ...full, messageId: 'm9b', capturedAt: T0 + 100 }];
    expect(readStoredGiftEvents(twice)).toHaveLength(2);
  });

  it('別々の2回は消さない: アイテム無しが2件だけなら2回', () => {
    const [itemless] = storedNamed(T0, 0, 'm1');
    expect(readStoredGiftEvents([itemless, { ...itemless, messageId: 'm9a', capturedAt: T0 + 100 }])).toHaveLength(2);
  });

  it('別々の2回は消さない: 2秒より離れている・pt 違い・別の人', () => {
    const [itemless, full] = storedNamed(T0, 0, 'm1');
    expect(readStoredGiftEvents([itemless, { ...full, capturedAt: T0 + 3_000 }])).toHaveLength(2);
    expect(readStoredGiftEvents([itemless, { ...full, point: 10 }])).toHaveLength(2);
    expect(readStoredGiftEvents([itemless, { ...full, userId: '11111' }])).toHaveLength(2);
  });

  it('片割れが無いアイテム無しの1件は1回として残す', () => {
    const [itemless] = storedNamed(T0, 0, 'm1');
    expect(readStoredGiftEvents([itemless])).toEqual([itemless]);
  });

  it('同じ人が同じギフトを続けて2回投げた古い保存(4件)は2回', () => {
    const rows = [...storedNamed(T0, 130, 'm1'), ...storedNamed(T0 + 1_500, 130, 'm2')];
    const out = readStoredGiftEvents(rows);
    expect(out.map((e) => [e.messageId, e.itemlessMessageId])).toEqual([['m1b', 'm1a'], ['m2b', 'm2a']]);
  });

  it('#1361 以後の保存はそのまま(同じ中身・同じ並び)', () => {
    const at = T0;
    let stored = /** @type {any[]} */ ([]);
    const arrivals = [
      [{ userId: '98765', nickname: '暇人', itemId: '', itemName: '', point: 600, messageId: 'n1a' }, at],
      [{ userId: '98765', nickname: '暇人', itemId: 'shark', itemName: 'ホホジロザメ', point: 600, messageId: 'n1b' }, at + 130],
      [{ userId: '55555', nickname: 'てんわ', itemId: 'cake', itemName: 'ケーキ', point: 100, messageId: 'n2b' }, at + 9_000],
      [{ userId: '77777', nickname: 'ひとり', itemId: '', itemName: '', point: 30, messageId: 'n3a' }, at + 20_000]
    ];
    for (const [ev, t] of arrivals) stored = appendGiftEvents(stored, [ev], /** @type {number} */ (t)).next;
    expect(stored).toHaveLength(3);
    expect(readStoredGiftEvents(stored)).toEqual(stored);
  });

  it('2回通しても同じ(何度読んでも数が変わらない)', () => {
    const once = readStoredGiftEvents(oldBroadcast());
    expect(readStoredGiftEvents(once)).toEqual(once);
  });

  it('保存を書き換えない(渡した配列も中身もそのまま)', () => {
    const raw = oldBroadcast();
    const before = JSON.stringify(raw);
    readStoredGiftEvents(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });

  it('配列でないもの・壊れた要素は空・そのまま', () => {
    expect(readStoredGiftEvents(undefined)).toEqual([]);
    expect(readStoredGiftEvents(null)).toEqual([]);
    expect(readStoredGiftEvents({})).toEqual([]);
    expect(readStoredGiftEvents([null, 1])).toEqual([null, 1]);
  });
});

describe('メディアキット(過去の放送をまとめて読む)もギフト pt を1回分で数える', () => {
  it('★storage から読んだ古い放送の2件組を1回として集計に渡す', async () => {
    vi.resetModules();
    /** @type {any} */
    let seen = null;
    vi.doMock('./mediaKitStats.js', async (orig) => {
      const real = /** @type {any} */ (await orig());
      return {
        ...real,
        buildMediaKitStats: (/** @type {any} */ input) => {
          seen = input.giftEventsByLive;
          return real.buildMediaKitStats(input);
        }
      };
    });
    const { buildMediaKitDocument } = await import('./mediaKitExport.js');
    await buildMediaKitDocument({
      nowMs: T0 + 3_600_000,
      openDb: async () => /** @type {any} */ ({ close() {} }),
      listLiveIds: async () => ['lv100'],
      listSummaryForLive: async () => [],
      storageGet: async () => ({ nls_gift_events_lv100: oldBroadcast() }),
      readAllCommentsForLive: async () => [],
      withTimeout: async (p) => p,
      resolveProfileMap: async () => ({})
    });
    vi.doUnmock('./mediaKitStats.js');
    expect(seen.lv100.map((/** @type {any} */ e) => e.point)).toEqual([600, 500, 600]);
  });
});

describe('保存されたギフトを読むところは、みんな readStoredGiftEvents を通す(1か所の決まり)', () => {
  const root = path.resolve(__dirname, '..');
  /** 保存されたギフトを読まない(書く・生の新着を拾う)ところだけ。理由つき。 */
  const NOT_READERS = new Map([
    ['extension/content-entry.js', '書く側(appendGiftEvents)'],
    ['extension/venueBar.js', '配信中の新着だけを投げ演出にする(過去の放送を数えない)']
  ]);
  /** @param {string} dir @returns {string[]} */
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) return walk(p);
      return /\.js$/.test(d.name) && !/\.test\.js$/.test(d.name) ? [p] : [];
    });
  const readers = walk(root)
    .map((p) => ({ rel: path.relative(root, p).split(path.sep).join('/'), src: fs.readFileSync(p, 'utf8') }))
    .filter((f) => f.src.includes('`nls_gift_events_${'));

  it('置き場と合わせて読む口(giftEventsArchive)も readStoredGiftEvents を通す', () => {
    const src = fs.readFileSync(path.join(root, 'lib/giftEventsArchive.js'), 'utf8');
    expect(src).toMatch(/import \{[^}]*\breadStoredGiftEvents\b[^}]*\} from '\.\/giftItemlessCollapse\.js'/);
    expect(src.match(/return readStoredGiftEvents\(/g)).toHaveLength(2);
  });

  it('読むところが見つかる(この検査が空振りしていない)', () => {
    expect(readers.length).toBeGreaterThanOrEqual(6);
  });

  for (const { rel, src } of readers) {
    if (NOT_READERS.has(rel)) continue;
    it(`${rel} は readStoredGiftEvents を通して読む`, () => {
      // 置き場(500 件からあふれた古い分)と合わせて読む readFullStoredGiftEvents* も、中で readStoredGiftEvents を通す。
      const direct = /import \{[^}]*\breadStoredGiftEvents\b[^}]*\} from '[./]+(?:lib\/)?giftItemlessCollapse\.js'/.test(src) && /readStoredGiftEvents\(/.test(src);
      const full = /import \{[^}]*\breadFullStoredGiftEvents(?:FromBag)?\b[^}]*\} from '[./]+(?:lib\/)?(?:giftEventsArchive|giftThrowerSources)\.js'/.test(src) && /readFullStoredGiftEvents(?:FromBag)?\(/.test(src);
      expect(direct || full).toBe(true);
      // 生の配列を Array.isArray だけで読む書き方を残さない
      expect(src).not.toMatch(/Array\.isArray\([a-zA-Z]+\[(?:giftEventsKey|evKey|giftKey)\]\) \? [a-zA-Z]+\[(?:giftEventsKey|evKey|giftKey)\]/);
    });
  }
});
