import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { placeVenueBubble, placeVenueBubbleBatch, createVenueBubblePlacementQueue } from './venueBubblePlacer.js';

const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
afterEach(() => vi.unstubAllGlobals());

function fixture() {
  const dom = { window: new Window() };
  dom.window.document.body.innerHTML = '<div id="stage"><div id="layer"></div><div id="anchor"></div></div>';
  const { document } = dom.window;
  vi.stubGlobal('getComputedStyle', () => ({ overflowX: 'visible', overflowY: 'visible' }));
  const layer = document.getElementById('layer');
  const anchorEl = document.getElementById('anchor');
  const bubbleEl = document.createElement('div');
  layer.append(bubbleEl);
  layer.getBoundingClientRect = () => rect(0, 0, 800, 600);
  let anchor = rect(300, 300, 44, 44);
  anchorEl.getBoundingClientRect = () => anchor;
  Object.defineProperties(bubbleEl, { offsetWidth: { value: 160 }, offsetHeight: { value: 40, configurable: true } });
  const params = { layer, anchorEl, bubbleEl, obstacleEls: [], otherBubbles: [] };
  return { dom, params, move: (r) => { anchor = r; } };
}

describe('吹き出しの再配置', () => {
  it('全件の寸法を読んでから、元の順で配置と衝突判定をする', () => {
    const one = fixture();
    const two = fixture();
    const order = [];
    for (const [index, item] of [one, two].entries()) {
      Object.defineProperty(item.params.bubbleEl, 'offsetHeight', { get: () => { order.push(`read${index}`); return 40; } });
      vi.spyOn(item.params.bubbleEl.style, 'setProperty').mockImplementation(() => { order.push(`write${index}`); });
    }
    const results = [];
    placeVenueBubbleBatch([one, two].map((item, index) => ({
      params: item.params,
      others: () => {
        expect(results).toHaveLength(index);
        return results.map((r) => r.box);
      },
      done: (result) => results.push(result),
    })));
    expect(order.slice(0, 2)).toEqual(['read0', 'read1']);
    expect(order.slice(2).every((step) => step.startsWith('write'))).toBe(true);
    expect([...new Set(order.slice(2))]).toEqual(['write0', 'write1']);
    expect(results).toHaveLength(2);
    one.dom.window.close(); two.dom.window.close();
  });

  it('同じ配置結果なら属性の変更を通知しない', () => {
    const { dom, params } = fixture();
    const first = placeVenueBubble(params);
    const observer = new dom.window.MutationObserver(() => {});
    observer.observe(params.bubbleEl, { attributes: true });
    expect(placeVenueBubble({ ...params, prefer: first.side })).toEqual(first);
    expect(observer.takeRecords()).toHaveLength(0);
    observer.disconnect();
    dom.window.close();
  });

  it('席が動けば新しい座標に追従し、必要なスタイルを更新する', () => {
    const { dom, params, move } = fixture();
    const first = placeVenueBubble(params);
    move(rect(480, 400, 44, 44));
    const next = placeVenueBubble({ ...params, prefer: first.side });
    expect(next.box.left - first.box.left).toBe(180);
    expect(next.box.top - first.box.top).toBe(100);
    expect(params.bubbleEl.style.left).toBe(`${next.box.left}px`);
    expect(params.bubbleEl.style.top).toBe(`${next.box.bottom}px`);
    dom.window.close();
  });
});

function queuedFixture(hidden = false) {
  const callbacks = [];
  const requestFrame = vi.fn((cb) => { callbacks.push(cb); return callbacks.length; });
  const cancelFrame = vi.fn();
  const microtask = vi.fn((cb) => callbacks.push(cb));
  const queue = createVenueBubblePlacementQueue({ requestFrame, cancelFrame, microtask, isHidden: () => hidden });
  return { queue, callbacks, requestFrame, cancelFrame, microtask };
}
const model = (f) => ({ element: f.params.bubbleEl, removed: false });

