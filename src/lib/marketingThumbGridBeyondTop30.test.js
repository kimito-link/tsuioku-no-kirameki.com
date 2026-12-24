import { describe, expect, it } from 'vitest';
import { createCommentEntry, mergeNewComments } from './commentRecord.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { cloneReportForJsonEmbed } from './marketingReportEmbed.js';
import { categorizeUsersForThumbGrid, pickThumbGridCandidates } from './userThumbGrid.js';

// 大きな配信(5万件超・3,000人)のマーケ分析「アイコン付きユーザー一覧」。
// 画面は「コメント件数の多い順、種別ごとに並べました（各カテゴリ最大 60 名）」と言うので、
// 数値 ID・匿名それぞれ件数の多い 60 名が並ぶこと(上位 30 人で切って 15 名ずつにならない)。
const LV = 'lv350000001';
const START = 1_766_000_000_000;
const HEAVY = 120; // 件数の多い 120 人(偶数番が数値 ID・奇数番が匿名)
const PEOPLE = 3000;

/** @param {number} i */
const uidOf = (i) => (i < HEAVY && i % 2 === 1 ? `a:${String(i).padStart(16, 'x')}` : String(10_000_000 + i));
/** @param {number} i 人の番号 → コメント数(上位 120 人は 200〜81 件、残りは 12 件ずつ) */
const countOf = (i) => (i < HEAVY ? 200 - i : 12);

const plan = (() => {
  const out = [];
  for (let i = 0; i < PEOPLE; i += 1) for (let k = 0; k < countOf(i); k += 1) out.push(i);
  // 決まった順で混ぜる
  let seed = 42;
  for (let j = out.length - 1; j > 0; j -= 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const r = seed % (j + 1);
    [out[j], out[r]] = [out[r], out[j]];
  }
  return out;
})();

/** @param {number} n @param {number} i */
const incomingOf = (n, i) => ({
  commentNo: String(n + 1),
  text: `応援 ${n}`,
  userId: uidOf(i),
  nickname: uidOf(i).startsWith('a:') ? '' : `応援者${i}`,
  vpos: n * 50,
  is184: uidOf(i).startsWith('a:'),
  capturedAt: START + n * 500
});

// 大きな部分はまとめて作り、最後の 300 件だけ記録の書き手(mergeNewComments)を通す
const BULK = plan.length - 300;
const bulk = plan.slice(0, BULK).map((i, n) => createCommentEntry({ liveId: LV, ...incomingOf(n, i) }));
const { next: comments } = mergeNewComments(
  LV,
  bulk,
  plan.slice(BULK).map((i, k) => incomingOf(BULK + k, i))
);

/** @param {string} uid */
const identicon = (uid) => `data:image/svg+xml,${encodeURIComponent(uid)}`;

/** @param {string} html @param {RegExp} head */
function gridCount(html, head) {
  const m = html.match(head);
  expect(m).toBeTruthy();
  return Number(m[1]);
}

describe('マーケ分析のアイコン付きユーザー一覧: 大きな配信でも各カテゴリ件数の多い 60 名まで並ぶ', () => {
  it('前提: 5万件超・3,000人の記録', () => {
    expect(comments.length).toBeGreaterThan(50_000);
    expect(new Set(comments.map((c) => c.userId)).size).toBe(PEOPLE);
  });

  const report = aggregateMarketingReport(comments, LV, { broadcasterUserId: '1' });
  const html = buildMarketingDashboardHtml(report, {
    platform: 'niconico',
    contentKind: 'live',
    commentsForAnalytics: comments,
    anonymousIdenticonResolver: identicon
  });
  const gridAt = html.indexOf('<section id="mkt-thumb-grid"');
  const grid = gridAt < 0 ? '' : html.slice(gridAt, html.indexOf('</section>', gridAt));

  it('数値 ID・匿名それぞれ 60 名(各カテゴリ最大 60 名のとおり)', () => {
    expect(grid).toContain('各カテゴリ最大 60 名');
    expect(gridCount(grid, /数値 ID（個人サムネ・ニコ既定アイコン）<span class="mkt-thumb-grid__heading-count">(\d+)名<\/span>/)).toBe(60);
    expect(gridCount(grid, /匿名（識別子から生成した identicon）<span class="mkt-thumb-grid__heading-count">(\d+)名<\/span>/)).toBe(60);
  });

  it('31 位より下でも、件数の多い人は一覧で見つかる(60 番目の数値 ID・匿名の人)', () => {
    // 数値 ID の 60 番目 = 118 番の人(178 件)、匿名の 60 番目 = 119 番の人(81 件)
    expect(grid).toContain(`data-search="応援者118 ${uidOf(118)}"`);
    expect(grid).toContain(uidOf(119));
    // 61 人目以降の数値 ID(12 件の人)は載らない(表示の上限はそのまま)
    expect(grid).not.toContain(`data-search="応援者120 ${uidOf(120)}"`);
  });

  it('並びは件数の多い順(数値 ID の先頭は 200 件の人)', () => {
    const first = grid.indexOf(`data-search="応援者0 ${uidOf(0)}"`);
    const second = grid.indexOf(`data-search="応援者2 ${uidOf(2)}"`);
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
  });

  it('共有用(伏せ字)の埋め込み JSON には、一覧の人の名前と ID を素のまま入れない', () => {
    const shared = cloneReportForJsonEmbed(report, true);
    const text = JSON.stringify(shared);
    expect(text).not.toContain(`応援者118`);
    expect(text).not.toContain(uidOf(119));
    // 候補の一覧は画面を組み立てる材料なので、ふつうの埋め込み JSON にも入れない(JSON の大きさは今まで通り)
    expect(JSON.stringify(cloneReportForJsonEmbed(report, false))).not.toContain('thumbGridUsers');
  });
});

describe('pickThumbGridCandidates: 一覧に並びうる人だけを先に選ぶ', () => {
  it('匿名のアイコンを作れないときも、アイコンの URL がある匿名の人が 60 名まで並ぶ', () => {
    // 件数の多い順: URL の無い匿名 80 人 → URL のある匿名 70 人
    const users = [
      ...Array.from({ length: 80 }, (_, i) => ({ userId: `a:${String(i).padStart(16, 'n')}`, count: 1000 - i })),
      ...Array.from({ length: 70 }, (_, i) => ({ userId: `a:${String(i).padStart(16, 'u')}`, avatarUrl: `https://example.invalid/${i}.png`, count: 500 - i }))
    ];
    const picked = pickThumbGridCandidates(users, 60);
    expect(picked.length).toBeLessThanOrEqual(180);
    const { anonymousUsers } = categorizeUsersForThumbGrid(picked, { maxNumeric: 60, maxAnonymous: 60 });
    expect(anonymousUsers).toHaveLength(60);
    expect(anonymousUsers[0].userId).toBe(users[80].userId);
  });

  it('配信者本人は選ばない', () => {
    const picked = pickThumbGridCandidates([{ userId: '12345678', count: 9 }, { userId: '23456789', count: 3 }], 60, { broadcasterUserId: '12345678' });
    expect(picked.map((u) => u.userId)).toEqual(['23456789']);
  });
});
