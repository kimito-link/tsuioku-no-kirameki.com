import { Window } from 'happy-dom';
import { describe, it, expect } from 'vitest';
import { failInlineImg } from '../../tests/helpers/failInlineImg.js';
import { avatarFallbackFaceForUrl } from './avatarFallbackFromUrl.js';
import { estimateViewerRetention, formatRecordingWindowNote, VIEWER_RETENTION_MIN_DURATION_MS } from './viewerRetentionEstimate.js';
import { buildViewerRetentionSectionHtml, VIEWER_RETENTION_OPEN_ROWS } from './viewerRetentionSectionHtml.js';

const T0 = Date.parse('2026-11-03T12:00:00.000Z');
const MIN = 60_000;
/** @param {string} uid @param {number} min @param {string} [text] */
const c = (uid, min, text = 'わこつ') => ({ userId: uid, capturedAt: T0 + min * MIN, text, nickname: `n${uid}` });

describe('estimateViewerRetention', () => {
  // 配信 60分 → 終盤・序盤の幅は 6分(10%)
  const comments = [
    c('1', 0), c('1', 30), c('1', 59), // 始まりから最後まで
    c('2', 20), c('2', 58), // 途中から最後まで
    c('3', 1), c('3', 25), // 始まりから途中まで
    c('4', 40), // 1回だけ・途中
    c('999', 60), // 配信者(除外)・配信の終わりはこの人を含めない
    c('5', 60),
    { userId: '', capturedAt: T0 + 10 * MIN, text: 'x' }, // ID なしは数えない
    { userId: 'sys', capturedAt: T0 + 5 * MIN, text: '「料理」が好きな3人が来場しました' }
  ];
  const est = estimateViewerRetention(comments, { broadcasterUserId: '999' });

  it('最後まで見た人の割合を出す', () => {
    expect(est.ok).toBe(true);
    expect(est.totalUsers).toBe(5);
    expect(est.durationMs).toBe(60 * MIN);
    expect(est.edgeWindowMs).toBe(6 * MIN);
    expect(est.stayedCount).toBe(3); // 1,2,5
    expect(est.stayedPct).toBe(60);
  });

  it('一人ずつの視聴維持率を出す', () => {
    const by = Object.fromEntries(est.users.map((u) => [u.userId, u]));
    expect(by['1'].retentionPct).toBe(100);
    expect(by['1'].stayedToEnd && by['1'].fromStart).toBe(true);
    expect(by['2'].retentionPct).toBe(66.7); // 20分〜60分
    expect(by['3'].retentionPct).toBe(41.7); // 0〜25分(序盤にいた=始まりから)
    expect(by['3'].stayedToEnd).toBe(false);
    expect(by['4'].retentionPct).toBe(0);
    expect(by['4'].singleComment).toBe(true);
    expect(est.users[0].userId).toBe('1'); // 最後まで→維持率の高い順
  });

  it('始まりから最後までの割合', () => {
    expect(est.fromStartCount).toBe(2); // 1,3
    expect(est.fromStartStayedCount).toBe(1);
    expect(est.fromStartStayedPct).toBe(50);
  });

  it('番組の開始時刻があればそれを始まりにする', () => {
    const e2 = estimateViewerRetention([c('1', 10), c('1', 70)], { programStartAtMs: T0 });
    expect(e2.startSource).toBe('program');
    expect(e2.durationMs).toBe(70 * MIN);
    expect(e2.users[0].retentionPct).toBe(85.7); // 10〜70分 ÷ 70分
  });

  it('短すぎる配信・空は判定しない', () => {
    expect(estimateViewerRetention([c('1', 0), c('2', 3)]).ok).toBe(false);
    expect(estimateViewerRetention([]).totalUsers).toBe(0);
    expect(estimateViewerRetention(null).ok).toBe(false);
  });
});

