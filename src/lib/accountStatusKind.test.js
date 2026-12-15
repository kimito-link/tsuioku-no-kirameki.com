// アカウント種別(NDGR Chat.account_status)の読み方の正本のテスト。
// 公式の定義(n-air-app/nicolive-comment-protobuf atoms.proto の Chat.AccountStatus)は Standard=0・Premium=1。
// proto3 では既定値 0 は通信に載らないので、一般の人は field 4 が無いまま届く。
import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_STATUS_PREMIUM,
  ACCOUNT_STATUS_STANDARD,
  accountKind,
  accountKindFromStatus,
  isPremiumAccountStatus,
  memberAccountBadgeHtml,
  strongerAccountStatus
} from './accountStatusKind.js';
import { decodeChat } from './ndgrDecode.js';
import { ndgrChatsToMergeRows } from './ndgrChatRows.js';
import { cleanNdgrChatRows } from './cleanNdgrChatRows.js';
import { foldNdgrFlushRows } from './ndgrFlushDedupKey.js';
import { createCommentEntry } from './commentRecord.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';

/** @param {number} n */
function varint(n) {
  const out = [];
  let v = n;
  while (v > 0x7f) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
}
/** @param {number} fn @param {number} v */
const varintField = (fn, v) => [...varint((fn << 3) | 0), ...varint(v)];
/** @param {number} fn @param {string} s */
const strField = (fn, s) => {
  const b = [...new TextEncoder().encode(s)];
  return [...varint((fn << 3) | 2), ...varint(b.length), ...b];
};

/**
 * 通信で届いた Chat を、生放送の受信と同じ順(解読→行→掃除→畳み込み→保存の形)に通す。
 * @param {{ no: number, text: string, uid: number, vpos: number, accountStatus?: number }} p
 */
function liveNdgrStoredRow(p) {
  const bytes = [...strField(1, p.text), ...varintField(3, p.vpos)];
  if (p.accountStatus != null) bytes.push(...varintField(4, p.accountStatus));
  bytes.push(...varintField(5, p.uid), ...varintField(8, p.no));
  const buf = new Uint8Array(bytes);
  const chat = decodeChat(buf, 0, buf.length);
  const folded = foldNdgrFlushRows(cleanNdgrChatRows(ndgrChatsToMergeRows([chat])));
  return createCommentEntry({ liveId: 'lv1', ...folded[0] });
}

describe('accountKind: 公式の定義どおり 1=プレミアム・0=一般・それ以外=不明', () => {
  it('数の読み方', () => {
    expect(ACCOUNT_STATUS_STANDARD).toBe(0);
    expect(ACCOUNT_STATUS_PREMIUM).toBe(1);
    expect(accountKindFromStatus(1)).toBe('premium');
    expect(accountKindFromStatus(0)).toBe('standard');
    expect(accountKindFromStatus(undefined)).toBe('unknown');
    expect(accountKindFromStatus(null)).toBe('unknown');
    // 2 は公式の定義に無い(以前この拡張が「プレミアム」と読んでいた数)
    expect(accountKindFromStatus(2)).toBe('unknown');
    expect(accountKindFromStatus('1')).toBe('unknown');
    expect(isPremiumAccountStatus(1)).toBe(true);
    expect(isPremiumAccountStatus(0)).toBe(false);
    expect(isPremiumAccountStatus(2)).toBe(false);
  });

  it('行から読む: 画面(DOM)だけの行・直す前の通信の行(数が無い)は不明', () => {
    expect(accountKind({ accountStatus: 1, vpos: 10 })).toBe('premium');
    expect(accountKind({ accountStatus: 0, vpos: 10 })).toBe('standard');
    expect(accountKind({ arrivalCapture: 'dom', text: 'x' })).toBe('unknown');
    expect(accountKind({ vpos: 10, text: 'x' })).toBe('unknown');
    expect(accountKind(null)).toBe('unknown');
  });

  it('同じ人の行を重ねるとき: プレミアム > 一般 > 不明', () => {
    expect(strongerAccountStatus(undefined, 0)).toBe(0);
    expect(strongerAccountStatus(0, 1)).toBe(1);
    expect(strongerAccountStatus(1, 0)).toBe(1);
    expect(strongerAccountStatus(1, undefined)).toBe(1);
    expect(strongerAccountStatus(undefined, 2)).toBeUndefined();
  });

  it('印: 1→プレミアム・0→一般・不明→無し', () => {
    expect(memberAccountBadgeHtml(1)).toContain('>プレミアム<');
    expect(memberAccountBadgeHtml(0)).toContain('>一般<');
    expect(memberAccountBadgeHtml(undefined)).toBe('');
    expect(memberAccountBadgeHtml(2)).toBe('');
  });
});

