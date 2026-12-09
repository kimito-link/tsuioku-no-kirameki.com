import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createVenueCrowdCanvasHost, VENUE_CROWD_WORKER_ACK_STALE_MS } from './venueCrowdCanvasHost.js';

function fakeCanvas() {
  const c = { width: 1200, height: 350, transferred: false, transferControlToOffscreen: vi.fn(() => { c.transferred = true; return { off: true }; }) };
  return c;
}
function fakeWorker() {
  /** @type {any} */
  const w = { posted: [], onmessage: null, onerror: null, terminate: vi.fn() };
  w.postMessage = (m) => w.posted.push(m);
  w.reply = (data) => w.onmessage({ data });
  return w;
}

describe('venueCrowdCanvasHost', () => {
  it('Worker が無い環境は今のスレッドで描き、寸法も canvas に直接書く(従来どおり)', () => {
    const canvas = fakeCanvas();
    const draw = vi.fn();
    const host = createVenueCrowdCanvasHost({ canvas, width: 1200, height: 350, draw, makeWorker: null });
    host.draw(10, 5, null);
    expect(draw).toHaveBeenCalledWith(canvas, 10, 5, null);
    host.setSize(0, 0);
    expect(canvas.width).toBe(0);
    expect(host.width()).toBe(0);
    expect(host.snapshot().offloaded).toBe(false);
  });

  it('ready までは今のスレッドで描かず(getContext すると渡せなくなる)最新の1枚を取っておき、渡したら Worker に頼む', () => {
    const canvas = fakeCanvas();
    const w = fakeWorker();
    const draw = vi.fn();
    const host = createVenueCrowdCanvasHost({ canvas, width: 1200, height: 350, draw, makeWorker: () => w, setTimer: () => 0 });
    host.draw(1, 2, null);
    host.draw(7, 2, null);
    expect(draw).not.toHaveBeenCalled();
    expect(canvas.transferControlToOffscreen).not.toHaveBeenCalled();
    w.reply({ type: 'ready' });
    expect(canvas.transferred).toBe(true);
    expect(w.posted[0]).toMatchObject({ type: 'init', width: 1200, height: 350 });
    expect(w.posted[1]).toEqual({ type: 'draw', count: 7, seed: 2, anim: null });
    w.reply({ type: 'drawn' });
    host.draw(3, 4, { timeMs: 9, heatLevel: 0.5 });
    expect(draw).not.toHaveBeenCalled();
    expect(w.posted[2]).toEqual({ type: 'draw', count: 3, seed: 4, anim: { timeMs: 9, heatLevel: 0.5 } });
    // 渡した後の寸法は Worker へ(canvas.width は書かない)
    host.setSize(0, 0);
    expect(w.posted[3]).toEqual({ type: 'size', width: 0, height: 0 });
    expect(canvas.width).toBe(1200);
  });

  it('1.5秒 ready が来なければあきらめて、取っておいた1枚を今のスレッドで描く', () => {
    const canvas = fakeCanvas();
    const w = fakeWorker();
    const draw = vi.fn();
    /** @type {any} */
    let fire = null;
    const host = createVenueCrowdCanvasHost({ canvas, width: 1200, height: 350, draw, makeWorker: () => w, setTimer: (fn) => { fire = fn; } });
    host.draw(9, 1, null);
    fire();
    expect(w.terminate).toHaveBeenCalled();
    expect(draw).toHaveBeenCalledWith(canvas, 9, 1, null);
    host.draw(10, 1, null);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('返事待ちの間の頼みは最新の1つだけ残し、drawn で送る', () => {
    const canvas = fakeCanvas();
    const w = fakeWorker();
    let t = 0;
    const host = createVenueCrowdCanvasHost({ canvas, width: 1200, height: 350, draw: vi.fn(), makeWorker: () => w, now: () => t, setTimer: () => 0 });
    w.reply({ type: 'ready' });
    host.draw(1, 1, null);
    host.draw(2, 1, null);
    host.draw(3, 1, null);
    expect(w.posted.filter((m) => m.type === 'draw').map((m) => m.count)).toEqual([1]);
    w.reply({ type: 'drawn' });
    expect(w.posted.filter((m) => m.type === 'draw').map((m) => m.count)).toEqual([1, 3]);
    // 返事が来ないまま古くなったら待たずに送る(固まった Worker で止まりっぱなしにしない)
    t += VENUE_CROWD_WORKER_ACK_STALE_MS + 1;
    host.draw(4, 1, null);
    expect(w.posted.filter((m) => m.type === 'draw').map((m) => m.count)).toEqual([1, 3, 4]);
  });

  it('渡す前に壊れた/unsupported なら Worker を止めて今のスレッドで描き続ける', () => {
    for (const kill of [(w) => w.onerror(new Error('x')), (w) => w.reply({ type: 'unsupported' })]) {
      const canvas = fakeCanvas();
      const w = fakeWorker();
      const draw = vi.fn();
      const host = createVenueCrowdCanvasHost({ canvas, width: 1200, height: 350, draw, makeWorker: () => w, setTimer: () => 0 });
      host.draw(4, 6, null);
      kill(w);
      expect(draw).toHaveBeenCalledWith(canvas, 4, 6, null);
      expect(w.terminate).toHaveBeenCalled();
      w.onmessage?.({ data: { type: 'ready' } });
      expect(canvas.transferControlToOffscreen).not.toHaveBeenCalled();
      host.draw(5, 6, null);
      expect(draw).toHaveBeenCalledWith(canvas, 5, 6, null);
    }
  });

  it('Worker の起動が throw しても会場は止まらない', () => {
    const canvas = fakeCanvas();
    const draw = vi.fn();
    const host = createVenueCrowdCanvasHost({ canvas, width: 1200, height: 350, draw, makeWorker: () => { throw new Error('SecurityError'); } });
    host.draw(1, 1, null);
    expect(draw).toHaveBeenCalled();
  });
});

describe('群衆 Worker の配線', () => {
  const read = (p) => readFileSync(path.join(process.cwd(), p), 'utf8');
  it('会場は crowdHost 経由で描き、canvas.width を直接書くのは作る時だけ', () => {
    const v = read('src/extension/venueBar.js');
    expect(v).toContain("getURL('dist/venue-crowd-worker.js')");
    expect(v).not.toMatch(/drawCrowdOnCanvas\(crowdCanvas/);
    expect((v.match(/crowdCanvas\.width\s*=/g) || []).length).toBe(1);
  });
  it('build と提出の名簿に Worker が載っている', () => {
    expect(read('scripts/build.mjs')).toContain("outfile: 'extension/dist/venue-crowd-worker.js'");
    expect(read('scripts/stage-submission.py')).toContain("'dist/venue-crowd-worker.js'");
    expect(read('src/extension/venue-crowd-worker-entry.js')).toContain("from '../lib/crowdRasterizer.js'");
  });
});
