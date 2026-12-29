/** @vitest-environment happy-dom */
// 表の「ページのどこで見るか」を、2026-12-29 に本物のページで写した形(数は差し替え)で確かめる
import { afterEach, describe, expect, it } from 'vitest';
import { pageNumberRowsFor, readPageNumbers } from './page-numbers.mjs';

const page = /** @type {any} */ ({ evaluate: async (/** @type {Function} */ fn, /** @type {unknown} */ arg) => fn(arg) });
const read = (/** @type {string} */ id, /** @type {string} */ html) => {
  document.body.innerHTML = html;
  return readPageNumbers(page, pageNumberRowsFor(id));
};
afterEach(() => { document.documentElement.className = ''; });

describe('ページの数を読む', () => {
  it('会場を開いて html に nlsb-venue-open が付いても、ページの数を読む。会場の中の数は読まない', async () => {
    document.documentElement.className = 'nlsb-venue-open';
    expect(await read('showroom-live', '<div class="nlsb-root"><p class="st-viewnum">9</p></div><p class="st-viewnum">142</p>')).toEqual({ viewers: '142' });
  });
  it('ニコ生の広告は、隣の「700ptごとに」とつなげない', async () => {
    const r = await read('niconico-live', '<div class="ga-nicoad-count"><span>28,200</span><a>700ptごとに最大全額還元</a></div>');
    expect(r.ads).toBe('28,200');
  });
  it('Kick の視聴者数は1桁ずつの要素をつなげる', async () => {
    const digit = (/** @type {number} */ n) => `<span class="relative inline-block overflow-x-visible"><span class="text-transparent">${n}</span></span>`;
    expect(await read('kick-live', [1, 7, 6, 4, 3].map(digit).join(''))).toEqual({ viewers: '17643' });
    // 隠れている方は止まったまま(2026-12-29 実測: 2つがつながって 1650616546 になった)。見えている方だけを読む
    const box = (/** @type {string} */ id, /** @type {number[]} */ n) => `<div id="${id}">${n.map(digit).join('')}</div>`;
    document.body.innerHTML = box('hidden', [1, 6, 5, 0, 6]) + box('seen', [1, 6, 5, 4, 6]);
    for (const e of document.querySelectorAll('#seen .text-transparent')) e.getBoundingClientRect = () => /** @type {any} */ ({ width: 8 });
    expect(await readPageNumbers(page, pageNumberRowsFor('kick-live'))).toEqual({ viewers: '16546' });
  });
  it('ツイキャスの「現在/累計」とサポーター', async () => {
    expect(await read('twitcasting-live', '<span class="tw-viewer-indicator__number"><span>581/2414</span></span><span id="comment-count"><a>3246</a></span><a href="/x/backers/">サポーター<span>44.2k</span></a>'))
      .toEqual({ viewers: '581', views: '2414', comments: '3246', followers: '44.2k' });
  });
  it('ふわっちの視聴・コメント・ナイス・フォロワー', async () => {
    expect(await read('whowatch-live', '<div class="count"><span>367</span>人/合計<span>996</span>人</div><div class="stats comment-count"><div class="count">101</div></div><span class="nice-count">1,633</span><div class="follow"><span class="number">3</span></div><div class="follower"><span class="number">71,867</span></div>'))
      .toEqual({ viewers: '367', views: '996', comments: '101', likes: '1,633', followers: '71,867' });
  });
  it('ミクチャの名前の下の3つめがコメント数', async () => {
    expect(await read('mixch-live', '<div><button>369,125</button><span>198,947</span><span>139</span></div><span>ファン<span>28,120人</span></span><span>ガチファン<span>99人</span></span>'))
      .toMatchObject({ comments: '139', followers: '28,120', superfans: '99' });
  });
  it('Twitch の録画は、配信中のチャンネルの視聴者数をフォロワーと読まない', async () => {
    expect(await read('twitch-video', '<main><p>視聴回数7,662回</p><div><div><span>ライブ配信</span>1,000人の視聴者</div>2.3万人のフォロワー</div></main>'))
      .toEqual({ views: '7,662', followers: '2.3万' });
  });
  it('Kick の録画の再生数とフォロワー', async () => {
    expect(await read('kick-video', '<span><span title="0">0</span> 回視聴</span><span><span><span title="2938">2938</span></span> フォロワー</span>')).toEqual({ views: '0', followers: '2938' });
  });
  it('Instagram の投稿の4つの数', async () => {
    const part = (/** @type {string} */ label, /** @type {string} */ n) => `<div><svg aria-label="${label}"><title>${label}</title></svg><span>${n}</span></div>`;
    expect(await read('instagram-video', `<section>${part('いいね！', '2,447')}${part('コメント', '56')}${part('再投稿', '44')}${part('シェアする', '1,877')}</section>`))
      .toEqual({ likes: '2,447', comments: '56', reposts: '44', shares: '1,877' });
  });
  it('ミクチャの動画のいいね', async () => {
    expect(await read('mixch-video', '<button><svg viewBox="0 0 20 20"></svg><div>3</div></button><button><svg viewBox="0 0 32 27"></svg><div>9</div></button><span>ファン<span>2,609人</span></span>')).toEqual({ likes: '9', followers: '2,609' });
  });
});
