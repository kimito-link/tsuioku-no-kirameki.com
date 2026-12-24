import { describe, it, expect } from 'vitest';
import {
  eventScoreRankingStorageKey,
  EVENT_SCORE_RANKING_STORAGE_PREFIX,
  extractContentIdFromAuditionRichviewUrl,
  validateEventScoreRankingRelayPayload,
  pickEventLaneScoreRows
} from './eventScoreRankingRelay.js';
import { mergeOfficialEventDomBundle } from './officialEventDomBundle.js';
import { normalizeAuditionRankingsResponse, pickAuditionContextFromEntryItems } from './auditionEventRankingApi.js';

describe('eventScoreRankingStorageKey', () => {
  it('正規化 lv キー', () => {
    expect(eventScoreRankingStorageKey('LV123')).toBe(
      `${EVENT_SCORE_RANKING_STORAGE_PREFIX}lv123`
    );
  });
});

describe('extractContentIdFromAuditionRichviewUrl', () => {
  it('richview + content_id が一致すれば lv を返す', () => {
    expect(
      extractContentIdFromAuditionRichviewUrl(
        'https://audition.nicovideo.jp/embedded/richview/live?content_id=LV350606186&x=1'
      )
    ).toBe('lv350606186');
  });
  it('パス不一致は null', () => {
    expect(extractContentIdFromAuditionRichviewUrl('https://audition.nicovideo.jp/other')).toBe(
      null
    );
  });
});

describe('validateEventScoreRankingRelayPayload', () => {
  const goodRows = [
    { rank: 1, score: 432295, name: 'A', isAnonymous: false, thumbnailUrl: '' },
    { rank: 2, score: 233795, name: 'B', isAnonymous: false, thumbnailUrl: '' }
  ];
  const frame =
    'https://audition.nicovideo.jp/embedded/richview/live?content_id=lv888888888';

  it('audition + content_id 一致 + 行妥当 → ok', () => {
    expect(
      validateEventScoreRankingRelayPayload({
        frameUrl: frame,
        rows: goodRows,
        destinationLiveId: 'lv888888888'
      }).ok
    ).toBe(true);
  });

  it('content_id と destination が違うと拒否', () => {
    expect(
      validateEventScoreRankingRelayPayload({
        frameUrl: frame,
        rows: goodRows,
        destinationLiveId: 'lv1'
      }).reason
    ).toBe('content-id-mismatch');
  });

  it('11件は拒否（TOP10 のみ）', () => {
    const many = Array.from({ length: 11 }, (_, i) => ({
      rank: i + 1,
      score: 1,
      name: 'x',
      isAnonymous: false,
      thumbnailUrl: ''
    }));
    expect(
      validateEventScoreRankingRelayPayload({
        frameUrl: frame,
        rows: many,
        destinationLiveId: 'lv888888888'
      }).reason
    ).toBe('bad-rows');
  });

  it('rank が数値でない行は拒否', () => {
    expect(
      validateEventScoreRankingRelayPayload({
        frameUrl: frame,
        rows: [{ rank: '1', score: 1, name: 'z' }],
        destinationLiveId: 'lv888888888'
      }).reason
    ).toBe('bad-rows');
  });
});

describe('pickEventLaneScoreRows（参加配信者レーンが読む行）', () => {
  // T0: ギフト欄の「イベントランキング」タブを開いた時に scrape した行（scrapeEventScoreRankingFromRichviewDom の戻り形）。
  const T0 = Date.UTC(2026, 5, 1, 3, 0, 0);
  const domRowsAtT0 = [
    { rank: 1, score: 1500000, name: '小幡友美', isAnonymous: false, thumbnailUrl: '' },
    { rank: 2, score: 1490000, name: 'スタイルズ・クラッシュ', isAnonymous: false, thumbnailUrl: '' },
    { rank: 3, score: 1200000, name: '砂ちゃん', isAnonymous: false, thumbnailUrl: '' }
  ];
  // T1（2時間後）: capi の rankings / entry_items（実機 lv350658954・202606-nicoadevent-sweets の応答の形）。
  const RANKINGS_T1 = {
    meta: { status: 200 },
    data: {
      total_count: 119,
      entry_items: [
        { id: 168253, item_type: 'user', item_id: '3882670', total_score: 2016200, name: 'スタイルズ・クラッシュ', rank: 1 },
        { id: 168423, item_type: 'user', item_id: '71528496', total_score: 1746500, name: '小幡友美', rank: 2 },
        { id: 168478, item_type: 'user', item_id: '96679594', total_score: 1599500, name: '砂ちゃん', rank: 3 }
      ]
    }
  };
  const ENTRY_ITEMS_T1 = {
    meta: { status: 200 },
    data: {
      entry_items: [
        {
          id: 169058,
          total_score: 1017300,
          rank: 21,
          item: { type: 'user', id: '125407984', nickname: 'うゆ♡' },
          audition: { key: '202606-nicoadevent-sweets', title: '極上デザートもらえる！ニコニ広告スイーツユートピア' }
        }
      ]
    }
  };

  it('タブを閉じた後も持ち越される古い scrape 行より、取り直し続けている storage の行を使う', () => {
    // タブを閉じた後の観測（eventRanking 無し）を重ねても、T0 の行は bundle に残る。
    const prev = { capturedAt: T0, eventRanking: domRowsAtT0 };
    const next = { capturedAt: T0 + 2 * 3600_000, eventRanking: null, contributionRanking: [{ rank: 1, name: 'x' }] };
    const bundle = /** @type {any} */ (mergeOfficialEventDomBundle(/** @type {any} */ (prev), /** @type {any} */ (next)));
    expect(bundle.eventRanking).toBe(domRowsAtT0);

    const norm = normalizeAuditionRankingsResponse(RANKINGS_T1, { max: 10 });
    const ctx = pickAuditionContextFromEntryItems(ENTRY_ITEMS_T1);
    const stored = {
      rows: norm?.rows,
      selfStatus: { ...ctx?.selfStatus, diffToNext: null },
      capturedAt: T0 + 2 * 3600_000,
      liveId: 'lv350658954',
      source: 'capi'
    };
    const got = pickEventLaneScoreRows(bundle.eventRanking, stored);
    expect(got.rows?.map((r) => [r.rank, r.name, r.score])).toEqual([
      [1, 'スタイルズ・クラッシュ', 2016200],
      [2, '小幡友美', 1746500],
      [3, '砂ちゃん', 1599500]
    ]);
    expect(got.selfStatus).toMatchObject({ rank: 21, score: 1017300 });
  });

  it('storage に行が無いときだけ scrape 行に戻る（本人ステータスは今までどおり出さない）', () => {
    expect(pickEventLaneScoreRows(domRowsAtT0, null)).toEqual({ rows: domRowsAtT0, selfStatus: null });
    expect(pickEventLaneScoreRows(domRowsAtT0, { rows: [], capturedAt: T0 })).toEqual({ rows: domRowsAtT0, selfStatus: null });
  });

  it('どちらも無ければ行は null・storage の本人ステータスはそのまま渡す', () => {
    const selfStatus = { rank: 4, score: 10, diffToNext: null, eventName: 'e', broadcasterName: '' };
    expect(pickEventLaneScoreRows(null, { rows: [], selfStatus })).toEqual({ rows: null, selfStatus });
    expect(pickEventLaneScoreRows(undefined, undefined)).toEqual({ rows: null, selfStatus: null });
  });
});
