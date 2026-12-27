// @vitest-environment happy-dom
import { gzipSync } from 'node:zlib';
import { beforeAll, expect, it, vi } from 'vitest';
import { startYtPageViewerReader } from './ytPageViewerReader.js';
import { YT_NEXT_FIRST } from './fixtures/ytNextComments2026-11-30.js';

const url = 'https://www.youtube.com/youtubei/v1/next';
const current = 'NEXTvideo01';
const body = (id) => JSON.stringify({ continuation: btoa('\x12\x0d\x12\x0b' + id) });
const previous = body('jNQXAC9IVRw');
const post = vi.fn();
const response = Promise.resolve({ ok: true, clone: () => ({ json: async () => YT_NEXT_FIRST }) });
const send = vi.fn(() => response);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeAll(() => {
  history.replaceState(null, '', '/watch?v=' + current);
  vi.stubGlobal('XMLHttpRequest', class extends EventTarget {
    open() {}
    send() {
      this.status = 200;
      this.responseText = JSON.stringify(YT_NEXT_FIRST);
      this.dispatchEvent(new Event('load'));
    }
  });
  window.fetch = send;
  window.postMessage = post;
  startYtPageViewerReader();
});

it.each([
  ['前の動画', previous, 0],
  ['今の動画', body(current), 1],
  ['読めないトークン', '{"continuation":"%%%"}', 1],
])('自動再生で URL が変わった直後の fetch と XHR（%s）', async (_, payload, count) => {
  post.mockClear();
  expect(window.fetch(url, { method: 'POST', body: payload })).toBe(response);
  await flush();
  expect(post).toHaveBeenCalledTimes(count);
  const xhr = new XMLHttpRequest();
  xhr.open('POST', url);
  xhr.send(payload);
  expect(post).toHaveBeenCalledTimes(count * 2);
  if (count) expect(post.mock.calls[0][0].videoId).toBe(current);
});

it.each([
  ['前の動画', previous, 0],
  ['今の動画', body(current), 1],
])('Request の原本は元の fetch がすぐに読める（%s）', async (_, payload, count) => {
  post.mockClear();
  const request = new Request(url, { method: 'POST', body: payload });
  let sent;
  send.mockImplementationOnce((input) => {
    sent = input.text();
    return response;
  });
  expect(window.fetch(request)).toBe(response);
  expect(request.bodyUsed).toBe(true);
  expect(await sent).toBe(payload);
  await flush();
  expect(post).toHaveBeenCalledTimes(count);
});

it.each([
  ['前の動画', previous, 0],
  ['今の動画', body(current), 1],
])('本文が gzip の Request でも動画を読み分ける（%s）', async (_, payload, count) => {
  post.mockClear();
  const zipped = new Blob([gzipSync(payload)]);
  // happy-dom の Request は圧縮した本文の stream を持てないので、使う部分だけ持つ物にする
  const request = new Request(url, { method: 'POST', body: payload });
  request.clone = () => /** @type {any} */ ({ headers: new Headers({ 'content-encoding': 'gzip' }), body: new Response(zipped).body, text: async () => '圧縮されたまま' });
  window.fetch(request);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(post).toHaveBeenCalledTimes(count);
});
