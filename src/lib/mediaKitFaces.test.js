/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { buildMediaKitDocument } from './mediaKitExport.js';
import { exportCommentsFromStoredRows } from './youtube/exportStoredComments.js';
import { panelNumberForPerson } from './personFaceKey.js';

// メディアキットの応援者と配信者の顔。ニコ生以外は記録にある本人の画像を出し、番号からニコニコの住所を作らない。

const NOW = Date.parse('2026-12-22T14:00:00.000Z');
const START = NOW - 3_600_000;
const LV = 'lv900000000101';
const face = (/** @type {string} */ svc, /** @type {string} */ who) => `https://img.${svc}.example/${who}.png`;

/** platform, 人の ID, ギフトの通貨 */
const SERVICES = /** @type {Array<[string, (n: number) => string, string]>} */ ([
  ['youtube', (n) => `UC00000000000000000000000${n}`, 'JPY'],
  ['twitch', (n) => `tw:100${n}`, 'BITS'],
  ['kick', (n) => `kk:200${n}`, 'KICKS'],
  ['tiktok', (n) => `tt:300${n}`, 'TTCOIN'],
  ['whowatch', (n) => `ww:400${n}`, 'WWPT'],
  ['showroom', (n) => `sr:500${n}`, 'SRPT'],
  ['mixch', (n) => `mx:600${n}`, 'MXCOIN'],
  ['twitcasting', (n) => `tc:c:fan${n}`, 'TCSCORE'],
  ['abema', (n) => `ab:700${n}`, 'JPY'],
]);

/**
 * @param {{ platformId: string, comments: any[], store: Record<string, unknown>, broadcaster?: Record<string, unknown>, mask?: boolean }} p
 */
async function kit({ platformId, comments, store, broadcaster = {}, mask = false }) {
  const { html } = await buildMediaKitDocument({
    nowMs: NOW,
    storageGet: async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
    readAllCommentsForLive: async () => comments,
    withTimeout: async (p) => p,
    resolveProfileMap: async () => ({}),
    platformId,
    maskSupporters: mask,
    openDb: async () => /** @type {any} */ ({ close() {} }),
    listLiveIds: async () => [LV],
    listSummaryForLive: async () => [0, 1].map((i) => ({ liveId: LV, capturedAt: START + i * 60_000, commentStorageCount: 3, ...broadcaster })),
  });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // 欄は見出しで選ぶ(ABEMA はギフト応援の欄が無く、コメント応援の欄だけ)
  const column = (/** @type {string} */ heading) =>
    [...doc.querySelectorAll('.s-col')].find((col) => col.querySelector('h3')?.textContent === heading);
  const [gifts, chats] = [column('🎁 ギフト応援'), column('💬 コメント応援')].map((col) => [...(col?.querySelectorAll('.s-row') || [])].map((row) => ({
    name: row.querySelector('.s-name')?.textContent,
    face: row.querySelector('.s-avatar')?.getAttribute('style') || '',
  })));
  return { html, gifts, chats, caster: doc.querySelector('.avatar')?.getAttribute('style') || '' };
}

/** 記録の行(1人目=コメントだけ・2人目=コメントとギフト・3人目=ギフトだけ・4人目=画像なし) */
async function foreignRows(/** @type {(typeof SERVICES)[number]} */ [svc, person, currency]) {
  const row = (/** @type {number} */ n, /** @type {number} */ i, extra = {}) => ({
    id: `${svc}-${i}`, channelId: person(n), name: `応援${n}`, text: 'こんばんは', kind: 'text', platform: svc,
    iconUrl: n === 4 ? '' : face(svc, String(n)), recordedAt: START + i * 1000, ...extra,
  });
  const gift = (/** @type {number} */ amount) => ({ kind: 'superchat', amount, currency });
  return exportCommentsFromStoredRows([row(1, 1), row(1, 2), row(2, 3), row(4, 4), row(2, 5, gift(300)), row(3, 6, gift(100))], LV);
}

/** 横の欄と同じ形のギフトの記録(送り主は画面用の番号) */
function giftStore(/** @type {any[]} */ rows, /** @type {Map<string, string>} */ panelIds) {
  const entries = rows.map((r) => ({ ...r, userId: panelIds.get(r.userId) }));
  const bags = buildYtGiftBags(entries, LV, { startedAt: START, now: NOW });
  return { [`nls_gift_events_${LV}`]: bags.giftEvents, [`nls_gift_users_${LV}`]: bags.giftUsers };
}

