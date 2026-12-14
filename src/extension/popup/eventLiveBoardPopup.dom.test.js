/** @vitest-environment happy-dom */
/**
 * #1358: popup の「参加者全員の順位を見る」を、本物の popup.html と同じ箱・本物の配線
 * （refreshEventLiveBoardAsync）で開き、配信中の人の行にだけ「▶配信中」が出ることを確かめる。
 * chrome.storage / chrome.runtime は、content と SW が保存・返答する形のまま偽物で置く。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eventScoreRankingStorageKey } from '../../lib/eventScoreRankingRelay.js';
import { eventParticipationStorageKey, pickEventParticipationOnAir } from '../../lib/eventParticipationProgramsApi.js';
import { AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE } from '../../lib/auditionEventRankingApi.js';

const LV = 'lv350000001';

/** content が保存する参加番組の名簿（API の生 JSON から作る＝content と同じ道）。 */
function participationStored(capturedAt) {
  const json = {
    meta: { status: 200 },
    data: [
      { programId: 'lv350000777', program: { schedule: { status: 'ON_AIR' } }, statistics: { viewers: 30 }, programProvider: { name: 'A', programProviderId: '111' } },
      { programId: 'lv350000888', program: { schedule: { status: 'ENDED' } }, statistics: { viewers: 99 }, programProvider: { name: 'B', programProviderId: '222' } }
    ]
  };
  return { rows: [], onAir: pickEventParticipationOnAir(json), capturedAt, liveId: LV, planningEventId: '472' };
}

function setup(storage) {
  document.body.innerHTML =
    '<div id="nlEventLiveBoard" class="nl-evb" hidden><div data-evb-role="cards"></div>' +
    '<details class="nl-evb__full" data-evb-role="full"><summary data-evb-role="summary">参加者全員の順位を見る</summary>' +
    '<div data-evb-role="fullhead"></div><ol class="nl-evb__list" data-evb-role="list"></ol><div data-evb-role="fullfoot"></div></details></div>';
  const pagesJson = [
    {
      meta: { status: 200 },
      data: {
        total_count: 3,
        entry_items: [
          { item_type: 'user', item_id: '111', rank: 1, total_score: 900, name: 'はいしんちゅう' },
          { item_type: 'user', item_id: '222', rank: 2, total_score: 800, name: 'おわったひと' },
          { item_type: 'user', item_id: '555', rank: 3, total_score: 700, name: 'じぶん' }
        ]
      }
    }
  ];
  globalThis.chrome = /** @type {any} */ ({
    storage: { local: { get: vi.fn(async (keys) => Object.fromEntries(keys.map((k) => [k, storage[k]]))) } },
    runtime: {
      lastError: undefined,
      sendMessage: vi.fn((msg, cb) => {
        if (msg.type === AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE) cb({ ok: true, pagesJson, gotAt: Date.now() });
        else cb({ ok: false });
      })
    }
  });
}

const scoreStored = {
  events: [{ key: '202612-test', title: 'テスト大会', self: { id: '555', name: 'じぶん', rank: 3, score: 700 }, rows: [], gotAt: Date.now() }]
};

async function openFullList() {
  vi.resetModules();
  const mod = await import('./eventLiveBoardPopup.js');
  expect(await mod.refreshEventLiveBoardAsync(LV)).toBe(true);
  const det = /** @type {HTMLDetailsElement} */ (document.querySelector('[data-evb-role="full"]'));
  det.open = true;
  det.dispatchEvent(new Event('toggle'));
  await new Promise((r) => setTimeout(r, 0));
  return [...document.querySelectorAll('[data-evb-role="list"] li')];
}

describe('eventLiveBoardPopup: 参加者全員の順位の「▶配信中」', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('配信中の人の行だけに印とその放送へのリンクが出る', async () => {
    setup({ [eventScoreRankingStorageKey(LV)]: scoreStored, [eventParticipationStorageKey(LV)]: participationStored(Date.now()) });
    const rows = await openFullList();
    expect(rows).toHaveLength(3);
    const a = rows[0].querySelector('a.nl-evb__live');
    expect(a && a.getAttribute('href')).toBe('https://live.nicovideo.jp/watch/lv350000777');
    expect(a && a.getAttribute('target')).toBe('_blank');
    expect(a && a.getAttribute('rel')).toContain('noopener');
    expect(rows[0].textContent).toContain('▶配信中はいしんちゅう');
    expect(rows[1].querySelector('.nl-evb__live')).toBeNull(); // 放送終了
    expect(rows[2].querySelector('.nl-evb__live')).toBeNull(); // 名簿に居ない
  });

  it('名簿が無い・古いときは何も足さない（今までと同じ一覧）', async () => {
    setup({ [eventScoreRankingStorageKey(LV)]: scoreStored });
    expect((await openFullList()).some((li) => li.querySelector('.nl-evb__live'))).toBe(false);
    setup({ [eventScoreRankingStorageKey(LV)]: scoreStored, [eventParticipationStorageKey(LV)]: participationStored(Date.now() - 10 * 60_000) });
    expect((await openFullList()).some((li) => li.querySelector('.nl-evb__live'))).toBe(false);
  });
});
