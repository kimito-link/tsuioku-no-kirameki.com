// @vitest-environment happy-dom
// 動画を移ったあと、前のチャンネルの登録者数が残らない(登録者数を隠しているチャンネルへ移ると、消さない限り残り続けていた)。
import { beforeEach, expect, it } from 'vitest';
import { followerSampleFromDom } from '../platform/followerCountSample.js';
import { startYtPageViewerReader } from './ytPageViewerReader.js';

const root = document.documentElement;
const page = (/** @type {string} */ videoId, /** @type {string} */ subs) => ({
  currentVideoEndpoint: { watchEndpoint: { videoId } },
  contents: { twoColumnWatchNextResults: { results: { results: { contents: [
    { videoSecondaryInfoRenderer: { owner: { videoOwnerRenderer: subs ? { subscriberCountText: { simpleText: subs } } : {} } } },
  ] } } } },
});
const move = async (/** @type {string} */ id, /** @type {string} */ subs) => {
  history.pushState(null, '', `/watch?v=${id}`);
  window.dispatchEvent(new CustomEvent('yt-navigate-finish', { detail: { response: { response: page(id, subs) } } }));
  await new Promise((resolve) => setTimeout(resolve, 5));
};
const count = () => followerSampleFromDom(document, 'youtube')?.count ?? null;

beforeEach(() => {
  // 本物のページでは、移ったあとも 2〜3 秒は前のチャンネルの人数が画面に残る
  document.body.innerHTML = '<div id="owner"><span id="owner-sub-count">チャンネル登録者数 13.9万人</span></div>';
  startYtPageViewerReader();
});

it('登録者数を隠しているチャンネルの動画へ移ったら、前のチャンネルの数を出さない', async () => {
  await move('AAAAAAAAAAA', 'チャンネル登録者数 13.9万人');
  expect(count()).toBe(139000);
  await move('BBBBBBBBBBB', '');
  expect(root.hasAttribute('data-nl-yt-subscribers')).toBe(false);
  expect(count()).toBeNull();
});

it('次の動画に数があれば、その数になる', async () => {
  await move('CCCCCCCCCCC', 'チャンネル登録者数 13.9万人');
  await move('DDDDDDDDDDD', 'チャンネル登録者数 2.1万人');
  expect(count()).toBe(21000);
  expect(root.getAttribute('data-nl-yt-subscribers-video-id')).toBe('DDDDDDDDDDD');
});

it('URL だけ先に変わり、移り終わりの知らせがまだのときも、前の動画の数を使わない', async () => {
  await move('EEEEEEEEEEE', 'チャンネル登録者数 13.9万人');
  history.pushState(null, '', '/watch?v=FFFFFFFFFFF');
  expect(count()).toBeNull();
});

it('移り終わりの知らせが来て新しい数がまだ届いていない間も、画面に残る前の数を使わない', async () => {
  await move('GGGGGGGGGGG', 'チャンネル登録者数 13.9万人');
  history.pushState(null, '', '/watch?v=HHHHHHHHHHH');
  window.dispatchEvent(new CustomEvent('yt-navigate-finish', { detail: {} }));
  expect(root.hasAttribute('data-nl-yt-subscribers')).toBe(false);
  expect(count()).toBeNull();
});