describe('メディアキットの顔: 記録にある本人の画像を使う', () => {
  for (const service of SERVICES) {
    const [svc, person] = service;
    it(svc, async () => {
      const rows = await foreignRows(service);
      const panelIds = new Map([1, 2, 3, 4].map((n) => [person(n), panelNumberForPerson(person(n))]));
      const out = await kit({
        platformId: svc, comments: rows, store: giftStore(rows, panelIds),
        broadcaster: { broadcasterName: '配信者', broadcasterUserId: '8000000099', broadcasterIconUrl: face(svc, 'caster') },
      });
      if (svc === 'abema') {
        // ABEMA にギフトは無い。分析レポート(marketingViewFor の hideGift)と同じく、ギフト応援の欄を出さない
        expect(out.gifts).toEqual([]);
      } else {
        expect(out.gifts.map((r) => r.name)).toEqual(['応援2', '応援3']);
        expect(out.gifts[0].face).toContain(face(svc, '2'));
        expect(out.gifts[1].face).toContain(face(svc, '3'));
      }
      const chat = Object.fromEntries(out.chats.map((r) => [r.name, r.face]));
      expect(chat['応援1']).toContain(face(svc, '1'));
      expect(chat['応援2']).toContain(face(svc, '2'));
      expect(chat['応援4'], '画像の無い人は頭文字').toBe('');
      expect(out.caster).toContain(face(svc, 'caster'));
      expect(out.html).not.toMatch(/usericon|nicovideo\.jp\/user/);
    });
  }

  it('コメントを読めなかった配信のギフトだけの人も、番号からニコニコの顔やリンクを作らない', async () => {
    const event = { userId: '8001234567', nickname: '', itemName: '100 Bits', point: 100, capturedAt: START };
    const out = await kit({
      platformId: 'twitch', comments: [],
      store: { [`nls_gift_events_${LV}`]: [event], [`nls_gift_users_${LV}`]: [{ userId: event.userId, avatarUrl: face('twitch', '7') }] },
      broadcaster: { broadcasterUserId: '8000000099' },
    });
    expect(out.gifts).toEqual([{ name: '名前未取得', face: expect.stringContaining(face('twitch', '7')) }]);
    expect(out.html).not.toMatch(/usericon|nicovideo\.jp\/user/);
  });

  it('同じ人の顔が変わったら、新しい方', async () => {
    const rows = await exportCommentsFromStoredRows([2, 1].map((i) => ({
      id: `a${i}`, channelId: 'tw:1', name: '応援1', text: 'a', kind: 'text', platform: 'twitch', iconUrl: face('twitch', `v${i}`), recordedAt: START + i,
    })), LV);
    expect((await kit({ platformId: 'twitch', comments: rows, store: {} })).chats[0].face).toContain(face('twitch', 'v2'));
  });

  it('ニコ生は今までどおり ID から顔を作り、灰色の既定アイコンや他人の顔は使わない', async () => {
    const blank = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/defaults/blank.jpg';
    const other = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/1/19999.jpg';
    const comments = [['143175916', blank], ['143175917', other], ['a:abc', other]].map(([userId, avatarUrl], i) => ({
      id: `n${i}`, liveId: LV, userId, avatarUrl, nickname: i < 2 ? `応援${i}` : '', text: 'a', capturedAt: START + i,
    }));
    const out = await kit({ platformId: 'niconico', comments, store: {} });
    expect(out.chats.map((r) => r.face.match(/usericon\/s\/[^"&]+/)?.[0] || '')).toEqual([
      'usericon/s/14317/143175916.jpg', 'usericon/s/14317/143175917.jpg', '',
    ]);
    expect(out.html).toContain('https://www.nicovideo.jp/user/143175916');
  });

  it('共有用に伏せるときは、どのサービスでも応援者の顔を出さない', async () => {
    const rows = await foreignRows(SERVICES[1]);
    const out = await kit({ platformId: 'twitch', comments: rows, store: {}, mask: true });
    expect(out.chats.length).toBeGreaterThan(0);
    expect(out.html).not.toContain('img.twitch.example');
  });
});
