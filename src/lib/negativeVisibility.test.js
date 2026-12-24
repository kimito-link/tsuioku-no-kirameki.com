// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { COMMENT_TEXT_CLASSES, auditNegativeShown, isNegativeHidden, shownTimelineMirror, withoutHiddenNegative } from './negativeVisibility.js';
import { applyStoredMoodPrefs, KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_COMMENTS, onNegativeVisibilityChange } from './moodPrefs.js';
import { buildVenueHoverCardModel } from './venueHoverCard.js';
import { buildVideoVenueGridModel, videoSeatEligibleAuthorCount } from './videoVenueGrid.js';
import { extractCommentTopics } from './commentTopics.js';
import { extractUserCommentRows } from './comeviewActions.js';
import { filterVisibleComeviewTimeline } from './comeviewInstantRender.js';
import { pickTickerHighlightEntry } from './pickTickerHighlight.js';
import { speechEmptyMessage, speechFallbackListHtml } from './venueSpeechStats.js';
import { videoCommentsDetailHtml } from './videoWatch/videoCommentDetail.js';

const HARSH = '死ねよマジで';
const LIGHT = '下手だなあ';
const GOOD = '今日の歌もすごく良かったです';
const PLAIN = 'いま家に着きました';
const show = (/** @type {boolean} */ on) => applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: on });

beforeEach(() => show(false));
afterEach(() => applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: undefined, [KEY_MOOD_LIGHT_NEGATIVE]: undefined }));

