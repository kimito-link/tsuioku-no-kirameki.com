// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createYtCommentScanGate, ytCommentScanSignature, ytScanValueMissingCommentText, YT_EMPTY_TEXT_REREAD_GAP_MS } from './ytCommentScanGate.js';

const ROOT = join(__dirname, '../../..');

function thread(id, withSrc = true) {
  return `<ytd-comment-thread-renderer><ytd-comment-view-model><div id="author-thumbnail"><img ${withSrc ? 'src="https://yt3.ggpht.com/a"' : ''}></div><a href="/watch?v=x&lc=${id}">t</a></ytd-comment-view-model></ytd-comment-thread-renderer>`;
}

describe('v0.1.2249 YouTube 動画のコメント読み直しを、変わらないときは省く', () => {
  it('印: スレッド数・コメント数・最後の lc・顔の src 数', () => {
    document.body.innerHTML = thread('A') + thread('B', false);
    expect(ytCommentScanSignature(document)).toBe('2|2|A,B|1|0|2|0');
  });
  it('同じ並びなら2回目以降は読まない・増えたら読む・動画が変われば読む', () => {
    document.body.innerHTML = thread('A');
    const g = createYtCommentScanGate();
    let n = 0;
    const read = () => ({ n: ++n });
    expect(g.read(document, 'v1', read)).toEqual({ n: 1 });
    expect(g.read(document, 'v1', read)).toEqual({ n: 1 });
    expect(g.read(document, 'v1', read)).toEqual({ n: 1 });
    document.body.insertAdjacentHTML('beforeend', thread('B'));
    expect(g.read(document, 'v1', read)).toEqual({ n: 2 });
    expect(g.read(document, 'v2', read)).toEqual({ n: 3 });
    expect(g.stats).toEqual({ reads: 3, skips: 2 });
  });
  it('顔の src が後から入ったら読み直す', () => {
    document.body.innerHTML = thread('A', false);
    const g = createYtCommentScanGate();
    let n = 0;
    g.read(document, 'v1', () => ++n);
    document.querySelector('img').setAttribute('src', 'https://yt3.ggpht.com/z');
    expect(g.read(document, 'v1', () => ++n)).toBe(2);
  });
  it('裏タブ(hidden)の同じ動画は読まない。初回と別の動画は裏でも読む', () => {
    document.body.innerHTML = thread('A');
    const g = createYtCommentScanGate();
    const hiddenDoc = { hidden: true, querySelectorAll: (s) => document.querySelectorAll(s) };
    expect(g.read(hiddenDoc, 'v1', () => 'first')).toBe('first');
    document.body.insertAdjacentHTML('beforeend', thread('B'));
    expect(g.read(hiddenDoc, 'v1', () => 'again')).toBe('first');
    expect(g.read(hiddenDoc, 'v2', () => 'other')).toBe('other');
  });
  it('本文が後から入ったら印が変わり、既存の周期で読み直す', () => {
    document.body.innerHTML = `<ytd-comment-thread-renderer><ytd-comment-view-model><div id="author-thumbnail"><img src="https://yt3.ggpht.com/a"></div><a href="/watch?v=x&lc=A">t</a><yt-attributed-string id="content-text"></yt-attributed-string></ytd-comment-view-model></ytd-comment-thread-renderer>`;
    expect(ytCommentScanSignature(document)).toBe('1|1|A|1|0|1|0');
    const g = createYtCommentScanGate();
    let n = 0;
    g.read(document, 'v1', () => ++n);
    document.querySelector('#content-text').textContent = '最高でした';
    expect(ytCommentScanSignature(document)).toBe('1|1|A|1|1|1|1');
    expect(g.read(document, 'v1', () => ++n)).toBe(2);
  });
  it('投稿者はいるのに本文が無いときは、5秒空けば読み直す。本文が入ったら省く', () => {
    document.body.innerHTML = thread('A');
    let now = 1000;
    const g = createYtCommentScanGate({ now: () => now });
    let n = 0;
    const empty = () => { n += 1; return { videoAuthors: [{ name: 'a' }], videoComments: [{ commentId: 'A' }] }; };
    const filled = () => { n += 1; return { videoAuthors: [{ name: 'a' }], videoComments: [{ commentId: 'A', text: '最高でした' }] }; };
    expect(g.read(document, 'v1', empty)).toEqual({ videoAuthors: [{ name: 'a' }], videoComments: [{ commentId: 'A' }] });
    now += YT_EMPTY_TEXT_REREAD_GAP_MS;
    expect(g.read(document, 'v1', filled).videoComments[0].text).toBe('最高でした');
    const after = n;
    expect(g.read(document, 'v1', filled)).toEqual({ videoAuthors: [{ name: 'a' }], videoComments: [{ commentId: 'A', text: '最高でした' }] });
    expect(n).toBe(after); // 本文があるので省く
    expect(ytScanValueMissingCommentText({ videoAuthors: [{ name: 'a' }], videoComments: [] })).toBe(true);
    expect(ytScanValueMissingCommentText({ videoAuthors: [], videoComments: [] })).toBe(false);
  });

  it('コメント id の並びが A→B→C と B→A→C では印が違う', () => {
    const mk = (ids) => ids.map((id) => thread(id)).join('');
    document.body.innerHTML = mk(['A', 'B', 'C']);
    const abc = ytCommentScanSignature(document);
    document.body.innerHTML = mk(['B', 'A', 'C']);
    const bac = ytCommentScanSignature(document);
    expect(abc).toBe('3|3|A,B,C|3|0|3|0');
    expect(bac).toBe('3|3|B,A,C|3|0|3|0');
    expect(abc).not.toBe(bac);
    const g = createYtCommentScanGate();
    let n = 0;
    document.body.innerHTML = mk(['A', 'B', 'C']);
    expect(g.read(document, 'v1', () => ++n)).toBe(1);
    document.body.innerHTML = mk(['B', 'A', 'C']);
    expect(g.read(document, 'v1', () => ++n)).toBe(2);
  });

  it('評価順→新しい順→評価順のように先頭2件が入れ替わったら、返る投稿者の順も入れ替わる(古い順を返さない)', () => {
    const mk = (ids) => ids.map((id) => thread(id)).join('');
    const authorsFromDom = () => ({
      videoAuthors: [...document.querySelectorAll('a[href*="lc="]')].map((a) => ({
        commentId: String(a.getAttribute('href') || '').match(/[?&]lc=([^&#]+)/)?.[1] || '',
      })),
    });
    const g = createYtCommentScanGate();
    document.body.innerHTML = mk(['A', 'B', 'C']);
    expect(g.read(document, 'v1', authorsFromDom).videoAuthors.map((a) => a.commentId)).toEqual(['A', 'B', 'C']);
    // 同じ3件の先頭2件だけ入れ替え(評価順→新しい順の合成)
    document.body.innerHTML = mk(['B', 'A', 'C']);
    expect(g.read(document, 'v1', authorsFromDom).videoAuthors.map((a) => a.commentId)).toEqual(['B', 'A', 'C']);
    // 評価順に戻す
    document.body.innerHTML = mk(['A', 'B', 'C']);
    expect(g.read(document, 'v1', authorsFromDom).videoAuthors.map((a) => a.commentId)).toEqual(['A', 'B', 'C']);
    expect(g.stats).toEqual({ reads: 3, skips: 0 });
  });

  it('本文が空でも、前回の空読みから5秒未満なら読み直さない', () => {
    document.body.innerHTML = thread('A');
    let now = 0;
    const g = createYtCommentScanGate({ now: () => now });
    let n = 0;
    const empty = () => { n += 1; return { videoAuthors: [{ name: 'a' }], videoComments: [{ commentId: 'A' }] }; };
    expect(g.read(document, 'v1', empty)).toBeTruthy();
    now += 1500;
    expect(g.read(document, 'v1', empty)).toBeTruthy();
    now += 2500;
    expect(g.read(document, 'v1', empty)).toBeTruthy();
    expect(n).toBe(1);
    now += YT_EMPTY_TEXT_REREAD_GAP_MS;
    expect(g.read(document, 'v1', empty)).toBeTruthy();
    expect(n).toBe(2);
  });

  it('配線: 既存の sendMeta の中だけで使う(新しいタイマーなし)', () => {

    const src = readFileSync(join(ROOT, 'extension-youtube/src/content-chat-entry.js'), 'utf8');
    expect(src).toContain('ytCommentScanGate.read(document, videoId');
    expect((src.match(/setInterval\(/g) || []).length).toBe(4);
    const gate = readFileSync(join(ROOT, 'src/lib/youtube/ytCommentScanGate.js'), 'utf8');
    expect(gate).not.toMatch(/setTimeout|setInterval|MutationObserver|fetch\(/);
  });
});