describe('生放送の通信の行: 解読から保存まで', () => {
  it('field 4 = 1 の行は保存で accountStatus 1(プレミアム)', () => {
    const row = liveNdgrStoredRow({ no: 1, text: 'こんばんは', uid: 111, vpos: 100, accountStatus: 1 });
    expect(row.accountStatus).toBe(1);
    expect(accountKind(row)).toBe('premium');
  });

  it('field 4 が無い行(一般の人)は保存で accountStatus 0(一般)', () => {
    const row = liveNdgrStoredRow({ no: 2, text: 'わこつ', uid: 222, vpos: 200 });
    expect(row.accountStatus).toBe(0);
    expect(accountKind(row)).toBe('standard');
  });
});

const T0 = Date.parse('2026-12-01T10:00:00.000Z');

/**
 * @param {string} uid
 * @param {number} i
 * @param {Record<string, unknown>} extra
 */
function stored(uid, i, extra) {
  return { id: `c${uid}-${i}`, liveId: 'lv1', commentNo: '', text: `コメント${uid}-${i}`, userId: uid, nickname: `name${uid}`, capturedAt: T0 + i * 60_000, ...extra };
}

function mixedComments() {
  const prem = liveNdgrStoredRow({ no: 11, text: 'プレミアムの人', uid: 111, vpos: 100, accountStatus: 1 });
  const std = liveNdgrStoredRow({ no: 12, text: '一般の人', uid: 222, vpos: 200 });
  return [
    { ...prem, id: 'p1', nickname: 'name111', capturedAt: T0 },
    { ...std, id: 's1', nickname: 'name222', capturedAt: T0 + 1000 },
    stored('222', 2, { commentNo: '13', vpos: 300, accountStatus: 0 }),
    stored('222', 3, { commentNo: '14', vpos: 400, accountStatus: 0 }),
    // 画面(DOM)だけの行
    stored('333', 4, { arrivalCapture: 'dom' }),
    stored('333', 5, { arrivalCapture: 'dom' }),
    // 直す前に保存された通信の行(畳み込みで種別が落ちていた): 不明のまま
    stored('444', 6, { commentNo: '15', vpos: 500 }),
    stored('444', 7, { commentNo: '16', vpos: 600 })
  ];
}

describe('マーケ: 「プレミアム会員（既知のみ）」と応援者の印', () => {
  it('母数は種別が分かる行だけ(プレミアム1・一般3)で、常に100%にならない', () => {
    const r = aggregateMarketingReport(/** @type {any} */ (mixedComments()), 'lv1');
    expect(r.premium).toMatchObject({ premiumCount: 1, standardCount: 3, knownCount: 4, pctPremiumOfKnown: 25 });
  });

  it('人ごとの種別: プレミアム=1・一般=0・画面だけ/直す前の行=付けない', () => {
    const r = aggregateMarketingReport(/** @type {any} */ (mixedComments()), 'lv1');
    /** @type {Record<string, unknown>} */
    const byUid = {};
    for (const u of r.allNumericCommenters || r.topUsers) byUid[u.userId] = u.accountStatus;
    expect(byUid['111']).toBe(1);
    expect(byUid['222']).toBe(0);
    expect(byUid['333']).toBeUndefined();
    expect(byUid['444']).toBeUndefined();
  });

  it('HTML の印: プレミアムの人に「プレミアム」、一般の人に「一般」、ほかは印無し', () => {
    const comments = mixedComments();
    const report = aggregateMarketingReport(/** @type {any} */ (comments), 'lv1');
    const html = buildMarketingDashboardHtml(report, { commentsForAnalytics: comments, broadcastTitle: 't', programStartAtMs: T0 });
    /** @param {string} name */
    const badgesAfter = (name) => {
      // 応援者ランキング(mkt-rank-name)とコメントした人の表(mkt-cf-user)の名前の欄
      const re = new RegExp(
        `class="(?:mkt-rank-name|mkt-cf-user)">(?:<a [^>]*>)?${name}(?:</a>)?(<span class="mkt-acct-badge[^"]*">([^<]*)</span>)?</td>`,
        'g'
      );
      return [...html.matchAll(re)].map((m) => m[2] || '');
    };
    const p = badgesAfter('name111');
    const s = badgesAfter('name222');
    const d = badgesAfter('name333');
    const o = badgesAfter('name444');
    expect(p.length).toBeGreaterThan(0);
    expect(new Set(p)).toEqual(new Set(['プレミアム']));
    expect(new Set(s)).toEqual(new Set(['一般']));
    expect(new Set(d)).toEqual(new Set(['']));
    expect(new Set(o)).toEqual(new Set(['']));
  });
});
