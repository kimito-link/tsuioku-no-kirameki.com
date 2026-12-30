import { describe, expect, it } from 'vitest';
import { createResponseOrder } from './responseOrder.js';

describe('createResponseOrder', () => {
  it('始めた順に届けば全部使う。後のものを使ったあとに届いた前のものは使わない', () => {
    const order = createResponseOrder();
    const [a, b, c, d] = [order.begin(), order.begin(), order.begin(), order.begin()];
    expect(order.accept(a)).toBe(true);
    expect(order.accept(c)).toBe(true);
    expect(order.accept(b)).toBe(false);
    expect(order.accept(d)).toBe(true);
  });
});
