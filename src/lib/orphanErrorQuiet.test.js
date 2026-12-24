import { describe, it, expect, vi } from 'vitest';
import { installOrphanErrorQuiet } from './orphanErrorQuiet.js';

function fire(target, type, props) {
  const e = Object.assign(new Event(type, { cancelable: true }), props);
  target.dispatchEvent(e);
  return e.defaultPrevented;
}

describe('installOrphanErrorQuiet', () => {
  const dead = new Error('Extension context invalidated.');

  it('版が替わったあとのエラーだけを黙らせる', () => {
    const t = new EventTarget();
    expect(installOrphanErrorQuiet(t)).toBe(true);
    expect(fire(t, 'error', { error: dead })).toBe(true);
    expect(fire(t, 'error', { message: 'Uncaught Error: Extension context invalidated.' })).toBe(true);
    expect(fire(t, 'unhandledrejection', { reason: dead })).toBe(true);
  });

  it('ほかのエラーはそのまま出す', () => {
    const t = new EventTarget();
    installOrphanErrorQuiet(t);
    expect(fire(t, 'error', { error: new TypeError('x is not a function') })).toBe(false);
    expect(fire(t, 'unhandledrejection', { reason: new Error('quota') })).toBe(false);
    expect(fire(t, 'unhandledrejection', { reason: undefined })).toBe(false);
  });

  it('同じページで2回呼んでも1回だけ付ける', () => {
    const t = new EventTarget();
    const add = vi.spyOn(t, 'addEventListener');
    installOrphanErrorQuiet(t);
    expect(installOrphanErrorQuiet(t)).toBe(false);
    expect(add).toHaveBeenCalledTimes(2);
  });
});
