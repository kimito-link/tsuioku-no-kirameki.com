import { describe, expect, it } from 'vitest';
import { buildCommenterFollowCsvText } from './commenterFollowAnalytics.js';
import { buildCommenterFollowAnalyticsSectionHtml } from './marketingChartsHtml.js';

// commenterFollowAnalytics.test.js の USERS と同じ形(マーケ集計 allNumericCommenters の行)。
// 「未取得」はフォロワー数・フォロー数・レベルをまだ取っていない人。
const USERS = [
  { userId: '1', nickname: '高常連', count: 10, followerCount: 200, followeeCount: 30, userLevel: 20, isPremium: true, firstAt: 100, lastAt: 200 },
  { userId: '5', nickname: '未取得', count: 7 }
];

/**
 * レポートに埋め込まれた「CSV をダウンロード」のスクリプトを、偽の document で動かして CSV の中身を返す。
 * @param {string} html
 * @param {string} buttonId
 * @param {unknown} payload nl-marketing-export-v1 の中身
 */
function runCsvButton(html, buttonId, payload) {
  const m = html.match(/<script>\n(\(function\(\)\{[\s\S]*?\}\)\(\);)\n<\/script>/);
  expect(m).toBeTruthy();
  /** @type {(() => void)|null} */
  let onClick = null;
  /** @type {string[]} */
  const blobs = [];
  const btn = { textContent: 'CSV をダウンロード', addEventListener: (_t, fn) => { onClick = fn; } };
  const doc = {
    getElementById: (id) =>
      id === buttonId ? btn : id === 'nl-marketing-export-v1' ? { textContent: JSON.stringify(payload) } : null,
    createElement: () => ({ click() {}, remove() {} }),
    body: { appendChild() {} }
  };
  class FakeBlob {
    constructor(parts) { blobs.push(parts.join('')); }
  }
  const url = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  new Function('document', 'Blob', 'URL', 'setTimeout', m[1])(doc, FakeBlob, url, () => {});
  expect(onClick).toBeTruthy();
  onClick();
  expect(blobs).toHaveLength(1);
  return blobs[0].replace(/^\ufeff/, '');
}

/** @param {string} csv */
function rowsByUserId(csv) {
  const [head, ...lines] = csv.split('\r\n');
  const cols = head.split(',');
  /** @type {Record<string, Record<string, string>>} */
  const out = {};
  for (const line of lines) {
    const cells = line.split(',');
    out[cells[0]] = Object.fromEntries(cols.map((c, i) => [c, cells[i]]));
  }
  return out;
}

describe('応援者 CSV: 取れていない数は 0 にせず空欄にする', () => {
  const report = { allNumericCommenters: USERS };
  const html = buildCommenterFollowAnalyticsSectionHtml(report, { csvButtonId: 'mkt-commenter-follow-csv' });

  it('レポートの「CSV をダウンロード」ボタン: 未取得の人のフォロワー数・フォロー数・レベルは空欄', () => {
    const rows = rowsByUserId(runCsvButton(html, 'mkt-commenter-follow-csv', { report }));
    expect(rows['5']).toMatchObject({ followerCount: '', followeeCount: '', userLevel: '' });
    expect(rows['5'].commentCount).toBe('7');
  });

  it('取れている人の数はそのまま(本当の 0 も 0 のまま)', () => {
    const withZero = { allNumericCommenters: [...USERS, { userId: '6', nickname: 'ゼロ', count: 1, followerCount: 0, followeeCount: 0 }] };
    const rows = rowsByUserId(runCsvButton(html, 'mkt-commenter-follow-csv', { report: withZero }));
    expect(rows['1']).toMatchObject({ followerCount: '200', followeeCount: '30', userLevel: '20', firstAt: '100', lastAt: '200' });
    expect(rows['6']).toMatchObject({ followerCount: '0', followeeCount: '0' });
  });

  it('ボタンの CSV と lib の CSV(buildCommenterFollowCsvText)で全員の行が同じ(レベル 0 は不明として空欄)', () => {
    const users = [...USERS, { userId: '6', nickname: 'ゼロ', count: 1, followerCount: 0, followeeCount: 0, userLevel: 0 }];
    const fromButton = rowsByUserId(runCsvButton(html, 'mkt-commenter-follow-csv', { report: { allNumericCommenters: users } }));
    const fromLib = rowsByUserId(buildCommenterFollowCsvText(users, { includeBom: false }));
    expect(fromButton).toEqual(fromLib);
    expect(fromButton['6'].userLevel).toBe('');
  });
});
