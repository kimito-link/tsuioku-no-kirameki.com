/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { renderTopSupportRankStripInto } from './paintTopSupportRankStyleIntoElement.js';
import { officialDomRankBadgeThumb } from './topSupportRankStripLines.js';
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { resetBroadcasterAvatarMemoryForTests } from './broadcasterAvatarDisplay.js';

/**
 * ★churn 根治(v0.1.1038)の回帰防止。
 *   応援ランキング系レーンは diff-skip(前回と同一なら DOM を触らない)を持つが、freshnessNote は
 *   相対経過("3秒前"→"6秒前")で毎 paint 変わる。これを diff-skip キーに含めると rows 同一でも
 *   毎回 list を貼り替え churn していた(既知地雷 v1022)。本テストは「rows 同一 + freshness 変化」で
 *   本体 list が貼り替わらない(=churn しない)こと、freshness だけ in-place 更新されることを固定する。
 */

const ROOMS = [
  { userKey: 'a:AAA', nickname: '匿名A', count: 5, avatarUrl: '' },
  { userKey: '12345', nickname: '太郎', count: 3, avatarUrl: 'https://cdn/1.jpg' }
];

function paint(el, rooms, freshnessNote) {
  renderTopSupportRankStripInto(el, rooms, {
    noteText: 'テスト注記',
    unitSuffix: '貢',
    ariaLabel: '広告ランキング',
    freshnessNote,
    defaultThumbSrc: 'yukkuri.png',
    anonymousFallbackThumbSrc: 'blank.png'
  });
}

describe('renderTopSupportRankStripInto — churn 根治(freshness を diff-skip から分離)', () => {
  it('rows 同一で freshness だけ変わっても本体 list を貼り替えない(churn しない)', () => {
    const el = document.createElement('div');
    paint(el, ROOMS, '最終更新: 3秒前・自動更新中');
    const listBefore = el.querySelector('.nl-top-support-rank__list');
    const firstLineBefore = el.querySelector('[role="listitem"]');
    expect(listBefore).toBeTruthy();

    // freshness だけ変えて再 paint(rows は同一参照)。
    paint(el, ROOMS, '最終更新: 6秒前・自動更新中');
    const listAfter = el.querySelector('.nl-top-support-rank__list');
    const firstLineAfter = el.querySelector('[role="listitem"]');

    // ★本体 list の DOM ノードが同一=貼り替えていない(churn ゼロ)。
    expect(listAfter).toBe(listBefore);
    expect(firstLineAfter).toBe(firstLineBefore);
  });

  it('本体不変時でも freshness テキストは in-place で更新される', () => {
    const el = document.createElement('div');
    paint(el, ROOMS, '最終更新: 3秒前・自動更新中');
    const freshBefore = el.querySelector('.nl-top-support-rank__freshness');
    expect(freshBefore?.textContent).toBe('🕒 最終更新: 3秒前・自動更新中');

    paint(el, ROOMS, '最終更新: 6秒前・自動更新中');
    const freshAfter = el.querySelector('.nl-top-support-rank__freshness');
    // 同じ <p> ノードのまま textContent だけ更新(list churn なしで時刻は生きる)。
    expect(freshAfter).toBe(freshBefore);
    expect(freshAfter?.textContent).toBe('🕒 最終更新: 6秒前・自動更新中');
    expect(freshAfter?.getAttribute('aria-live')).toBe('polite');
  });

  it('rows が実際に変わったら本体 list を貼り替える(新データは反映)', () => {
    const el = document.createElement('div');
    paint(el, ROOMS, '最終更新: 3秒前');
    const listBefore = el.querySelector('.nl-top-support-rank__list');

    const rooms2 = [{ userKey: 'a:BBB', nickname: '匿名B', count: 9, avatarUrl: '' }];
    paint(el, rooms2, '最終更新: 3秒前');
    const listAfter = el.querySelector('.nl-top-support-rank__list');
    // 本体が変わったので貼り替わる(別ノード)。
    expect(listAfter).not.toBe(listBefore);
    expect(el.querySelectorAll('[role="listitem"]').length).toBe(1);
  });

  it('freshnessNote が空なら freshness の <p> を出さない/除去する', () => {
    const el = document.createElement('div');
    paint(el, ROOMS, '最終更新: 3秒前');
    expect(el.querySelector('.nl-top-support-rank__freshness')).toBeTruthy();
    // 空 note で再 paint(rows 同一)→ freshness を除去(list は不変)。
    paint(el, ROOMS, '');
    expect(el.querySelector('.nl-top-support-rank__freshness')).toBeNull();
  });

  it('XSS: freshnessNote は textContent 経由でエスケープされる(HTML として解釈されない)', () => {
    const el = document.createElement('div');
    paint(el, ROOMS, '最終更新: 3秒前');
    // 本体不変で in-place 更新経路に <script> を流す。
    paint(el, ROOMS, '<img src=x onerror=alert(1)>');
    const fresh = el.querySelector('.nl-top-support-rank__freshness');
    expect(fresh?.querySelector('img')).toBeNull(); // HTML 化されない
    expect(fresh?.textContent).toBe('🕒 <img src=x onerror=alert(1)>');
  });
});

