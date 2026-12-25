/** @vitest-environment happy-dom */
// 同じタブのまま(ページを読み直さずに)ニコ生の別の番組へ移ったとき(ページの中のリンク・「次の放送」・戻る/進む)、
//   前の番組で観測した NDGR view の入口を、移った先の番組の過去ログ取り込みに使わない。
//   view の URL(https://mpn.live.nicovideo.jp/api/view/v4/<token>)には番組 ID が入っていないので、
//   取り込み(content-entry.js の runNdgrBackfillOnce・背面のハートビート・前方向の取得)は
//   page-intercept が <html> に出した入口を今の番組のものとして掘り、前の番組のコメントを今の番組の記録に書いていた。
//   本物の page-intercept-entry.js を読み込み、ページが自分で叩く view の通信と SPA の移動を再現する。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { parseNdgrViewBaseCandidates, pickNdgrViewBase } from '../lib/ndgrViewBasePick.js';

// 実測の view の形(src/lib/ndgrViewBasePick.test.js の lv342383970 の 2 本と同じ)
const VIEW_A = 'https://mpn.live.nicovideo.jp/api/view/v4/BBwT4YFPs06aJyEDRvdCE676NwU7t1pHnpVXSdf3BGluBR8';
const VIEW_B = 'https://mpn.live.nicovideo.jp/api/view/v4/BBwq81I68bqhMZORatZtYidps85ZuZGqWW5Ac1t-EpFaXSMAudi1Rx4VFPuLNiG7tw';

const flush = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
};

/** content-entry.js の readNdgrViewBaseCandidates と同じ読み方(属性 → 候補)。 */
function candidatesFromPage() {
  const root = document.documentElement;
  return parseNdgrViewBaseCandidates(
    root.getAttribute('data-nls-ndgr-view-uri-recent'),
    root.getAttribute('data-nls-ndgr-view-uri')
  );
}

/** プレイヤーが view を開くときの通信(?at=now)。応答は本文の無い protobuf。 */
async function playerOpensView(base) {
  await window.fetch(`${base}?at=now`);
  await flush();
}

// 読み込んだ page-intercept が張るタイマー・包む口・受け手を、試験ごとに片付ける(tests/helpers/pageInterceptHarness.js)。
const intercept = pageInterceptHarness();

async function loadInterceptAt(pathname) {
  intercept.begin(); // 本物を読み込む前の口を覚え、読み込みが張るタイマーを数える
  window.happyDOM.setURL(`https://live.nicovideo.jp${pathname}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  for (const a of ['data-nls-ndgr-view-uri', 'data-nls-ndgr-view-uri-recent', 'data-nls-ndgr-view-uri-count']) {
    document.documentElement.removeAttribute(a);
  }
  window.fetch = vi.fn(
    async () => new Response(new Uint8Array(0), { status: 200, headers: { 'content-type': 'application/x-protobuf' } })
  );
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
}

afterEach(async () => {
  await intercept.end();
  delete window.__NLS_PAGE_INTERCEPT__;
});

describe('page-intercept: 同じタブで別の番組へ移ったら、前の番組の view の入口を出さない', () => {
  it('lv A → lv B へページ内で移ると、B の view を観測するまで入口は空。B を観測したあとも A は候補に残らない', async () => {
    await loadInterceptAt('/watch/lv345678901');
    await playerOpensView(VIEW_A);
    expect(candidatesFromPage()).toEqual([VIEW_A]); // A を見ている間は A の入口

    history.pushState({}, '', '/watch/lv345678999'); // 「次の放送」・関連番組のリンク
    await flush();
    // B のプレイヤーが view を開く前に過去ログ取り込みが走っても、A の入口を B のものとして掘らない
    expect(candidatesFromPage()).toEqual([]);
    expect(pickNdgrViewBase(candidatesFromPage(), new Set()).base).toBe('');

    await playerOpensView(VIEW_B);
    expect(candidatesFromPage()).toEqual([VIEW_B]);
    // B の view が本文ゼロで死亡判定されても(始まったばかりの番組など)、次の候補として A へ移らない
    expect(pickNdgrViewBase(candidatesFromPage(), new Set([VIEW_B])).base).toBe(VIEW_B);
  });

  it('戻る(popstate)で A へ戻っても、B の入口を A のものとして出さない', async () => {
    await loadInterceptAt('/watch/lv345678901');
    await playerOpensView(VIEW_A);
    history.pushState({}, '', '/watch/lv345678999');
    await flush();
    await playerOpensView(VIEW_B);

    window.happyDOM.setURL('https://live.nicovideo.jp/watch/lv345678901'); // ブラウザの「戻る」: URL が替わって popstate だけが来る
    window.dispatchEvent(new PopStateEvent('popstate'));
    await flush();
    expect(candidatesFromPage()).toEqual([]);
  });

  it('同じ番組の中の URL の書き換え(クエリだけ)では入口を消さない', async () => {
    await loadInterceptAt('/watch/lv345678901');
    await playerOpensView(VIEW_A);
    history.replaceState({}, '', '/watch/lv345678901?ref=top');
    await flush();
    expect(candidatesFromPage()).toEqual([VIEW_A]);
  });

  it('同じ番組の中で view の token が替わる(生放送のローテーション)ときは今までどおり新しい方を先に、古い方も候補に残す', async () => {
    await loadInterceptAt('/watch/lv345678901');
    await playerOpensView(VIEW_A);
    await playerOpensView(VIEW_B);
    expect(candidatesFromPage()).toEqual([VIEW_B, VIEW_A]);
  });
});
