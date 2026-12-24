// @vitest-environment happy-dom
import { videoCommentFeedBarHtml, videoCommentFeedMore } from './videoWatch/videoCommentFeedBar.js';
import { createVenueStatStrip, VENUE_STAT_WAIT_MAX_MS } from './venueStatStrip.js';
import { videoLoadProgressText, videoTopStatsHtml } from './videoWatch/videoTopStats.js';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { LOADING_MARK_CSS, createLoadingMark, isLoadingText, loadingAttrHtml, setTextWithLoading } from './loadingMark.js';

const popup = readFileSync('extension/popup.html', 'utf8');

describe('読み込み中の部品', () => {
  it('読み込み中の札だけを見分ける', () => {
    for (const t of ['読み込み中', '読み込み中… 34%', '（接続中…）', 'コメントを読み込んでいます…', '話者一覧を取得中']) expect(isLoadingText(t)).toBe(true);
    for (const t of ['', null, '0', '1,234', '✓ 読み込み完了', '—']) expect(isLoadingText(t)).toBe(false);
  });

  it('文字が読み込み中なら輪が付き、数が入れば外れる', () => {
    const el = document.createElement('div');
    setTextWithLoading(el, '読み込み中');
    expect(el.dataset.nlLoading).toBe('text');
    setTextWithLoading(el, '1,234');
    expect(el.dataset.nlLoading).toBeUndefined();
    expect(el.textContent).toBe('1,234');
  });

  it('同じ文字なら書き直さない(描き直しのたびに輪が最初から回らない)', () => {
    const el = document.createElement('div');
    setTextWithLoading(el, '読み込み中');
    const node = el.firstChild;
    setTextWithLoading(el, '読み込み中');
    expect(el.firstChild).toBe(node);
  });

  it('HTML を文字列で組む所には属性を渡す', () => {
    expect(loadingAttrHtml('読み込み中…')).toBe(' data-nl-loading="text"');
    expect(loadingAttrHtml('✓ 読み込み完了')).toBe('');
  });

  it('流れる線は文字を持たない', () => {
    expect(createLoadingMark(document, 'panel', '読み込み中').getAttribute('role')).toBe('status');
    expect(createLoadingMark(document, 'line').getAttribute('role')).toBeNull();
  });
});

describe('横の欄と POP の画面(popup.html)', () => {
  it('見た目は部品の写しと1文字も違わない', () => {
    expect(popup).toContain(LOADING_MARK_CSS);
  });

  it('「読み込み中」と書いた所は、全部この部品を通っている', () => {
    const body = new DOMParser().parseFromString(popup, 'text/html').body;
    body.querySelectorAll('script, style').forEach((el) => el.remove());
    const missed = [...body.querySelectorAll('*')]
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && /読み込み中|よみこんでいる|ローディング/.test(n.nodeValue || '')))
      .filter((el) => !el.closest('[data-nl-loading]'))
      .map((el) => el.outerHTML.slice(0, 120));
    expect(missed).toEqual([]);
    expect(body.querySelectorAll('[data-nl-loading]').length).toBeGreaterThan(4);
  });
});

it('読むのを止めた動画は、読み込み中と言わない(輪も付かない)', () => {
  const paused = { commentFeed: { loading: false, mode: '', hasMore: true } };
  const t = videoLoadProgressText(paused, { recorded: 1005, officialComments: 3080 });
  expect(t).toEqual({ label: '途中まで読みました 32%', hint: '' });
  expect(loadingAttrHtml(t.label)).toBe('');
});

it('コメントが0件の動画は、読み終わったあとも待ち続けない', () => {
  const card = (/** @type {object} */ o) => ({ kind: 'video', platform: 'youtube', videoId: 'qDrbNNuRuHI', viewCount: 5, facts: { commentTotal: 0 }, commentFeed: {}, ...o });
  document.body.innerHTML = videoTopStatsHtml(card({}));
  expect(document.querySelector('.nl-video-stat-load')?.textContent).toBe('コメントはまだありません');
  expect(document.querySelector('[data-nl-loading]')).toBeNull();
  // ニコニコ動画・ツイキャスの読み始める前: 続きがあると分かっている間は「ない」と言わない
  document.body.innerHTML = videoTopStatsHtml(card({ commentFeed: { loaded: 0, loading: false, hasMore: true } }));
  expect(document.querySelector('.nl-video-stat-load')?.textContent).toContain('読み込み中');
  document.body.innerHTML = videoTopStatsHtml(card({ facts: { commentTotal: 3 } }));
  expect(document.querySelector('.nl-video-stat-load')?.getAttribute('data-nl-loading')).toBe('text');
});

it('途中で止めた動画は、続きの読み方を言う', () => {
  const card = { kind: 'video', platform: 'youtube', videoId: 'qDrbNNuRuHI', viewCount: 5, facts: { commentTotal: 100 }, commentFeed: { loading: false, mode: '', hasMore: true, loaded: 34 } };
  expect(videoTopStatsHtml(card)).toContain('「全部読む」で続きを読めます');
});

it('コメントが0件の動画には、続きを読むボタンを出さない', () => {
  expect(videoCommentFeedMore({}, { pageTotal: 0 })).toBeNull();
  expect(videoCommentFeedBarHtml({}, { pageTotal: 0 })).toBe('');
  // 件数が分からない・1件以上・続きがあると分かっているときは今までどおり
  for (const [state, pageTotal] of [[{}, null], [{}, 3], [{ hasMore: true, loaded: 0 }, 0], [{ loaded: 2 }, 0]]) {
    expect(videoCommentFeedMore(state, { pageTotal })?.label).toBe('続きを読む');
    expect(videoCommentFeedBarHtml(state, { pageTotal })).toContain('全部読む');
  }
});

it('会場の数字の「読み込み中」は上限で隠れ、数が来たらまた出る', () => {
  vi.useFakeTimers();
  try {
    const strip = createVenueStatStrip(document, { platform: 'tiktok' });
    const paint = (text) => strip.paint({ source: 'none', stale: false, ageMs: null, contentKind: '', items: [{ key: 'concurrent', label: '視聴者数', text, unit: '', isPlaceholder: !/\d/.test(text), face: '' }] });
    const cell = () => strip.el.querySelector('[data-stat="concurrent"]');
    paint('読み込み中');
    expect(cell().querySelector('[data-nl-loading]')).not.toBeNull();
    vi.advanceTimersByTime(VENUE_STAT_WAIT_MAX_MS);
    paint('読み込み中');
    expect(cell().hidden).toBe(true);
    expect(strip.el.querySelector('[data-nl-loading]')).toBeNull();
    paint('120');
    expect(cell().hidden).toBe(false);
    vi.advanceTimersByTime(VENUE_STAT_WAIT_MAX_MS * 2);
    paint('読み込み中');
    expect(cell().hidden).toBe(false);
    vi.advanceTimersByTime(VENUE_STAT_WAIT_MAX_MS);
    strip.restart();
    paint('読み込み中');
    expect(cell().hidden).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
