import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createClientWidthCache } from './venueClientWidthCache.js';

function fakeRO() {
  /** @type {any} */
  const inst = { targets: [], cb: null };
  const Ctor = function (cb) { inst.cb = cb; this.observe = (t) => inst.targets.push(t); };
  return { Ctor, inst, fire: (t) => inst.cb([{ target: t }]) };
}

describe('venueClientWidthCache', () => {
  it('2回目からは clientWidth を読まず控えを返し、大きさが変わった知らせの中で測り直す', () => {
    const ro = fakeRO();
    let reads = 0;
    let w = 900;
    const el = { get clientWidth() { reads += 1; return w; } };
    const c = createClientWidthCache({ ResizeObserverCtor: ro.Ctor });
    expect(c.width(el)).toBe(900);
    expect(c.width(el)).toBe(900);
    expect(reads).toBe(1);
    expect(ro.inst.targets).toEqual([el]);
    w = 700;
    ro.fire(el);
    expect(reads).toBe(2);
    expect(c.width(el)).toBe(700);
    expect(reads).toBe(2); // 測り直しは知らせの中の1回だけ
    expect(ro.inst.targets.length).toBe(1); // 見張りは1回だけ
  });
  it('0 は控えない(まだ並んでいない時は次も測る)・ResizeObserver が無ければ毎回測る', () => {
    let reads = 0;
    const el0 = { get clientWidth() { reads += 1; return 0; } };
    const c = createClientWidthCache({ ResizeObserverCtor: fakeRO().Ctor });
    c.width(el0); c.width(el0);
    expect(reads).toBe(2);
    reads = 0;
    const el = { get clientWidth() { reads += 1; return 500; } };
    const plain = createClientWidthCache({ ResizeObserverCtor: null });
    plain.width(el); plain.width(el);
    expect(reads).toBe(2);
  });
  it('会場の席の作り直しは seatsHost.clientWidth を直接読まない', () => {
    const v = readFileSync(path.join(process.cwd(), 'src/extension/venueBar.js'), 'utf8');
    expect(v).not.toMatch(/=\s*seatsHost\.clientWidth/);
    expect(v).toContain('seatsHostWidth.width(seatsHost)');
  });
});
