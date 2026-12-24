import { describe, expect, it } from 'vitest';
import { venueEmptyText } from './venueEmptyMessage.js';

describe('venueEmptyText', () => {
  it('同意の前は文を出さず、記録の説明に任せる', () => {
    expect(venueEmptyText('pending', false)).toBe('');
  });
  it('記録を止めているときは、再開のしかたを書く', () => {
    expect(venueEmptyText('agreed', false)).toContain('再開できます');
  });
  it('記録しているときは、ここに人が並ぶことを書く', () => {
    expect(venueEmptyText('agreed', true)).toBe('コメントした人が、ここに並びます');
    expect(venueEmptyText(undefined, undefined)).toBe('コメントした人が、ここに並びます');
  });
});
