import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hasBroadcasterKey,
  listPastSameBroadcasterLiveIds,
  readEarlierBroadcasts,
  normalizeBroadcasterPageUrl,
  pickLivesForBroadcaster,
  PAST_SAME_BROADCASTER_SCAN_LIMIT
} from './pastSameBroadcasterLiveIds.js';

/** 新しい順に lv13…lv1。lv1 だけ配信者 A('111')、ほかは B('222')。 */
const recent = Array.from({ length: 13 }, (_, i) => `lv${13 - i}`);
const rowsOf = (/** @type {string} */ id) =>
  id === 'lv1'
    ? [{ broadcasterUserId: '111', broadcasterPageUrl: 'https://www.nicovideo.jp/user/111' }]
    : [{ broadcasterUserId: '222', broadcasterPageUrl: 'https://www.nicovideo.jp/user/222' }];

/** @param {{ listLiveIds?: any, listSummaryForLive?: any }} [over] */
function deps(over = {}) {
  /** @type {{ limit?: number, excludeLiveId?: string }[]} */
  const listCalls = [];
  return {
    listCalls,
    listLiveIds: over.listLiveIds || (async (_db, /** @type {any} */ opts) => {
      listCalls.push(opts);
      return recent.filter((id) => id !== opts.excludeLiveId).slice(0, opts.limit);
    }),
    listSummaryForLive: over.listSummaryForLive || (async (_db, /** @type {string} */ id) => rowsOf(id))
  };
}

describe('listPastSameBroadcasterLiveIds', () => {
  it('直近 12 配信が他の人でも、40 配信まで遡って同じ配信者の配信だけを返す', async () => {
    const d = deps();
    const out = await listPastSameBroadcasterLiveIds(/** @type {any} */ ({}), {
      broadcasterUserId: '111',
      currentLiveId: 'lv14',
      limit: 12,
      listLiveIds: d.listLiveIds,
      listSummaryForLive: d.listSummaryForLive
    });
    expect(out.sameLiveIds).toEqual(['lv1']);
    expect(out.scannedLiveIds).toEqual(recent);
    expect(d.listCalls[0]).toEqual({ limit: PAST_SAME_BROADCASTER_SCAN_LIMIT, excludeLiveId: 'lv14' });
  });

  it('同じ配信者の配信が多くても limit で切る(新しい順)', async () => {
    const d = deps({ listSummaryForLive: async () => [{ broadcasterUserId: '222' }] });
    const out = await listPastSameBroadcasterLiveIds(/** @type {any} */ ({}), {
      broadcasterUserId: '222',
      currentLiveId: 'lv14',
      limit: 3,
      listLiveIds: d.listLiveIds,
      listSummaryForLive: d.listSummaryForLive
    });
    expect(out.sameLiveIds).toEqual(['lv13', 'lv12', 'lv11']);
  });

  it('他の人の配信を 40 本より多く見た後でも、配信者で絞って見つける', async () => {
    const many = [...Array.from({ length: 60 }, (_, i) => `lv${100 - i}`), 'lv1'];
    const listLiveIds = async (/** @type {any} */ _db, /** @type {any} */ opts) => many
      .filter((id) => id !== opts.excludeLiveId && (!opts.acceptRow || opts.acceptRow(rowsOf(id)[0]))).slice(0, opts.limit);
    const out = await listPastSameBroadcasterLiveIds(/** @type {any} */ ({}), {
      broadcasterUserId: '111', currentLiveId: 'lv200', limit: 4, listLiveIds, listSummaryForLive: deps().listSummaryForLive,
    });
    expect(out.sameLiveIds).toEqual(['lv1']);
  });

  it('配信者が分からないときは何も読まず空(他の人の配信を過去として使わない)', async () => {
    const d = deps();
    const out = await listPastSameBroadcasterLiveIds(/** @type {any} */ ({}), {
      broadcasterUserId: '',
      broadcasterPageUrl: '',
      currentLiveId: 'lv14',
      limit: 12,
      listLiveIds: d.listLiveIds,
      listSummaryForLive: d.listSummaryForLive
    });
    expect(out).toEqual({ scannedLiveIds: [], sameLiveIds: [] });
    expect(d.listCalls).toEqual([]);
  });

  it('チャンネル放送(userId が無い)は配信者ページ(ch.nicovideo.jp/…)で同じチャンネルの過去の番組を拾う', async () => {
    const d = deps({
      listSummaryForLive: async (/** @type {any} */ _db, /** @type {string} */ id) =>
        id === 'lv5' || id === 'ch77'
          ? [{ broadcasterPageUrl: 'https://ch.nicovideo.jp/foo-ch/' }]
          : [{ broadcasterPageUrl: 'https://ch.nicovideo.jp/bar-ch' }],
      listLiveIds: async () => ['lv9', 'lv5', 'lv3', 'ch77']
    });
    const out = await listPastSameBroadcasterLiveIds(/** @type {any} */ ({}), {
      broadcasterUserId: '',
      broadcasterPageUrl: 'http://CH.nicovideo.jp/foo-ch?ref=watch',
      currentLiveId: 'lv10',
      limit: 12,
      listLiveIds: d.listLiveIds,
      listSummaryForLive: d.listSummaryForLive
    });
    expect(out.sameLiveIds).toEqual(['lv5', 'ch77']);
  });

  it('要約の読み出しが落ちた配信は「同じ配信者」に数えない', async () => {
    const d = deps({
      listSummaryForLive: async (/** @type {any} */ _db, /** @type {string} */ id) => {
        if (id === 'lv1') throw new Error('idb');
        return rowsOf(id);
      }
    });
    const out = await listPastSameBroadcasterLiveIds(/** @type {any} */ ({}), {
      broadcasterUserId: '111',
      currentLiveId: 'lv14',
      limit: 12,
      listLiveIds: d.listLiveIds,
      listSummaryForLive: d.listSummaryForLive
    });
    expect(out.sameLiveIds).toEqual([]);
  });
});