it('同じ描画前の束は1回で配置し、先に置いた箱を次の衝突判定に使う', () => {
  const one = fixture(), two = fixture(), control = fixture();
  const first = placeVenueBubble(control.params);
  const second = placeVenueBubble({ ...control.params, otherBubbles: [first.box] });
  const a = model(one), b = model(two);
  a.element.remove(); b.element.remove();
  const { queue, callbacks, requestFrame } = queuedFixture();
  queue.add({ bubble: a, params: one.params, others: [] });
  queue.add({ bubble: b, params: two.params, others: [a] });
  expect(requestFrame).toHaveBeenCalledTimes(1);
  expect(a.element.isConnected).toBe(false);
  expect(b.element.isConnected).toBe(false);
  callbacks[0]();
  expect(a._box).toEqual(first.box);
  expect(b._box).toEqual(second.box);
  one.dom.window.close(); two.dom.window.close(); control.dom.window.close();
});

it('依頼時の既存の箱と席座標を保持し、未配置の箱だけ確定後に読む', () => {
  const f = fixture(), { queue, callbacks } = queuedFixture();
  const a = model(f), old = { _box: { left: 1, top: 2, right: 3, bottom: 4 } };
  const oldBoxes = queue.captureBoxes([old]);
  old._box = { left: 100, top: 200, right: 300, bottom: 400 };
  queue.add({ bubble: a, params: f.params, others: [] });
  const pendingBoxes = queue.captureBoxes([a]);
  f.move(rect(500, 500, 44, 44));
  callbacks[0]();
  expect(oldBoxes()).toEqual([{ left: 1, top: 2, right: 3, bottom: 4 }]);
  expect(pendingBoxes()).toEqual([a._box]);
  expect(a._box.left).toBeLessThan(500);
  f.dom.window.close();
});

it('後で取り消された依頼もその時点の衝突順を保ち、描画前に要素を片付ける', () => {
  const one = fixture(), two = fixture(), { queue, callbacks } = queuedFixture();
  const a = model(one), b = model(two), done = vi.fn();
  queue.add({ bubble: a, params: one.params, others: [], afterPlaced: done });
  queue.add({ bubble: b, params: two.params, others: [a] });
  a.removed = true; a.element.remove();
  callbacks[0]();
  expect(done).toHaveBeenCalledTimes(1);
  expect(a._box).toBeDefined();
  expect(a.element.isConnected).toBe(false);
  expect(b.element.isConnected).toBe(true);
  one.dom.window.close(); two.dom.window.close();
});

it('閉じると予約を取り消し、再配置の前の flush は同じ仕事を2度実行しない', () => {
  const f = fixture(), { queue, callbacks, cancelFrame } = queuedFixture();
  const a = model(f), done = vi.fn();
  queue.add({ bubble: a, params: f.params, others: [], afterPlaced: done });
  queue.flush();
  callbacks[0]();
  expect(done).toHaveBeenCalledTimes(1);
  expect(cancelFrame).toHaveBeenCalledWith(1);
  queue.add({ bubble: a, params: f.params, others: [], afterPlaced: done });
  a.removed = true;
  queue.discard();
  callbacks[1]();
  expect(done).toHaveBeenCalledTimes(1);
  expect(a.element.isConnected).toBe(false);
  f.dom.window.close();
});

it('非表示の間は停止した描画を待たず、microtask で束を空にする', () => {
  const f = fixture(), { queue, callbacks, requestFrame, microtask } = queuedFixture(true);
  const a = model(f);
  queue.add({ bubble: a, params: f.params, others: [] });
  expect(requestFrame).not.toHaveBeenCalled();
  expect(microtask).toHaveBeenCalledTimes(1);
  callbacks[0]();
  expect(a._box).toBeDefined();
  f.dom.window.close();
});

it('描画が止まっていても32件で確定し、仕事を落とさず待ち列をため続けない', () => {
  const f = fixture(), { queue, requestFrame } = queuedFixture();
  const done = vi.fn();
  for (let i = 0; i < 33; i++) {
    const el = f.dom.window.document.createElement('div');
    Object.defineProperties(el, { offsetWidth: { value: 160 }, offsetHeight: { value: 40 } });
    queue.add({ bubble: { element: el, removed: false }, params: { ...f.params, bubbleEl: el }, others: [], afterPlaced: done });
  }
  expect(done).toHaveBeenCalledTimes(32);
  expect(requestFrame).toHaveBeenCalledTimes(2);
  queue.flush();
  expect(done).toHaveBeenCalledTimes(33);
  f.dom.window.close();
});
