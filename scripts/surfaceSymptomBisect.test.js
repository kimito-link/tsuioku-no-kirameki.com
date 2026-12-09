/** @vitest-environment happy-dom */
// bisect 用。今の版の試験を古いコミットに載せて走らせる(scripts/bisect-judge.mjs --test)。
// 顔のリンクは view-model の外、本文は view-model の shadow。顔が出て本文が落ちると記録と会場が 0 になる。
import { it, expect } from 'vitest';

it('動画で顔があるのに記録と会場が 0 にならない', async () => {
  let meta;
  let cards;
  try {
    meta = await import('../src/lib/youtube/ytVideoWatchMeta.js');
    cards = await import('../src/lib/youtube/ytVideoWatchCard.js');
  } catch {
    return;
  }
  if (typeof meta.ytVideoCommentsFromDom !== 'function' || typeof cards.buildYtVideoWatchCardModel !== 'function') return;
  const yc = document.createElement('ytd-comments');
  const host = yc.attachShadow({ mode: 'open' });
  const thread = document.createElement('ytd-comment-thread-renderer');
  const threadShadow = thread.attachShadow({ mode: 'open' });
  const vm = document.createElement('ytd-comment-view-model');
  const vmShadow = vm.attachShadow({ mode: 'open' });
  const author = document.createElement('a');
  author.id = 'author-text';
  author.href = `/channel/UC${'a'.repeat(22)}`;
  author.textContent = '花';
  vm.append(author);
  const body = document.createElement('yt-formatted-string');
  body.id = 'content-text';
  body.textContent = 'いち';
  vmShadow.append(body);
  threadShadow.append(vm);
  host.append(thread);
  document.body.append(yc);
  const comments = meta.ytVideoCommentsFromDom(document);
  const authors = meta.ytVideoCommentAuthorsFromDom(document);
  const card = cards.buildYtVideoWatchCardModel({ videoId: 'BBBBBBBBBBB', videoAuthors: authors, videoComments: comments });
  const faces = (card?.behavior?.rows || []).filter((r) => r && !r.isAnonymous).length;
  if (faces === 0) return;
  expect(Number(card.readComments) || 0).toBeGreaterThan(0);
  expect(Number(card.venue?.seatCount) || 0).toBeGreaterThan(0);
});
