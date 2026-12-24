/**
 * v0.1.2288: ニコ動の動画(sm/so/nm)でマーケHTML を開く入口と、動画のカード → レポートの入力。
 *   入口から builder まで(保存データの形を置いて HTML を作り、章と数字とコメントが出る)を通して、「コメントが0件です」で止まらないことを守る。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isMarketingExportProgramId,
  isNicoVideoMarketingId,
  marketingExportLidForPanel,
  nicoVideoMarketingIdOf,
} from './nicoVideoMarketingSource.js';
import { videoCardExportComments, videoCardExportSnapshot, videoCardForMarketingId } from '../videoWatch/videoCardMarketingSource.js';

// v0.1.2291: カード → レポートの入力は全部の動画のカードで1つ(videoCardMarketingSource.js)。書き出しと同じく ID でカードを選ぶ
/** @param {any} wrap @param {string} lid */
const nicoVideoExportCommentsFromCard = (wrap, lid) => {
  const w = videoCardForMarketingId([wrap], lid);
  return w ? videoCardExportComments(w, lid) : [];
};
/** @param {any} wrap @param {string} lid */
const nicoVideoExportSnapshotFromCard = (wrap, lid) => {
  const w = videoCardForMarketingId([wrap], lid);
  return w ? videoCardExportSnapshot(w) : null;
};
import { nicoVideoCommentRowsFromNvcommentJson, nicoVideoPeopleAndComments, mergeNicoVideoSupportAttr, unpackNicoVideoSupport } from './nicoVideoComments.js';
import { buildNicoVideoWatchCardModel } from './nicoVideoWatchCard.js';
import { videoIdentityFromUrl } from '../videoWatch/videoIdentity.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { VIDEO_CHAPTER_ID, isVideoReportKind } from '../platform/marketingVideoChapter.js';
import { VIDEO_ROWS_CAP } from '../videoWatch/videoCommentRows.js';

const NOW = Date.parse('2026-11-29T00:00:00Z');
// sm9 実ページの nvcomment 応答と同じ形(本文・番号は変えてある・nicoVideoComments.test.js と同じ作り)
const NV = {
  data: {
    threads: [
      { fork: 'owner', comments: [{ no: 1, userId: 'owner1', body: '投稿者のことば', vposMs: 0, postedAt: '2013-01-01T00:00:00+09:00' }] },
      {
        fork: 'main',
        comments: [
          { id: 'a', no: 100, vposMs: 361140, body: '混ぜるな危険ｗｗｗ', userId: 'Yg_6QWiiS_T2mq3WJuzUcp41MvQ', postedAt: '2013-02-17T21:16:30+09:00', nicoruCount: 160 },
          { id: 'b', no: 101, vposMs: 5000, body: '>>100 わかる', userId: '12345678', postedAt: '2013-02-18T21:16:30+09:00', nicoruCount: 0 },
          { id: 'c', no: 102, vposMs: 7000, body: 'すごい！最高', userId: '23456789', postedAt: '2013-02-19T21:16:30+09:00', nicoruCount: 3 },
          { id: 'd', no: 103, vposMs: 9000, body: 'ありがとう', userId: '34567890', postedAt: '2013-02-20T21:16:30+09:00', nicoruCount: 1 },
        ],
      },
    ],
  },
};

/** 横の欄(nico-video-watch-entry.js)が nls_nico_video_watch_card_v1 に書くのと同じ形 */
function storedNicoCardWrap() {
  const rows = nicoVideoCommentRowsFromNvcommentJson(NV);
  const support = unpackNicoVideoSupport(mergeNicoVideoSupportAttr('', { gifts: [{ userId: '143729831', name: '7728F', avatarUrl: '', itemName: 'マカロン', point: 300 }] }));
  const pc = nicoVideoPeopleAndComments({ rows, support, nowMs: NOW });
  const card = buildNicoVideoWatchCardModel({
    videoId: 'sm9',
    title: '<b>新・豪血寺一族</b>',
    viewCount: 12345,
    ownerId: '4',
    ownerName: '投稿者',
    videoAuthors: pc.authors,
    videoComments: pc.comments,
    facts: { commentTotal: 6789, likes: 50, bookmarks: 7 },
    nowMs: NOW,
  });
  return JSON.parse(JSON.stringify({ videoId: 'sm9', at: NOW, card }));
}

