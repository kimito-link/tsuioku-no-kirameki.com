import { describe, it, expect } from 'vitest';
import { createWaitingBatches } from './waitingBatches.js';

const never = () => new Promise(() => {});

describe('createWaitingBatches', () => {
  it('待ちが終わったら1回だけ送る', async () => {
    const sent = [];
    const w = createWaitingBatches((b) => sent.push(b));
    await w.sendAfter('a', Promise.resolve());
    w.sendAllNow();
    expect(sent).toEqual(['a']);
  });

  it('顔の問い合わせが失敗してもコメントは送る', async () => {
    const sent = [];
    const w = createWaitingBatches((b) => sent.push(b));
    await w.sendAfter('a', Promise.reject(new Error('429')));
    expect(sent).toEqual(['a']);
  });

  it('離れるときは待っている束を書かれた順にその場で送り、あとで二重に送らない', async () => {
    const sent = [];
    const w = createWaitingBatches((b) => sent.push(b));
    void w.sendAfter('a', never());
    let release = () => {};
    const later = w.sendAfter('b', new Promise((r) => { release = () => r(undefined); }));
    w.sendAllNow();
    expect(sent).toEqual(['a', 'b']);
    release();
    await later;
    expect(sent).toEqual(['a', 'b']);
  });
});
