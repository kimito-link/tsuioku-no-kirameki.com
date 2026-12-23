import { expect, it, vi } from 'vitest';
import { carryVenueWindow } from './venueMoveDrag.js';

const settle = () => new Promise((r) => setTimeout(r, 0));

it('窓が開くまでに動いた分は最後の位置だけ送り、離したら前に出して終わる', async () => {
  /** @type {(v: object) => void} */
  let opened = () => {};
  const request = vi.fn((/** @type {any} */ m) => (m.carrying ? new Promise((r) => { opened = r; }) : Promise.resolve({ ok: true })));
  const onDone = vi.fn();
  const onFail = vi.fn();
  const carry = carryVenueWindow(request, { x: 2000, y: 100 }, { onDone, onFail });
  carry.move({ x: 2100, y: 110 });
  carry.move({ x: 2300, y: 130 });
  carry.drop();
  expect(onDone).not.toHaveBeenCalled();
  opened({ ok: true, windowId: 7 });
  await settle();
  expect(request.mock.calls.map(([m]) => m)).toEqual([
    { at: { x: 2000, y: 100 }, carrying: true },
    { windowId: 7, at: { x: 2300, y: 130 } },
    { windowId: 7, drop: true }
  ]);
  expect(onDone).toHaveBeenCalledOnce();
  expect(onFail).not.toHaveBeenCalled();
});

it('途中の位置を断られても最後の位置まで運ぶ', async () => {
  const seen = [];
  const request = async (/** @type {any} */ m) => {
    if (m.carrying) return { ok: true, windowId: 7 };
    if (m.at?.x === 1) throw new Error('out of screen');
    seen.push(m);
    return { ok: true };
  };
  const onDone = vi.fn();
  const carry = carryVenueWindow(request, { x: 0, y: 0 }, { onDone, onFail: () => {} });
  await settle();
  carry.move({ x: 1, y: 1 });
  await settle();
  carry.move({ x: 2, y: 2 });
  carry.drop();
  await settle();
  expect(seen).toEqual([{ windowId: 7, at: { x: 2, y: 2 } }, { windowId: 7, drop: true }]);
  expect(onDone).toHaveBeenCalledOnce();
});

it('窓を開けなければページの会場に戻す', async () => {
  for (const request of [async () => ({ ok: false }), async () => { throw new Error('gone'); }]) {
    const onDone = vi.fn();
    const onFail = vi.fn();
    carryVenueWindow(request, { x: 0, y: 0 }, { onDone, onFail }).drop();
    await settle();
    expect(onFail).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
  }
});