describe('buildViewerRetentionSectionHtml', () => {
  const est = estimateViewerRetention([c('1', 0), c('1', 60), c('2', 10)]);
  it('全体の数字・一人ずつの表・推定の根拠を出す', () => {
    const html = buildViewerRetentionSectionHtml(est);
    expect(html).toContain('id="mkt-viewer-retention"');
    expect(html).toContain('50%');
    expect(html).toContain('推定の根拠');
    expect(html).toContain('最後まで');
    expect(html).toContain('途中まで');
  });
  it('共有用に伏せるときは名前を伏せる', () => {
    const html = buildViewerRetentionSectionHtml(est, { maskShare: true });
    expect(html).not.toContain('n1');
    expect(html).toContain('伏せ字');
  });
  it('判定できないときは理由を出す', () => {
    const html = buildViewerRetentionSectionHtml(estimateViewerRetention([c('1', 0), c('1', 2)]));
    expect(html).toContain('6分より短い');
  });
  it('誰もいなければ章ごと出さない', () => {
    expect(buildViewerRetentionSectionHtml(estimateViewerRetention([]))).toBe('');
  });
  it('v0.1.1856: 人が多いと上位だけ開き、残りは「残り N 人」に畳む(スクロールを軽くする)', () => {
    const many = [];
    for (let u = 0; u < VIEWER_RETENTION_OPEN_ROWS + 7; u++) many.push(c(String(1000 + u), u % 60), c(String(1000 + u), 59));
    const html = buildViewerRetentionSectionHtml(estimateViewerRetention(many));
    expect(html).toContain('<details class="mkt-vr__rest"><summary>残り 7人を見る</summary>');
    const [openPart, restPart] = html.split('<details class="mkt-vr__rest"');
    expect((openPart.match(/<tr>\n<td>/g) || []).length).toBe(VIEWER_RETENTION_OPEN_ROWS);
    expect((restPart.match(/<tr>\n<td>/g) || []).length).toBe(7);
  });
});

const ALL_PLATFORMS = ['niconico', 'youtube', 'twitch', 'kick', 'twitcasting', 'showroom', 'mixch', 'abema', 'tiktok', 'whowatch'];