describe('renderTopSupportRankStripInto — 配信者はゆっくり顔を出さない', () => {
  it('プローブ未完了でもイベント配信者タイルの src は identicon ではなく未取得バッジ', () => {
    resetBroadcasterAvatarMemoryForTests();
    const el = document.createElement('div');
    const identicon = anonymousIdenticonDataUrl('12345678', 64);
    const usericon = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/123/12345678.jpg';
    renderTopSupportRankStripInto(
      el,
      [
        {
          userKey: '12345678',
          nickname: 'ミュート',
          count: 100,
          avatarUrl: usericon,
          rankHint: 1,
          isBroadcaster: true
        }
      ],
      {
        noteText: '公式ランキング上位10名（リアルタイム）',
        unitSuffix: '💎',
        ariaLabel: 'イベントランキング',
        defaultThumbSrc: 'yukkuri.png',
        anonymousFallbackThumbSrc: 'blank.png',
        avatarLoadGuard: {
          pickDisplaySrc: () => identicon,
          noteRemoteAttempt: () => {}
        }
      }
    );
    const img = el.querySelector('img.nl-top-support-rank__thumb');
    expect(img).toBeTruthy();
    const src = img.getAttribute('src') || '';
    expect(src).toBe(officialDomRankBadgeThumb(1, '12345678'));
    expect(src).not.toBe(identicon);
    expect(src).not.toContain('yukkuri');
    expect(decodeURIComponent(src)).toContain('未取得');
  });
});

describe('renderTopSupportRankStripInto — 影響力の人数', () => {
  it('人数が分かる人の顔にだけ札を付け、全員の行を onModels に渡す', () => {
    const el = document.createElement('div');
    /** @type {string[]} */
    let seen = [];
    renderTopSupportRankStripInto(el, ROOMS, {
      noteText: 'テスト注記',
      unitSuffix: '件',
      ariaLabel: '順位',
      defaultThumbSrc: 'yukkuri.png',
      anonymousFallbackThumbSrc: 'blank.png',
      influenceOf: (key) => (key === '12345' ? { label: '1.2万', gold: true } : null),
      onModels: (models) => { seen = models.map((m) => m.userKey); }
    });
    const tags = el.querySelectorAll('.nl-influence-tag');
    expect(tags.length).toBe(1);
    expect(tags[0].textContent).toBe('1.2万');
    expect(tags[0].classList.contains('is-quiet')).toBe(false);
    expect(seen).toEqual(['a:AAA', '12345']);
  });
});

describe('イベントランキングの配信者の顔の印', () => {
  it('配信者の行の顔の箱には、札を付けない印を付ける', () => {
    resetBroadcasterAvatarMemoryForTests();
    const el = document.createElement('div');
    renderTopSupportRankStripInto(el, [{ userKey: '12345678', nickname: 'x', count: 100, avatarUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/123/12345678.jpg', rankHint: 1, isBroadcaster: true }], { noteText: 'n', unitSuffix: '💎', ariaLabel: 'イベントランキング', defaultThumbSrc: 'yukkuri.png', anonymousFallbackThumbSrc: 'blank.png' });
    const wrap = el.querySelector('.nl-top-support-rank__thumb-wrap');
    expect(wrap?.getAttribute('data-nl-influence-skip')).toBe('broadcaster');
  });
  it('配信者ではない行には、その印を付けず札の部品を通す', () => {
    const el = document.createElement('div');
    renderTopSupportRankStripInto(el, [{ userKey: '12345678', nickname: 'x', count: 3, avatarUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/123/12345678.jpg' }], { noteText: 'n', unitSuffix: '件', ariaLabel: '応援', defaultThumbSrc: 'yukkuri.png', anonymousFallbackThumbSrc: 'blank.png' });
    const wrap = el.querySelector('.nl-top-support-rank__thumb-wrap');
    expect(wrap?.hasAttribute('data-nl-influence-skip')).toBe(false);
    expect(wrap?.hasAttribute('data-nl-face')).toBe(true);
  });
});
