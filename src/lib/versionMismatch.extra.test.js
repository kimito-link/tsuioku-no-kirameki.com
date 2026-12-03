import { describe, it, expect } from 'vitest';
import { detectVersionMismatch } from './versionMismatch.js';

describe('detectVersionMismatch', () => {
  describe('return shape', () => {
    it('returns { mismatch: false, message: "" } when versions match', () => {
      const result = detectVersionMismatch('0.1.1', '0.1.1');
      expect(result).toEqual({ mismatch: false, message: '' });
      expect(Object.keys(result).sort()).toEqual(['message', 'mismatch']);
      expect(typeof result.mismatch).toBe('boolean');
      expect(typeof result.message).toBe('string');
    });

    it('returns { mismatch: true, message: string } when versions differ', () => {
      const result = detectVersionMismatch('0.1.2', '0.1.1');
      expect(result.mismatch).toBe(true);
      expect(typeof result.message).toBe('string');
      expect(result.message.length).toBeGreaterThan(0);
      expect(Object.keys(result).sort()).toEqual(['message', 'mismatch']);
    });
  });

  describe('same version', () => {
    it('treats identical versions as no mismatch', () => {
      expect(detectVersionMismatch('0.1.1', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('1.0.0', '1.0.0')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.0.0', '0.0.0')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('999.999.999', '999.999.999')).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('treats versions differing only in leading/trailing ASCII whitespace as same', () => {
      expect(detectVersionMismatch(' 0.1.1', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1 ', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('  0.1.1  ', ' 0.1.1 ')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('\t0.1.1\n', '\r\n0.1.1\t')).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('treats versions differing only in leading/trailing full-width space as same', () => {
      expect(detectVersionMismatch('　0.1.1　', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
    });
  });

  describe('different versions', () => {
    it('detects a mismatch when versions differ', () => {
      expect(detectVersionMismatch('0.1.2', '0.1.1').mismatch).toBe(true);
      expect(detectVersionMismatch('0.1.1', '0.1.2').mismatch).toBe(true);
      expect(detectVersionMismatch('0.2.0', '0.1.9').mismatch).toBe(true);
      expect(detectVersionMismatch('1.0.0', '0.9.9').mismatch).toBe(true);
    });

    it('does not normalize leading zeros', () => {
      expect(detectVersionMismatch('0.01.1', '0.1.1').mismatch).toBe(true);
      expect(detectVersionMismatch('00.1.1', '0.1.1').mismatch).toBe(true);
    });

    it('is case-sensitive', () => {
      expect(detectVersionMismatch('0.1.1a', '0.1.1A').mismatch).toBe(true);
      expect(detectVersionMismatch('0.1.1-alpha', '0.1.1-ALPHA').mismatch).toBe(
        true,
      );
    });

    it('treats interior whitespace as part of the version', () => {
      expect(detectVersionMismatch('0.1. 1', '0.1.1').mismatch).toBe(true);
      expect(detectVersionMismatch('0. 1.1', '0.1.1').mismatch).toBe(true);
      expect(detectVersionMismatch('0.1.1 0.1.2', '0.1.1').mismatch).toBe(true);
    });

    it('includes manifest version first and bundled version second in the message', () => {
      const result = detectVersionMismatch('9.9.9', '1.1.1');
      expect(result).toEqual({
        mismatch: true,
        message:
          '拡張の読み込みとファイルの版がズレています。chrome://extensions でリロードしてください' +
          '(読み込み中: 1.1.1 / ファイル: 9.9.9)',
      });
      expect(result.message.indexOf('1.1.1')).toBeGreaterThanOrEqual(0);
      expect(result.message.indexOf('9.9.9')).toBeGreaterThan(
        result.message.indexOf('1.1.1'),
      );
    });

    it('uses trimmed values in the message', () => {
      const result = detectVersionMismatch('  0.1.2  ', '\t0.1.1\n');
      expect(result).toEqual({
        mismatch: true,
        message:
          '拡張の読み込みとファイルの版がズレています。chrome://extensions でリロードしてください' +
          '(読み込み中: 0.1.1 / ファイル: 0.1.2)',
      });
    });

    it('keeps the argument order: first is bundled, second is manifest', () => {
      const result = detectVersionMismatch('2.0.0-file', '3.0.0-load');
      expect(result.message).toContain('(読み込み中: 3.0.0-load / ファイル: 2.0.0-file)');
    });
  });

  describe('undeterminable inputs: empty, whitespace-only, null, undefined', () => {
    it('returns no mismatch when either side is an empty string', () => {
      expect(detectVersionMismatch('', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1', '')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('', '')).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('returns no mismatch when either side is whitespace only', () => {
      expect(detectVersionMismatch('   ', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1', '   ')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('\t\n\r ', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('　', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(' ', ' ')).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('returns no mismatch when either side is null or undefined', () => {
      expect(detectVersionMismatch(null, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1', null)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(undefined, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1', undefined)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(null, null)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(undefined, undefined)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(null, undefined)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch()).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
    });
  });

  describe('undeterminable inputs: non-string types', () => {
    it('returns no mismatch for numeric inputs', () => {
      expect(detectVersionMismatch(0.11, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1', 11)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(0, 0)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(123, 456)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(NaN, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(Infinity, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(-Infinity, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('returns no mismatch for boolean inputs', () => {
      expect(detectVersionMismatch(true, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1', false)).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(true, false)).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('returns no mismatch for object and array inputs, even with a matching toString', () => {
      expect(detectVersionMismatch({}, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1', {})).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(['0.1.1'], '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('0.1.1', ['0.1.2'])).toEqual({
        mismatch: false,
        message: '',
      });
      expect(
        detectVersionMismatch({ toString: () => '0.1.1' }, '0.1.2'),
      ).toEqual({ mismatch: false, message: '' });
      expect(detectVersionMismatch([], [])).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('returns no mismatch for other non-string types', () => {
      expect(detectVersionMismatch(11n, '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(Symbol('0.1.1'), '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch(() => '0.1.1', '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
    });
  });

  describe('full-width characters, emoji and other unicode', () => {
    it('does not normalize full-width digits or dots', () => {
      const result = detectVersionMismatch('０．１．１', '0.1.1');
      expect(result.mismatch).toBe(true);
      expect(result.message).toContain('(読み込み中: 0.1.1 / ファイル: ０．１．１)');
    });

    it('treats full-width and half-width versions with the same text as equal only when identical', () => {
      expect(detectVersionMismatch('０．１．１', '０．１．１')).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('detects a mismatch when an emoji is added', () => {
      const result = detectVersionMismatch('0.1.1🔥', '0.1.1');
      expect(result.mismatch).toBe(true);
      expect(result.message).toContain('(読み込み中: 0.1.1 / ファイル: 0.1.1🔥)');
      expect(detectVersionMismatch('0.1.1🔥', '0.1.1🔥')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('✨0.1.1', '0.1.1✨').mismatch).toBe(true);
    });

    it('handles Japanese text as an opaque version string', () => {
      expect(detectVersionMismatch('あいうえお', 'あいうえお')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(detectVersionMismatch('あいうえお', 'かきくけこ').mismatch).toBe(
        true,
      );
    });
  });

  describe('huge values', () => {
    it('treats identical huge versions as no mismatch', () => {
      const huge = `0.1.${'9'.repeat(10000)}`;
      expect(detectVersionMismatch(huge, huge)).toEqual({
        mismatch: false,
        message: '',
      });
    });

    it('detects a mismatch for huge versions differing at the end', () => {
      const bundled = `0.1.${'9'.repeat(10000)}8`;
      const manifest = `0.1.${'9'.repeat(10000)}9`;
      const result = detectVersionMismatch(bundled, manifest);
      expect(result.mismatch).toBe(true);
      expect(result.message).toContain(manifest);
      expect(result.message).toContain(bundled);
      expect(result.message.indexOf(manifest)).toBeLessThan(
        result.message.indexOf(bundled),
      );
    });

    it('detects a mismatch when a huge version differs from a short version', () => {
      const huge = '9'.repeat(100000);
      expect(detectVersionMismatch(huge, '0.1.1').mismatch).toBe(true);
      expect(detectVersionMismatch('0.1.1', huge).mismatch).toBe(true);
    });

    it('treats a huge whitespace-only string as undeterminable', () => {
      expect(detectVersionMismatch(' '.repeat(10000), '0.1.1')).toEqual({
        mismatch: false,
        message: '',
      });
      expect(
        detectVersionMismatch(`  ${'0.1.1'}${' '.repeat(10000)}`, '0.1.1'),
      ).toEqual({ mismatch: false, message: '' });
    });
  });
});