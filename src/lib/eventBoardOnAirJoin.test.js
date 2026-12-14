import { describe, it, expect } from 'vitest';
import { buildOnAirByUserId, attachEventBoardOnAir, EVENT_ONAIR_FRESH_MS } from './eventBoardOnAirJoin.js';
import { pickEventParticipationOnAir } from './eventParticipationProgramsApi.js';
import { buildEventFullListRowsHtml, buildEventRowLiveHtml } from './eventLiveBoardHtml.js';
import { normalizeAuditionFullRankingPages } from './auditionEventRankingApi.js';
import { buildEventFullListRows } from './eventLiveBoardModel.js';

const NOW = 1_800_000_000_000;

/** 参加番組一覧 API の1行（実機スキーマの必要部分だけ）。 */
const prog = (uid, lv, status, viewers = 0) => ({
  programId: lv,
  program: { title: 't', schedule: { status } },
  statistics: { viewers, comments: 0 },
  programProvider: { name: 'n' + uid, programProviderId: uid }
});

describe('pickEventParticipationOnAir', () => {
  it('ON_AIR の記名配信者だけを uid → lv で拾う', () => {
    const json = {
      meta: { status: 200 },
      data: [
        prog('111', 'lv1001', 'ON_AIR', 5),
        prog('222', 'lv1002', 'ENDED', 50),
        prog('ch333', 'lv1003', 'ON_AIR', 9),
        prog('444', 'LV1004', 'on_air', 1)
      ]
    };
    expect(pickEventParticipationOnAir(json)).toEqual([
      { uid: '111', programId: 'lv1001' },
      { uid: '444', programId: 'lv1004' }
    ]);
  });

  it('同じ配信者が2番組で配信中なら、開ける lv を優先し、次に視聴者数', () => {
    const json = {
      data: [prog('111', 'lv1', 'ON_AIR', 3), prog('111', 'lv2', 'ON_AIR', 9), prog('111', 'bad', 'ON_AIR', 99)]
    };
    expect(pickEventParticipationOnAir(json)).toEqual([{ uid: '111', programId: 'lv2' }]);
  });

  it('lv でない programId は空にする（印だけ）・形が違えば []', () => {
    expect(pickEventParticipationOnAir({ data: [prog('111', 'javascript:x', 'ON_AIR')] })).toEqual([
      { uid: '111', programId: '' }
    ]);
    expect(pickEventParticipationOnAir({ meta: { status: 500 }, data: [] })).toEqual([]);
    expect(pickEventParticipationOnAir(null)).toEqual([]);
  });
});

describe('buildOnAirByUserId', () => {
  const stored = (capturedAt, onAir) => ({ rows: [], capturedAt, onAir });

  it('新しい保存値から uid → lv を作る', () => {
    const m = buildOnAirByUserId(stored(NOW - 1000, [{ uid: '111', programId: 'lv1' }, { uid: '222', programId: '' }]), NOW);
    expect([...m]).toEqual([
      ['111', 'lv1'],
      ['222', '']
    ]);
  });

  it('古い・時刻無し・onAir 無し・壊れた値は空（配信中と嘘を言わない）', () => {
    const onAir = [{ uid: '111', programId: 'lv1' }];
    expect(buildOnAirByUserId(stored(NOW - EVENT_ONAIR_FRESH_MS - 1, onAir), NOW).size).toBe(0);
    expect(buildOnAirByUserId(stored(0, onAir), NOW).size).toBe(0);
    expect(buildOnAirByUserId({ rows: [{ rank: 1 }], capturedAt: NOW }, NOW).size).toBe(0); // 以前の保存形
    expect(buildOnAirByUserId(null, NOW).size).toBe(0);
    expect(buildOnAirByUserId(stored(NOW, [{ uid: '0x1', programId: 'lv1' }, null, { uid: '5', programId: 'lv<x>' }]), NOW)).toEqual(
      new Map([['5', '']])
    );
  });
});

describe('attachEventBoardOnAir', () => {
  const onAir = new Map([
    ['111', 'lv1001'],
    ['222', '']
  ]);

  it('数値 user id で突き合わせ、合わない行は live:null', () => {
    const out = attachEventBoardOnAir(
      [
        { id: '111', type: 'user' },
        { id: '222', type: '' },
        { id: '333', type: 'user' },
        { id: '111', type: 'channel' }
      ],
      onAir
    );
    expect(out.map((r) => r.live)).toEqual([
      { watchUrl: 'https://live.nicovideo.jp/watch/lv1001' },
      { watchUrl: '' },
      null,
      null // channel は数字が同じでも付けない
    ]);
  });

  it('順位表の生 JSON → 行 → 突き合わせ → HTML まで通す', () => {
    const norm = normalizeAuditionFullRankingPages([
      {
        meta: { status: 200 },
        data: {
          total_count: 2,
          entry_items: [
            { item_type: 'user', item_id: '111', rank: 1, total_score: 100, name: '配信中さん' },
            { item_type: 'user', item_id: '999', rank: 2, total_score: 50, name: 'おやすみさん' }
          ]
        }
      }
    ]);
    expect(norm && norm.rows[0].type).toBe('user');
    const rows = attachEventBoardOnAir(buildEventFullListRows(norm ? norm.rows : [], '', null), onAir);
    const html = buildEventFullListRowsHtml(rows, { separate: false });
    const items = html.split('</li>');
    expect(items[0]).toContain('href="https://live.nicovideo.jp/watch/lv1001"');
    expect(items[0]).toContain('target="_blank"');
    expect(items[0]).toContain('rel="noopener noreferrer"');
    expect(items[0]).toContain('▶配信中</a>配信中さん');
    expect(items[1]).not.toContain('配信中<');
    expect(items[1]).not.toContain('<a ');
  });
});

describe('buildEventRowLiveHtml', () => {
  it('lv の watch URL だけリンクにし、ほかは印だけ', () => {
    expect(buildEventRowLiveHtml(null)).toBe('');
    expect(buildEventRowLiveHtml({ watchUrl: '' })).toBe('<span class="nl-evb__live">配信中</span>');
    expect(buildEventRowLiveHtml({ watchUrl: 'https://evil.example/watch/lv1' })).toBe('<span class="nl-evb__live">配信中</span>');
    expect(buildEventRowLiveHtml({ watchUrl: 'https://live.nicovideo.jp/watch/lv12' })).toContain('<a class="nl-evb__live nl-evb__live--link"');
  });
});
