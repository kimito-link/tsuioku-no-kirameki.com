// @vitest-environment happy-dom
// YouTube: マーケ分析(書き出しの行)も、横の欄と同じく配信者本人のコメントを数えない。
//   書き出しの行の ID はチャンネル(UC…)・横の欄の配信者の ID は数字なので、合わずに配信者が数に入っていた。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ytRecordToNicoEntry,
  ytSummaryToNicoSnapshot,
  ytKeyForNumericUid,
  buildYtPersonResolver,
} from '../../../extension-youtube/src/ytNicoShim.js';
import { alignBroadcasterUserId, makeYtStoredExportReader } from './exportStoredComments.js';
import { ytRowsWithoutDeleted } from './ytChatDeleted.js';
import { summarizeRecordedCommenters } from '../liveCommenterStats.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { aggregationBroadcasterUserId } from '../excludeBroadcasterFromCommentEntries.js';

const VID = 'ownerPar001';
const LV = 'lv900000077';
const OWNER = 'UCownerAAAAAAAAAAAAAAAAA';
const T0 = Date.UTC(2026, 11, 16, 10, 0, 0);
const ch = (/** @type {string} */ s) => `UC${s.padEnd(22, 'x')}`;
let n = 0;
const row = (/** @type {Record<string, unknown>} */ o) => ({ pk: `p${++n}`, id: `c${n}`, videoId: VID, kind: 'text', ts: '', recordedAt: T0 + n * 60_000, ...o });
const RAW = [
  row({ name: '@owner', channelId: OWNER, text: 'こんばんは', badges: ['owner'] }),
  row({ name: '@owner', channelId: OWNER, text: 'ありがとう', badges: ['owner'] }),
  row({ name: '@mod', channelId: ch('mod'), text: 'ルールを守ってね', badges: ['moderator'] }),
  row({ name: '@a', channelId: ch('a'), text: 'わこつ' }),
  row({ name: '@b', channelId: ch('b'), text: 'うぽつ' }),
  row({ name: '@a', channelId: ch('a'), text: 'がんばって', kind: 'superchat', amount: 1000, currency: 'JPY' }),
  row({ name: '@d', channelId: ch('d'), text: 'hi', kind: 'superchat', amount: 5, currency: 'USD' }),
  row({ name: '@h', channelId: ch('h'), text: '10 件のメンバーシップ ギフトを贈りました', kind: 'membership_gift', giftCount: 10 }),
  row({ name: '@b', channelId: ch('b'), text: '消されたコメント', deletedAt: T0 + 1 }),
];
const SUM = { broadcasterChannelId: OWNER, broadcasterHandle: '@owner', broadcasterName: 'Owner', title: 't', startedAt: T0, isLive: true, contentKind: 'live' };

/** 横の欄と同じ: 消された行を外した記録 → ニコ生形の行 → 配信者を ID で外して数える */
function sidePanel() {
  const rows = ytRowsWithoutDeleted(RAW);
  const who = buildYtPersonResolver([]);
  who.add(rows);
  const entries = rows.map((r, i) => ytRecordToNicoEntry(r, i, LV, who.keyOf(r), i));
  const snap = ytSummaryToNicoSnapshot(SUM, VID, '', { [VID]: SUM });
  return { entries, bUid: aggregationBroadcasterUserId(snap) };
}

/** マーケ分析と同じ: shim が登録する書き出しの読み口(配信者の ID は横の欄と同じ決め方) */
function marketingReader() {
  return makeYtStoredExportReader({
    ready: async () => {},
    videoIdOf: (lv) => (lv === LV ? VID : ''),
    readRows: async () => ytRowsWithoutDeleted(RAW),
    readSummaries: async () => ({ [VID]: SUM }),
    broadcasterOf: (vid) => {
      const userId = String(ytSummaryToNicoSnapshot(SUM, vid, '', { [VID]: SUM }).broadcasterUserId || '');
      return userId ? { personKey: ytKeyForNumericUid(userId), userId } : null;
    },
  });
}

describe('配信者本人の行の ID をそろえる(alignBroadcasterUserId)', () => {
  it('チャンネルの ID の行だけ、横の欄の配信者の ID にする', () => {
    const rows = [{ userId: OWNER }, { userId: ch('a') }, { userId: '' }];
    alignBroadcasterUserId(rows, { personKey: OWNER, userId: '8000000001' });
    expect(rows.map((r) => r.userId)).toEqual(['8000000001', ch('a'), '']);
  });

  it('配信者が分からないときは何も変えない', () => {
    const rows = [{ userId: OWNER }];
    alignBroadcasterUserId(rows, null);
    alignBroadcasterUserId(rows, { personKey: '', userId: '8000000001' });
    alignBroadcasterUserId(rows, { personKey: OWNER, userId: '' });
    expect(rows[0].userId).toBe(OWNER);
  });

  it('読み口の broadcasterOf が投げても、書き出しは今までどおり出る', async () => {
    const read = makeYtStoredExportReader({
      ready: async () => {},
      videoIdOf: () => VID,
      readRows: async () => [{ channelId: OWNER, text: 'a', recordedAt: T0 }],
      readSummaries: async () => ({}),
      broadcasterOf: () => {
        throw new Error('x');
      },
    });
    expect((await read(LV))?.[0].userId).toBe(OWNER);
  });
});

describe('YouTube の見出しの数: 横の欄とマーケ分析で同じ(配信者本人を数えない)', () => {
  it('コメント数・コメントした人の数が横の欄と同じ', async () => {
    const { entries, bUid } = sidePanel();
    const panel = summarizeRecordedCommenters(entries, { broadcasterUserId: bUid });
    const exportRows = /** @type {any[]} */ (await marketingReader()(LV));
    const mkt = aggregateMarketingReport(exportRows, LV, { broadcasterUserId: bUid });
    // 視聴者のコメントは @mod・@a・@b の3件・3人(スパチャ・ギフトは応援の行・消された行と配信者の2件は数えない)
    expect(panel).toMatchObject({ totalComments: 3, uniqueKnownUserIds: 3 });
    expect(mkt.totalComments).toBe(panel.totalComments);
    expect(mkt.uniqueUsers).toBe(panel.uniqueKnownUserIds);
    expect(mkt.topUsers.some((u) => u.nickname === '@owner')).toBe(false);
  });

  it('配信者の行は外しても、行そのものは残る(保存件数は変わらない)', async () => {
    const exportRows = /** @type {any[]} */ (await marketingReader()(LV));
    expect(exportRows).toHaveLength(ytRowsWithoutDeleted(RAW).length);
    expect(exportRows.filter((r) => r.nickname === '@owner')).toHaveLength(2);
  });

  it('配線: shim の書き出しの読み口が、横の欄と同じ配信者の ID を渡す', () => {
    const shim = readFileSync(join(process.cwd(), 'extension-youtube/src/ytNicoShim.js'), 'utf8');
    const reg = shim.indexOf('setStoredExportCommentReader(makeYtStoredExportReader(');
    const slice = shim.slice(reg, reg + 900);
    expect(slice).toContain('broadcasterOf: (vid) =>');
    expect(slice).toContain('ytSummaryToNicoSnapshot(knownSummaries?.[vid]');
    expect(slice).toContain('ytKeyForNumericUid(userId)');
  });
});