describe('pickLivesForBroadcaster', () => {
  const probe = new Map(recent.map((id) => [id, rowsOf(id)]));
  it('userId が分かれば userId で絞る(ページ URL は見ない)', () => {
    expect(
      pickLivesForBroadcaster(recent, probe, {
        broadcasterUserId: '111',
        broadcasterPageUrl: 'https://www.nicovideo.jp/user/222',
        limit: 12
      })
    ).toEqual(['lv1']);
  });
  it('どちらも分からなければ今の配信だけ(メディアキットの今までどおり)', () => {
    expect(pickLivesForBroadcaster(recent, probe, { currentLiveId: 'lv3', limit: 12 })).toEqual(['lv3']);
  });
});

describe('normalizeBroadcasterPageUrl / hasBroadcasterKey', () => {
  it('スキーム・ホストの大小・末尾の / ・クエリをそろえる。http(s) 以外は空', () => {
    expect(normalizeBroadcasterPageUrl(' http://CH.NicoVideo.jp/Foo/?a=1#x ')).toBe('https://ch.nicovideo.jp/Foo');
    expect(normalizeBroadcasterPageUrl('javascript:alert(1)')).toBe('');
    expect(normalizeBroadcasterPageUrl(undefined)).toBe('');
  });
  it('userId かページ URL のどちらかがあれば分かる扱い', () => {
    expect(hasBroadcasterKey({ broadcasterUserId: '1' })).toBe(true);
    expect(hasBroadcasterKey({ broadcasterPageUrl: 'https://ch.nicovideo.jp/foo' })).toBe(true);
    expect(hasBroadcasterKey({ broadcasterUserId: ' ', broadcasterPageUrl: 'x' })).toBe(false);
  });
});

describe('配線: HTML レポートとマーケ出力が同じ選び方を使う', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const read = (/** @type {string} */ rel) => readFileSync(path.join(root, rel), 'utf8');
  it.each([
    'src/extension/popup/report/htmlReportDocument.js',
    'src/extension/marketing-export-entry.js'
  ])('%s は listPastSameBroadcasterLiveIds で過去の配信を選び、配信者ページも渡す', (rel) => {
    const src = read(rel);
    expect(src).toContain('listPastSameBroadcasterLiveIds(sumDb, {');
    expect(src).toContain('broadcasterPageUrl: snapshot?.broadcasterPageUrl');
  });
});

describe('readEarlierBroadcasts', () => {
  /** @type {Record<string, { capturedAt: number }[]>} */
  const store = { lv9: [{ capturedAt: Date.UTC(2026, 11, 11) }], lv8: [], lv7: [{ capturedAt: Date.UTC(2026, 11, 9) }], lv6: [{ capturedAt: Date.UTC(2026, 11, 8) }], lv5: [{ capturedAt: Date.UTC(2026, 11, 7) }] };
  it('今の配信より後の配信と、コメントの無い記録を飛ばして、前の配信を limit 本まで読む', async () => {
    const out = await readEarlierBroadcasts(Object.keys(store).sort().reverse(), {
      beforeAtMs: Date.UTC(2026, 11, 10), limit: 2, readComments: async (id) => store[id],
    });
    expect(out.map((b) => b.liveId)).toEqual(['lv7', 'lv6']);
  });
});
