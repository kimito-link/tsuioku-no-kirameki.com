import { describe, it, expect } from 'vitest';
import { readUint32Varint } from './protobufVarint.js';

const u8 = (...bytes) => new Uint8Array(bytes);

describe('readUint32Varint', () => {
  describe('basic 1-byte and multi-byte values', () => {
    it('returns 0 for a single 0x00 byte', () => {
      expect(readUint32Varint(u8(0x00), 0)).toEqual({ value: 0, length: 1 });
    });

    it('returns 1 for a single 0x01 byte', () => {
      expect(readUint32Varint(u8(0x01), 0)).toEqual({ value: 1, length: 1 });
    });

    it('returns 42 for a single 0x2a byte', () => {
      expect(readUint32Varint(u8(0x2a), 0)).toEqual({ value: 42, length: 1 });
    });

    it('returns 127 for 0x7f, the largest 1-byte value', () => {
      expect(readUint32Varint(u8(0x7f), 0)).toEqual({ value: 127, length: 1 });
    });

    it('returns 128 for 0x80 0x01, the smallest 2-byte value', () => {
      expect(readUint32Varint(u8(0x80, 0x01), 0)).toEqual({ value: 128, length: 2 });
    });

    it('returns 300 for 0xac 0x02', () => {
      expect(readUint32Varint(u8(0xac, 0x02), 0)).toEqual({ value: 300, length: 2 });
    });

    it('returns 16383 for 0xff 0x7f', () => {
      expect(readUint32Varint(u8(0xff, 0x7f), 0)).toEqual({ value: 16383, length: 2 });
    });

    it('returns 16384 for 0x80 0x80 0x01', () => {
      expect(readUint32Varint(u8(0x80, 0x80, 0x01), 0)).toEqual({
        value: 16384,
        length: 3,
      });
    });

    it('returns 268435455 (2^28 - 1) for 0xff 0xff 0xff 0x7f', () => {
      expect(readUint32Varint(u8(0xff, 0xff, 0xff, 0x7f), 0)).toEqual({
        value: 268435455,
        length: 4,
      });
    });

    it('returns 268435456 (2^28) for 0x80 0x80 0x80 0x80 0x01', () => {
      expect(readUint32Varint(u8(0x80, 0x80, 0x80, 0x80, 0x01), 0)).toEqual({
        value: 268435456,
        length: 5,
      });
    });

    it('stops at the terminating byte and ignores trailing bytes', () => {
      expect(readUint32Varint(u8(0x7f, 0xff, 0xff), 0)).toEqual({
        value: 127,
        length: 1,
      });
      expect(readUint32Varint(u8(0xac, 0x02, 0x05), 0)).toEqual({
        value: 300,
        length: 2,
      });
    });

    it('accepts a non-canonical encoding of 0 as 0x80 0x00', () => {
      expect(readUint32Varint(u8(0x80, 0x00), 0)).toEqual({ value: 0, length: 2 });
    });
  });

  describe('uint32 upper boundary', () => {
    it('returns 4294967295 (0xffffffff) for 0xff 0xff 0xff 0xff 0x0f', () => {
      expect(readUint32Varint(u8(0xff, 0xff, 0xff, 0xff, 0x0f), 0)).toEqual({
        value: 4294967295,
        length: 5,
      });
    });

    it('returns null for 4294967296 (0xffffffff + 1) encoded as 0x80 0x80 0x80 0x80 0x10', () => {
      expect(readUint32Varint(u8(0x80, 0x80, 0x80, 0x80, 0x10), 0)).toBeNull();
    });

    it('returns null when the 5th byte pushes the value past 0xffffffff', () => {
      expect(readUint32Varint(u8(0xff, 0xff, 0xff, 0xff, 0x1f), 0)).toBeNull();
    });

    it('returns null for a huge 10-byte sequence of 0xff bytes', () => {
      expect(
        readUint32Varint(
          u8(0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01),
          0,
        ),
      ).toBeNull();
    });
  });

  describe('offset handling', () => {
    const bytes = u8(0x01, 0xac, 0x02, 0x2a);

    it('reads from the head when offset is 0', () => {
      expect(readUint32Varint(bytes, 0)).toEqual({ value: 1, length: 1 });
    });

    it('reads from the middle of the array', () => {
      expect(readUint32Varint(bytes, 1)).toEqual({ value: 300, length: 2 });
    });

    it('reads a single byte at the tail of the array', () => {
      expect(readUint32Varint(bytes, 3)).toEqual({ value: 42, length: 1 });
    });

    it('returns null for a negative offset', () => {
      expect(readUint32Varint(bytes, -1)).toBeNull();
      expect(readUint32Varint(bytes, -100)).toBeNull();
    });

    it('returns null when offset equals the array length', () => {
      expect(readUint32Varint(bytes, 4)).toBeNull();
    });

    it('returns null when offset is greater than the array length', () => {
      expect(readUint32Varint(bytes, 5)).toBeNull();
      expect(readUint32Varint(bytes, 1000)).toBeNull();
    });

    it('returns null for an empty array at offset 0', () => {
      expect(readUint32Varint(u8(), 0)).toBeNull();
    });

    it('returns null for an empty array with a negative offset', () => {
      expect(readUint32Varint(u8(), -1)).toBeNull();
    });

    it('returns null for offset Infinity and -Infinity', () => {
      expect(readUint32Varint(bytes, Infinity)).toBeNull();
      expect(readUint32Varint(bytes, -Infinity)).toBeNull();
    });

    it('returns null for offset null, undefined, and NaN', () => {
      expect(readUint32Varint(bytes, null)).toBeNull();
      expect(readUint32Varint(bytes, undefined)).toBeNull();
      expect(readUint32Varint(bytes, NaN)).toBeNull();
    });

    it('returns null for a fractional offset such as 0.5', () => {
      expect(readUint32Varint(bytes, 0.5)).toBeNull();
    });

    it('reads normally for an integral float offset such as 1.0', () => {
      expect(readUint32Varint(bytes, 1.0)).toEqual({ value: 300, length: 2 });
    });

    it('reads from index 0 for a string offset "0"', () => {
      expect(readUint32Varint(u8(0x2a), '0')).toEqual({ value: 42, length: 1 });
    });
  });

  describe('truncated and overlong continuation sequences', () => {
    it('returns null when the continuation bit is set but the array ends', () => {
      expect(readUint32Varint(u8(0x80), 0)).toBeNull();
    });

    it('returns null for 0x80 0x80 with no terminating byte', () => {
      expect(readUint32Varint(u8(0x80, 0x80), 0)).toBeNull();
    });

    it('returns null when a truncated varint starts at the tail', () => {
      expect(readUint32Varint(u8(0x01, 0x80), 1)).toBeNull();
    });

    it('returns null for 10 bytes that all have the continuation bit set', () => {
      expect(
        readUint32Varint(
          u8(0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80),
          0,
        ),
      ).toBeNull();
    });

    it('returns null when the terminator would be the 11th byte', () => {
      expect(
        readUint32Varint(
          u8(0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01),
          0,
        ),
      ).toBeNull();
      expect(
        readUint32Varint(
          u8(0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x00),
          0,
        ),
      ).toBeNull();
    });

    it('accepts a value padded to exactly 10 bytes', () => {
      expect(
        readUint32Varint(
          u8(0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x00),
          0,
        ),
      ).toEqual({ value: 0, length: 10 });
      expect(
        readUint32Varint(
          u8(0x81, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x00),
          0,
        ),
      ).toEqual({ value: 1, length: 10 });
    });

    it('returns null when a 10th byte carries bits beyond uint32 range', () => {
      expect(
        readUint32Varint(
          u8(0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01),
          0,
        ),
      ).toBeNull();
    });
  });

  describe('abnormal bytes argument types', () => {
    it('throws a TypeError when bytes is null', () => {
      expect(() => readUint32Varint(null, 0)).toThrow(TypeError);
    });

    it('throws a TypeError when bytes is undefined', () => {
      expect(() => readUint32Varint(undefined, 0)).toThrow(TypeError);
    });

    it('returns null for an empty string', () => {
      expect(readUint32Varint('', 0)).toBeNull();
    });

    it('returns null when offset is beyond a string length', () => {
      expect(readUint32Varint('a', 5)).toBeNull();
    });

    it('coerces an ASCII letter string element to 0', () => {
      expect(readUint32Varint('abc', 0)).toEqual({ value: 0, length: 1 });
    });

    it('coerces a digit string element to its numeric value', () => {
      expect(readUint32Varint('1', 0)).toEqual({ value: 1, length: 1 });
    });

    it('coerces a full-width character string element to 0', () => {
      expect(readUint32Varint('あいう', 0)).toEqual({ value: 0, length: 1 });
      expect(readUint32Varint('ＡＢＣ', 0)).toEqual({ value: 0, length: 1 });
    });

    it('coerces an emoji string element to 0', () => {
      expect(readUint32Varint('😀', 0)).toEqual({ value: 0, length: 1 });
      expect(readUint32Varint('😀', 1)).toEqual({ value: 0, length: 1 });
    });

    it('returns null at offset 2 of an emoji string, which is its length', () => {
      expect(readUint32Varint('😀', 2)).toBeNull();
    });

    it('also reads from a plain array of numbers', () => {
      expect(readUint32Varint([0xac, 0x02], 0)).toEqual({ value: 300, length: 2 });
    });

    it('reads from a Uint8Array subarray view', () => {
      const view = u8(0x00, 0x00, 0xac, 0x02).subarray(2);
      expect(readUint32Varint(view, 0)).toEqual({ value: 300, length: 2 });
    });
  });
});