import { describe, expect, it } from 'vitest';
import {
  analyzeViewerSurges,
  viewerSurgePanelNote,
  viewerSurgeSentence,
  viewerSurgeSupported,
} from './viewerSurge.js';
import { sectionViewerSurgeHtml } from './viewerSurgeHtml.js';

const T0 = Date.UTC(2026, 11, 7, 11, 0, 0);
const MIN = 60_000;

/** 1分ごとの視聴者数 @param {number[]} values */
function rows(values) {
  return values.map((v, i) => ({ capturedAt: T0 + i * MIN + 5_000, officialViewerCount: v }));
}

/**
 * 分ごとに n 人がコメント(人の名前は分の範囲で使い回す)
 * @param {number} fromMin @param {number} toMin @param {number} perMin @param {string} [tag]
 */
function talk(fromMin, toMin, perMin, tag = 'u') {
  const out = [];
  for (let m = fromMin; m < toMin; m += 1) {
    for (let k = 0; k < perMin; k += 1) out.push({ capturedAt: T0 + m * MIN + 10_000 + k, userId: `${tag}${k}`, text: 'こんにちは' });
  }
  return out;
}

const flat = (n, v) => Array.from({ length: n }, () => v);

describe('viewerSurgeSupported', () => {
  it('今見ている人数を記録しているサービスだけ', () => {
    for (const id of ['youtube', 'twitch', 'kick', 'tiktok', 'showroom', 'mixch', 'whowatch', 'twitcasting']) {
      expect(viewerSurgeSupported(id)).toBe(true);
    }
    expect(viewerSurgeSupported('niconico')).toBe(false);
    expect(viewerSurgeSupported('abema')).toBe(false);
    expect(viewerSurgeSupported('')).toBe(false);
  });
});

describe('analyzeViewerSurges', () => {
  it('視聴者だけ増えてコメントした人が増えない=理由が見当たらない', () => {
    const v = [...flat(15, 100), 200, 400, 800, 1200, ...flat(20, 1200)];
    const r = analyzeViewerSurges({ sessionRows: rows(v), comments: talk(0, v.length, 5) });
    expect(r.surges).toHaveLength(1);
    const s = r.surges[0];
    expect(s.from).toBe(100);
    expect(s.to).toBe(1200);
    expect(s.reason).toBe('unexplained');
    expect(viewerSurgeSentence(s)).toContain('増えた理由は記録に見当たりません');
  });

  it('増えたあとコメントした人も増えた=人が来た', () => {
    const v = [...flat(15, 100), 200, 300, ...flat(20, 300)];
    const comments = [...talk(0, 15, 5), ...talk(15, v.length, 15, 'n')];
    const s = analyzeViewerSurges({ sessionRows: rows(v), comments }).surges[0];
    expect(s.reason).toBe('people');
    expect(s.newPeople).toBe(15);
  });

  it('同じ時間のレイドで説明できる=レイド', () => {
    const v = [...flat(15, 100), 400, ...flat(20, 400)];
    const comments = [...talk(0, v.length, 5), { capturedAt: T0 + 15 * MIN, ytKind: 'tw_raid', ytAmount: 280, userId: 'raider' }];
    const s = analyzeViewerSurges({ sessionRows: rows(v), comments }).surges[0];
    expect(s.reason).toBe('raid');
    expect(s.raidViewers).toBe(280);
    expect(viewerSurgeSentence(s)).toContain('レイド・ホストで 280人');
  });

  it('増えた直後はまだ判断しない', () => {
    const v = [...flat(15, 100), 400, 400];
    const s = analyzeViewerSurges({ sessionRows: rows(v), comments: talk(0, v.length, 5) }).surges[0];
    expect(s.reason).toBe('pending');
  });

  it('ゆっくり増えたもの・小さな増え方は出さない', () => {
    const slow = Array.from({ length: 60 }, (_, i) => 100 + i * 2);
    expect(analyzeViewerSurges({ sessionRows: rows(slow), comments: [] }).surges).toHaveLength(0);
    const small = [...flat(10, 20), 45, ...flat(10, 45)];
    expect(analyzeViewerSurges({ sessionRows: rows(small), comments: [] }).surges).toHaveLength(0);
  });

  it('推定値・0人の行は使わない', () => {
    const r = analyzeViewerSurges({
      sessionRows: [
        { capturedAt: T0, officialViewerCount: null, peakConcurrentEstimate: 50 },
        { capturedAt: T0 + MIN, officialViewerCount: 0, peakConcurrentEstimate: 900 },
      ],
      comments: [],
    });
    expect(r.minutes).toHaveLength(0);
    expect(r.per100).toBeNull();
  });

  it('視聴者100人あたり1分にコメントした人', () => {
    const r = analyzeViewerSurges({ sessionRows: rows(flat(5, 200)), comments: talk(0, 5, 4) });
    expect(r.per100).toBe(2);
  });

  it('お知らせ・フォローは発言として数えない', () => {
    const v = [...flat(15, 100), 400, ...flat(20, 400)];
    const follows = Array.from({ length: 30 }, (_, i) => ({ capturedAt: T0 + (16 + (i % 10)) * MIN, ytKind: 'follow', userId: `f${i}` }));
    const s = analyzeViewerSurges({ sessionRows: rows(v), comments: [...talk(0, v.length, 5), ...follows] }).surges[0];
    expect(s.reason).toBe('unexplained');
    expect(s.follows).toBe(30);
  });
});

describe('画面に出す形', () => {
  const v = [...flat(15, 100), 200, 400, 800, 1200, ...flat(20, 1200)];
  const sessionRows = rows(v);
  const comments = talk(0, v.length, 5);
  const end = T0 + (v.length - 1) * MIN;

  it('横の欄: 理由が見当たらない増え方が30分以内にあるときだけ一言', () => {
    const note = viewerSurgePanelNote({ platformId: 'kick', sessionRows, comments, now: end });
    expect(note).toContain('増えた理由は記録に見当たりません');
    expect(note).toContain('マーケ分析レポート');
    expect(viewerSurgePanelNote({ platformId: 'kick', sessionRows, comments, now: end + 60 * MIN })).toBe('');
    expect(viewerSurgePanelNote({ platformId: 'niconico', sessionRows, comments, now: end })).toBe('');
  });

  it('レポート: 赤い帯と断定しない一文。出せないサービスは章ごと出さない', () => {
    const html = sectionViewerSurgeHtml({ platformId: 'kick', concurrentLabel: '視聴者数', sessionRows, comments });
    expect(html).toContain('id="mkt-viewer-surge"');
    expect(html).toContain('rgb(248 113 113 / 15%)');
    expect(html).toContain('ボットかどうかは分かりません');
    expect(sectionViewerSurgeHtml({ platformId: 'abema', concurrentLabel: '視聴数', sessionRows, comments })).toBe('');
  });
});