/** marketing-export-entry.js の runExport と同じ手順(関所の後・カードから作る→集計→HTML) */
function exportHtmlFromStoredCard(/** @type {any} */ wrap, lid = 'sm9') {
  const snapshot = /** @type {any} */ (nicoVideoExportSnapshotFromCard(wrap, lid));
  const comments = nicoVideoExportCommentsFromCard(wrap, lid);
  const facts = snapshot?.platformFacts;
  const videoReport = facts && isVideoReportKind(facts.contentKind)
    ? { platformId: snapshot.platform || 'niconico', contentKind: String(facts.contentKind), facts: { ...facts } }
    : null;
  const report = aggregateMarketingReport(comments, lid, { contentKind: 'video' });
  const html = buildMarketingDashboardHtml(report, {
    commentsForAnalytics: comments,
    contentKind: 'video',
    broadcastTitle: String(snapshot?.broadcastTitle || ''),
    ...(videoReport ? { videoReport } : {}),
  });
  return { snapshot, comments, html };
}

describe('ニコ動の動画でマーケHTML を開く ID', () => {
  it.each([['sm9', true], ['so123', true], ['nm45', true], ['SM9', true], ['lv1', false], ['ch1', false], ['', false], ['sm', false]])('%s → %s', (id, want) => {
    expect(isNicoVideoMarketingId(id)).toBe(want);
  });
  it('行に名前が入っていても、数字の ID の人の顔はレポートに渡る', () => {
    const rows = nicoVideoExportCommentsFromCard(storedNicoCardWrap(), 'sm9').filter((c) => /^\d+$/.test(c.userId));
    expect(rows.length).toBeGreaterThan(0);
    for (const c of rows) expect(c.avatarUrl, c.userId).toMatch(/^https:/);
  });

  it('前面のページの身元がニコ動の動画なら、その動画ID(前のライブの lv を開かない)', () => {
    const id = videoIdentityFromUrl('https://www.nicovideo.jp/watch/sm9');
    expect(nicoVideoMarketingIdOf(id)).toBe('sm9');
    // v0.1.2291: 開くのは、いまのページのカードがあり本文が1件以上あるときだけ
    expect(marketingExportLidForPanel('lv111', 'lv222', { .../** @type {any} */ (id), card: storedNicoCardWrap() })).toBe('sm9');
    expect(marketingExportLidForPanel('lv111', 'lv222', id)).toBe('');
  });
  it('ニコ生・YouTube・身元なしは今までどおり(横の欄の liveId → 保存ボタンの liveId)', () => {
    expect(marketingExportLidForPanel('LV111', 'lv222', null)).toBe('lv111');
    expect(marketingExportLidForPanel('', 'lv222', null)).toBe('lv222');
    expect(marketingExportLidForPanel('', '', null)).toBe('');
    expect(marketingExportLidForPanel('lv111', '', videoIdentityFromUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'))).toBe('lv111');
    // v0.1.2291: 動画のページの身元なのにカードが合わないときは、前のライブの lv を開かない
    expect(marketingExportLidForPanel('lv111', '', { service: 'niconico', key: 'lv5' })).toBe('');
  });
});

describe('ニコ動のカード → レポートの入力', () => {
  it('人ごとの本文が記録の行になる(古い順・本文の無い人と匿名のまとめは行にしない)', () => {
    const rows = nicoVideoExportCommentsFromCard(storedNicoCardWrap(), 'sm9');
    expect(rows.length).toBeGreaterThanOrEqual(4);
    expect(rows.map((r) => r.text)).toEqual(expect.arrayContaining(['>>100 わかる', 'すごい！最高', 'ありがとう']));
    for (const r of rows) {
      expect(r.liveId).toBe('sm9');
      expect(r.userId).toBeTruthy();
      expect(Number(r.capturedAt)).toBeGreaterThan(0);
    }
    const times = rows.map((r) => Number(r.capturedAt));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
  it('公式の数: 再生・コメント・いいね・マイリスト。読めないものは null(0 にしない)', () => {
    const snap = nicoVideoExportSnapshotFromCard(storedNicoCardWrap(), 'sm9');
    expect(snap?.platformFacts).toMatchObject({ contentKind: 'video', platform: 'niconico', viewCount: 12345, commentCount: 6789, likeCount: 50, bookmarkCount: 7 });
    const wrap = storedNicoCardWrap();
    wrap.card.facts = {};
    wrap.card.viewCount = null;
    expect(nicoVideoExportSnapshotFromCard(wrap, 'sm9')?.platformFacts).toMatchObject({ viewCount: null, commentCount: null, likeCount: null, bookmarkCount: null });
  });
  it('別の動画・壊れたカード・古いカードでは何も作らない(落ちない)', () => {
    const wrap = storedNicoCardWrap();
    expect(nicoVideoExportCommentsFromCard(wrap, 'sm10')).toEqual([]);
    expect(nicoVideoExportSnapshotFromCard(wrap, 'sm10')).toBeNull();
    for (const bad of [null, undefined, {}, { videoId: 'sm9' }, { videoId: 'sm9', card: { behavior: null } }, 'x']) {
      expect(nicoVideoExportCommentsFromCard(bad, 'sm9')).toEqual([]);
    }
  });
  it('行は上限まで(新しい側を残す)', () => {
    const many = Array.from({ length: VIDEO_ROWS_CAP + 50 }, (_, i) => ({ id: `c${i}`, text: `t${i}`, at: NOW - i * 1000 }));
    const wrap = { videoId: 'sm9', at: NOW, card: { videoId: 'sm9', platform: 'niconico', behavior: { rows: [{ id: '1', name: 'a', comments: many }] } } };
    const rows = nicoVideoExportCommentsFromCard(wrap, 'sm9');
    expect(rows.length).toBe(VIDEO_ROWS_CAP);
    expect(rows.at(-1)?.text).toBe('t0');
  });
});

describe('入口から builder まで: 保存したニコ動のカードからマーケHTML を作る', () => {
  const { html, comments } = exportHtmlFromStoredCard(storedNicoCardWrap());
  it('コメントが0件で止まらない', () => {
    expect(comments.length).toBeGreaterThan(0);
  });
  it('動画の章に、ニコ動の公式の数(再生・コメント・高評価・マイリスト)が数で出る', () => {
    const i = html.indexOf(`id="${VIDEO_CHAPTER_ID}"`);
    expect(i).toBeGreaterThan(0);
    const chapter = html.slice(i, html.indexOf('</section>', i));
    expect(chapter).toContain('この動画の公式の数字と気持ち');
    expect(chapter).toContain('<th>再生</th><td>12,345 回</td>');
    expect(chapter).toContain('<th>コメント</th><td>6,789 件</td>');
    expect(chapter).toContain('<th>高評価</th><td>50</td>');
    expect(chapter).toContain('<th>マイリスト</th><td>7</td>');
    expect(chapter).toContain(`本文のあるコメント ${comments.filter((c) => String(c.text || '').trim()).length} 件`);
  });
  it('タイトルはエスケープされる', () => {
    expect(html).not.toContain('<b>新・豪血寺一族</b>');
  });
});

describe('マーケ分析タブが受け付ける ID(チャンネル放送の ch… も開く)', () => {
  it.each([
    ['lv349876543', true],
    ['ch2646436', true],
    ['CH2646436', true],
    ['sm9', true],
    ['so123', true],
    ['nm45', true],
    ['', false],
    ['ch', false],
    ['lv', false],
    ['co123', false],
    ['ch2646436x', false]
  ])('%s → %s', (id, want) => {
    expect(isMarketingExportProgramId(id)).toBe(want);
  });
});

describe('書き出しの配線(marketing-export-entry.js)', () => {
  const src = readFileSync(join(process.cwd(), 'src/extension/marketing-export-entry.js'), 'utf8').replace(/\r\n/g, '\n');
  const run = src.slice(src.indexOf('async function runExport(lid)'));
  it('関所(passSupporterGate)を通ってから、ニコ動のカードを読む', () => {
    const gate = run.indexOf('passSupporterGate()');
    const card = run.indexOf('KEY_NICO_VIDEO_WATCH_CARD');
    expect(gate).toBeGreaterThan(0);
    expect(card).toBeGreaterThan(gate);
  });
  it('URL の ?lv= は isMarketingExportProgramId で読む(ch… を弾く手書きの lv 判定に戻さない)', () => {
    const fn = src.slice(src.indexOf('function liveIdFromUrl()'), src.indexOf('// ── stage 2'));
    expect(fn).toContain('isMarketingExportProgramId(lv)');
    expect(fn).not.toMatch(/\/\^lv\\d/);
    expect(src).not.toContain('function isExportProgramId(');
  });
  it('ch… もニコ生の配信として扱う(関所の案内・レポートの種類)', () => {
    expect(src).toContain("if (!platformId && isBroadcastId(lid)) platformId = 'niconico';");
    expect(run).toContain('(!marketingView && isBroadcastId(lid) && !isYtPseudoLvShape(lid))');
  });
  it('カードの行は「コメントが0件です」の判定より前に入る', () => {
    expect(run.indexOf('videoCardExportComments(')).toBeLessThan(run.indexOf("showErrorStage('コメントが0件です"));
  });
  it('ニコ動の動画ID・録画の仮の lv でなければカードを読まない(ニコ生 lv の入口は今までどおり・v0.1.2291)', () => {
    expect(run).toMatch(/if \(isNicoVideoMarketingId\(lid\) \|\| isYtPseudoLvShape\(lid\)\) \{\n\s+try \{\n\s+const bag = .*KEY_NICO_VIDEO_WATCH_CARD/);
  });
});