describe('ネガティブなコメントを出さない設定', () => {
  it('ふだん(まだ選んでいない)は両方出す。一覧も同じものを返す', () => {
    show(/** @type {any} */ (undefined));
    const rows = [{ text: HARSH }, { text: GOOD }];
    expect(isNegativeHidden(HARSH)).toBe(false);
    expect(withoutHiddenNegative(rows)).toBe(rows);
  });

  it('外すと青いコメントだけが出ない。軽い辛口は「ネガティブに数える」に従う', () => {
    expect([HARSH, LIGHT, GOOD, PLAIN, ''].map(isNegativeHidden)).toEqual([true, true, false, false, false]);
    applyStoredMoodPrefs({ [KEY_MOOD_LIGHT_NEGATIVE]: false });
    expect([HARSH, LIGHT].map(isNegativeHidden)).toEqual([true, false]);
  });

  it('切り替えたときだけ知らせる', () => {
    const fn = vi.fn();
    onNegativeVisibilityChange(fn);
    show(false);
    expect(fn).toHaveBeenCalledTimes(0);
    show(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('出す場所ごと', () => {
  const now = 1_700_000_000_000;
  const row = (/** @type {string} */ text, /** @type {number} */ i) => ({ text, userId: '101', nickname: 'ひと', commentNo: String(i + 1), capturedAt: now - 1000 * (10 - i) });

  it('最新コメント・PICK UP は、最新がネガティブなら1つ前の出せるコメントを選ぶ', () => {
    const rows = [row(GOOD, 0), row(HARSH, 1)];
    expect(pickTickerHighlightEntry(rows, now).entry.text).toBe(GOOD);
    expect(pickTickerHighlightEntry(rows, now + 3_600_000).entry.text).toBe(GOOD);
    expect(pickTickerHighlightEntry([row(HARSH, 1)], now).entry).toBeNull();
  });

  it('コメント一覧: コメントは消え、ギフトは残る', () => {
    const items = /** @type {any} */ ([{ kind: 'comment', text: HARSH, userId: '1' }, { kind: 'comment', text: GOOD, userId: '1' }, { kind: 'gift', itemName: '花束', userId: '1' }]);
    expect(filterVisibleComeviewTimeline(items, new Set(), new Set()).map((x) => x.kind + (/** @type {any} */ (x).text || ''))).toEqual([`comment${GOOD}`, 'gift']);
  });

  it('その人の発言: 件数も出す分だけ。全部出さないときは「記録に無い」と言わない', () => {
    expect(extractUserCommentRows([row(HARSH, 0), row(GOOD, 1)], 'u:101')).toMatchObject({ total: 1, rows: [{ text: GOOD }] });
    const none = extractUserCommentRows([row(HARSH, 0)], 'u:101');
    expect(none).toEqual({ rows: [], total: 0, noneShown: true });
    expect(speechEmptyMessage('💬1', { noneShown: none.noneShown })).toBe('表示できる発言はありません');
    const html = speechFallbackListHtml([HARSH, GOOD], {}, (s) => s);
    expect(html).toContain(GOOD);
    expect(html).not.toContain(HARSH);
  });

  it('ホバーカード: 最後の発言も直近の発言も出さない', () => {
    const m = buildVenueHoverCardModel(/** @type {any} */ ({ uid: '101', displayName: 'ひと', count: 2, lastAt: now, nowMs: now, lastText: HARSH, recentTexts: [HARSH, GOOD] }));
    expect(m.lastText).toBe('');
    expect(m.recentTexts).toEqual([GOOD]);
  });

  it('動画の席: 出せるコメントが無い人の席は作らず、人数もそろう。返信も出さない', () => {
    const people = [
      { id: 'UC1', name: 'あ', commentCount: 1, comments: [{ id: 'a', text: HARSH }] },
      { id: 'UC2', name: 'い', commentCount: 2, comments: [{ id: 'b', text: HARSH }, { id: 'c', text: GOOD, replies: [{ id: 'r1', name: 'う', text: HARSH }, { id: 'r2', name: 'え', text: PLAIN }] }] },
    ];
    const model = buildVideoVenueGridModel({ contentKind: 'video', rows: people });
    const seats = model?.bands.flatMap((b) => b.seats) || [];
    expect(seats.map((s) => s.text)).toEqual([GOOD]);
    expect(seats[0].replies?.map((r) => r.text)).toEqual([PLAIN]);
    expect(videoSeatEligibleAuthorCount(people)).toBe(1);
    const html = videoCommentsDetailHtml(people[1].comments);
    expect(html).toContain(GOOD);
    expect(html).not.toContain(HARSH);
  });

  it('話題の弾幕・質問に出さない(作り済みの話題でも)', () => {
    const t = extractCommentTopics({ topics: { sig: 'x', topics: [], danmaku: [{ text: HARSH, people: 5 }, { text: 'かわいい', people: 4 }], questions: [{ text: 'なんでそんなに下手なの？死ね', people: 1 }] } });
    expect(t.danmaku.map((d) => d.text)).toEqual(['かわいい']);
    expect(t.questions).toEqual([]);
  });

  it('スマホへ送る一覧', () => {
    expect(shownTimelineMirror({ liveId: 'lv1', rows: [{ text: HARSH }, { text: GOOD }] })).toEqual({ liveId: 'lv1', rows: [{ text: GOOD }], negativeHidden: { lightNegative: true } });
    expect(shownTimelineMirror({ liveId: 'lv1', rows: [{ text: HARSH }] })).toEqual({ liveId: 'lv1', rows: [], negativeHidden: { lightNegative: true }, allHidden: true });
    expect(shownTimelineMirror({ liveId: 'lv1', rows: [] })).toEqual({ liveId: 'lv1', rows: [], negativeHidden: { lightNegative: true } });
    expect(shownTimelineMirror(null)).toBeNull();
  });
});

describe('計器', () => {
  it('出ているネガティブな本文を、場所ごとに数える', () => {
    document.body.innerHTML = `<span class="nlsb-bubble-text">${HARSH}</span><span class="nlsb-bubble-text">${GOOD}</span><p class="room-preview">${GOOD}</p>`;
    expect(auditNegativeShown(document)).toEqual({ shown: 3, leaked: 1, byWhere: { 'nlsb-bubble-text': { shown: 2, leaked: 1 }, 'room-preview': { shown: 1, leaked: 0 } } });
  });

  it('一覧の class は、どれも画面のコードにある(名前を変えて数え落とさない)', () => {
    const gone = COMMENT_TEXT_CLASSES.filter((cls) => {
      try { return !execFileSync('git', ['grep', '-lF', cls, '--', 'src', ':!src/lib/negativeVisibility.js', ':!*.test.js'], { cwd: process.cwd(), encoding: 'utf8' }).trim(); } catch { return true; }
    });
    expect(gone).toEqual([]);
  });
});
