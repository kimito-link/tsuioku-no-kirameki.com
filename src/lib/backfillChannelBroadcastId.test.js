// backfillChannelBroadcastId.test.js
// チャンネル枠(watch/ch…)でも過去コメントの取り込み(backfill)と前方向の継続取得が動くことを固定する。
//
// ■ 何が起きていたか
//   チャンネル放送は liveId が `ch…` で保存される(#1297/#1300)。ところが backfill / forward crawl の
//   起動ゲートと待ち行列・心拍・rotation の判定が `^lv\d{1,15}$` だけを通していたため、
//   ch のタブでは途中から開いた配信の過去コメントを一切遡らなかった。
//
// ■ crawl 自体は ID に依存しない
//   巡回は MAIN world が観測した NDGR view URL(mpn.live.nicovideo.jp)を辿るだけで、URL に lv は要らない。
//   page-intercept 側も /watch/ch… を既に認識している。なのでゲートを共通の isBroadcastId に揃えれば足りる。

import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shouldTriggerSwBackfill } from './swBackfillTrigger.js';
import {
  parseBackfillHeartbeat,
  shouldSwKickBackfillForLive,
  normalizeHeartbeatLidIndex,
  mergeHeartbeatLidIndex
} from './backfillHeartbeat.js';
import {
  shouldFireBackfillRotation,
  shouldFireBackfillRotationWithSlots,
  shouldYieldBackfillSlotToPriority
} from './backfillRotationGate.js';
import {
  setBackfillPriorityLiveId,
  readBackfillPriorityLiveId,
  registerBackfillWaiter,
  listBackfillWaitingLiveIds
} from './globalBackfillQueue.js';

const CH = 'ch2646485';
const VIEW = 'https://mpn.live.nicovideo.jp/api/view/v4/abc';

describe('チャンネル枠(ch…)の backfill 判定', () => {
  it('SW backfill 起動判定は ch でも fire する', () => {
    expect(
      shouldTriggerSwBackfill({ swModeEnabled: true, lid: CH, viewBase: VIEW, triggeredLiveId: '' })
    ).toEqual({ fire: true, reason: 'ok' });
  });

  it('SW backfill 起動判定は未正規化(大文字・空白)の ch を従来どおり弾く', () => {
    expect(
      shouldTriggerSwBackfill({ swModeEnabled: true, lid: 'CH2646485', viewBase: VIEW, triggeredLiveId: '' }).reason
    ).toBe('bad_lid');
    expect(
      shouldTriggerSwBackfill({ swModeEnabled: true, lid: ' ch2646485 ', viewBase: VIEW, triggeredLiveId: '' }).reason
    ).toBe('bad_lid');
  });

  it('ハートビートは ch の lid でも読める/索引に残る', () => {
    const hb = parseBackfillHeartbeat({ v: 1, lid: CH, viewBase: VIEW, ts: 1000 });
    expect(hb && hb.lid).toBe(CH);
    expect(normalizeHeartbeatLidIndex(['lv1', CH, 'co5'])).toEqual(['lv1', CH]);
    expect(mergeHeartbeatLidIndex(['lv1'], CH)).toEqual(['lv1', CH]);
  });

  it('SW の背面 kick は ch の心拍でも ok', () => {
    const r = shouldSwKickBackfillForLive({
      heartbeat: { v: 1, lid: CH, viewBase: VIEW, ts: 1000, officialCount: 500, recordedCount: 10 },
      now: 2000,
      swAlreadyCrawling: false,
      hasForegroundTab: false,
      enabled: true
    });
    expect(r).toEqual({ kick: true, reason: 'ok' });
  });

  it('rotation / 優先譲りの判定は待機中の ch タブを数える', () => {
    expect(shouldFireBackfillRotation({ selfLiveId: 'lv1', waitingLiveIds: [CH] })).toBe(true);
    expect(
      shouldFireBackfillRotationWithSlots({ selfLiveId: 'lv1', waitingLiveIds: [CH], parallelSlots: 1 })
    ).toBe(true);
    expect(
      shouldYieldBackfillSlotToPriority({
        priorityIsFresh: true,
        priorityLiveId: CH,
        selfLiveId: 'lv1',
        waitingLiveIds: [CH],
        parallelSlots: 2
      })
    ).toBe(true);
  });
});

describe('チャンネル枠(ch…)の待ち行列・優先記録', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ch の優先記録と待機登録が session に残る', async () => {
    /** @type {Record<string, unknown>} */
    const store = {};
    vi.stubGlobal('chrome', {
      storage: {
        session: {
          get: async (keys) => {
            /** @type {Record<string, unknown>} */
            const out = {};
            for (const k of Array.isArray(keys) ? keys : [keys]) if (k in store) out[k] = store[k];
            return out;
          },
          set: async (obj) => {
            Object.assign(store, obj);
          }
        }
      }
    });
    await setBackfillPriorityLiveId(CH);
    expect((await readBackfillPriorityLiveId())?.liveId).toBe(CH);
    await registerBackfillWaiter(CH);
    expect(await listBackfillWaitingLiveIds()).toContain(CH);
  });
});

describe('content-entry の backfill / forward 起動ゲートは共通の放送 ID 判定を使う', () => {
  const HERE = path.dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(path.resolve(HERE, '../extension/content-entry.js'), 'utf8');

  /** @param {string} name */
  const bodyOf = (name) => {
    const start = src.indexOf(`function ${name}(`);
    expect(start).toBeGreaterThan(-1);
    const next = src.indexOf('\nfunction ', start + 10);
    const nextAsync = src.indexOf('\nasync function ', start + 10);
    const ends = [next, nextAsync].filter((x) => x > 0);
    return src.slice(start, ends.length ? Math.min(...ends) : undefined);
  };

  for (const name of [
    'maybeAutoStartBackfill',
    'maybeStartNdgrForwardCrawl',
    'writeBackfillHeartbeat',
    'maybeRearmBackfillForGapCatchup'
  ]) {
    it(`${name} は lv だけを通す正規表現で弾かない`, () => {
      const body = bodyOf(name);
      // lv だけを通す旧ゲート `/^lv<backslash>d{1,15}$/` が残っていないこと
      expect(body).not.toContain(['/^lv', 'd{1,15}$/'].join(String.fromCharCode(92)));
      expect(body).toContain('isBroadcastId(lid)');
    });
  }
});