describe('視聴維持率の表はどのサービスでも表示名と identicon に揃える', () => {
  it('内部 ID を名前にせず、壊れた顔はニコの灰色ではなく identicon に倒す', () => {
    for (const platform of ALL_PLATFORMS) {
      const anonId = platform === 'niconico' ? 'a:abcdefg' : 'tw:438946545';
      const comments = [
        { userId: anonId, capturedAt: T0, text: 'hi', nickname: anonId, avatarUrl: 'https://example.invalid/broken.png' },
        { userId: anonId, capturedAt: T0 + 60 * MIN, text: 'bye', nickname: anonId, avatarUrl: 'https://example.invalid/broken.png' },
        { userId: 'lantern', capturedAt: T0 + 10 * MIN, text: 'yo', nickname: 'Lantern' },
        { userId: 'lantern', capturedAt: T0 + 59 * MIN, text: 'yo2', nickname: 'Lantern' },
      ];
      const html = buildViewerRetentionSectionHtml(estimateViewerRetention(comments), { platformId: platform });
      expect(html, platform).toContain('id="mkt-viewer-retention"');
      expect(html, platform).toContain('Lantern');
      expect(html, platform).not.toContain('usericon/defaults');
      expect(html, platform).not.toContain('a:abcdefg');
      expect(html, platform).not.toContain('（tw:');
      expect(html, platform).toMatch(/onerror="this\.onerror=null;this\.src='data:image/);
      const visibleNames = [...html.matchAll(/<td>([\s\S]*?)<\/td>/g)]
        .map((m) => m[1].replace(/<[^>]+>/g, ''))
        .filter((t) => t && !/^\d+$/.test(t) && !/分|始まり|最後|途中/.test(t));
      expect(visibleNames.some((n) => /a:|（tw:|login:/.test(n)), `${platform} names=${visibleNames.join('|')}`).toBe(false);
    }
  });

  it('読めない顔は、その画像の URL のゆっくり顔になる', async () => {
    const src = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/12/12345.jpg';
    const comments = [
      { userId: '12345', capturedAt: T0, text: 'hi', nickname: 'のどか', avatarUrl: src },
      { userId: '12345', capturedAt: T0 + 60 * MIN, text: 'bye', nickname: 'のどか', avatarUrl: src }
    ];
    const html = buildViewerRetentionSectionHtml(estimateViewerRetention(comments), { platformId: 'niconico' });
    const window = new Window();
    const holder = window.document.createElement('div');
    holder.innerHTML = html;
    window.document.body.appendChild(holder);
    const img = holder.querySelector('img.mkt-vr__av');
    expect(img).toBeTruthy();
    failInlineImg(img);
    expect(img.getAttribute('src')).toBe(avatarFallbackFaceForUrl(src));
    await window.happyDOM.close();
  });
});

describe('途中からの短い記録では視聴維持率を判定しない', () => {
  it('終盤だけの記録は番組開始を分母にせず、100% と 1.2% の食い違いを出さない', () => {
    // 6時間の番組のうち、記録は 5時間53分〜の約7分
    const comments = [];
    for (let i = 0; i < 8; i += 1) {
      comments.push(c(String(i + 1), 353 + i, '終盤'));
    }
    const est = estimateViewerRetention(comments, { programStartAtMs: T0 });
    expect(est.partialRecording).toBe(true);
    expect(est.startSource).toBe('recording');
    expect(est.ok).toBe(false);
    expect(est.reason).toContain('記録が短いため判定できません');
    expect(est.recordingNote).toBe('記録は5時間53分〜の約7分です');
    expect(est.stayedPct).toBe(0);
    expect(est.avgRetentionPct).toBe(0);
    expect(formatRecordingWindowNote(T0, T0 + 353 * MIN, T0 + 360 * MIN)).toBe('記録は5時間53分〜の約7分です');

    const html = buildViewerRetentionSectionHtml(est, {
      audienceParticipation: { shareText: '視聴者数の山 67,112人のうち 0.85%' },
    });
    expect(html.indexOf('視聴者数の山 67,112人のうち 0.85%')).toBeGreaterThan(-1);
    expect(html.indexOf('視聴者数の山 67,112人のうち 0.85%')).toBeLessThan(html.indexOf('全体の視聴維持率'));
    expect(html).toContain('—（記録が短いため判定できません）');
    expect(html).toContain('記録は5時間53分〜の約7分です');
    expect(html).not.toMatch(/>100%</);
    expect(html).not.toContain('1.2%');
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('途中からでも記録が十分に長ければ、記録窓を始まりにして判定する', () => {
    // 4時間の番組のうち、後半2時間を記録
    const comments = [
      c('1', 120), c('1', 240),
      c('2', 180), c('2', 239),
    ];
    const est = estimateViewerRetention(comments, { programStartAtMs: T0 });
    expect(est.partialRecording).toBe(true);
    expect(est.startSource).toBe('recording');
    expect(est.ok).toBe(true);
    expect(est.durationMs).toBe(120 * MIN);
    expect(est.startMs).toBe(T0 + 120 * MIN);
    const by = Object.fromEntries(est.users.map((u) => [u.userId, u]));
    expect(by['1'].fromStart).toBe(true);
    expect(by['1'].stayedToEnd).toBe(true);
    expect(by['1'].retentionPct).toBe(100);
  });

  it('序盤が静かなだけの配信は、従来どおり番組開始を始まりにする', () => {
    const e2 = estimateViewerRetention([c('1', 10), c('1', 70)], { programStartAtMs: T0 });
    expect(e2.partialRecording).toBe(false);
    expect(e2.startSource).toBe('program');
    expect(e2.ok).toBe(true);
    expect(e2.durationMs).toBe(70 * MIN);
  });

  it('6分より短い記録は従来どおり判定しない', () => {
    const est = estimateViewerRetention([c('1', 0), c('2', 3)]);
    expect(est.ok).toBe(false);
    expect(est.reason).toContain('6分より短い');
    const html = buildViewerRetentionSectionHtml(est);
    expect(html).toContain('—（記録が短いため判定できません）');
    expect(VIEWER_RETENTION_MIN_DURATION_MS).toBe(6 * 60_000);
  });
});
