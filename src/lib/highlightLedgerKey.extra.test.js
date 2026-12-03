import { describe, it, expect } from 'vitest';
import { KEY_HIGHLIGHT_LEDGER, highlightLedgerKeyFor } from './highlightLedgerKey.js';

describe('KEY_HIGHLIGHT_LEDGER', () => {
  it('is the exact single ledger key constant', () => {
    expect(KEY_HIGHLIGHT_LEDGER).toBe('nls_highlight_ledger_v1');
  });

  it('is a non-empty string', () => {
    expect(typeof KEY_HIGHLIGHT_LEDGER).toBe('string');
    expect(KEY_HIGHLIGHT_LEDGER.length).toBeGreaterThan(0);
  });
});

describe('highlightLedgerKeyFor', () => {
  it('returns the prefixed key for a typical liveId', () => {
    expect(highlightLedgerKeyFor('lv000000001')).toBe('nls_highlight_ledger_v1_lv000000001');
    expect(highlightLedgerKeyFor('lv123')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('lv351133862')).toBe('nls_highlight_ledger_v1_lv351133862');
  });

  it('builds the key from KEY_HIGHLIGHT_LEDGER plus underscore plus normalized id', () => {
    expect(highlightLedgerKeyFor('lv000000001')).toBe(`${KEY_HIGHLIGHT_LEDGER}_lv000000001`);
  });

  it('lowercases ASCII letters', () => {
    expect(highlightLedgerKeyFor('LV123')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('Lv123')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('lV123')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('LV000000001')).toBe('nls_highlight_ledger_v1_lv000000001');
    expect(highlightLedgerKeyFor('AbC')).toBe('nls_highlight_ledger_v1_abc');
  });

  it('treats differently-cased forms of the same id as the same key', () => {
    expect(highlightLedgerKeyFor('LV123')).toBe(highlightLedgerKeyFor('lv123'));
    expect(highlightLedgerKeyFor('Lv000000001')).toBe(highlightLedgerKeyFor('lV000000001'));
  });

  it('trims leading and trailing ASCII whitespace', () => {
    expect(highlightLedgerKeyFor(' lv000000001 ')).toBe('nls_highlight_ledger_v1_lv000000001');
    expect(highlightLedgerKeyFor('  LV123  ')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('\tLV123\t')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('\nLV123\n')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('\r\n LV123 \r\n')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('LV123\n')).toBe('nls_highlight_ledger_v1_lv123');
  });

  it('trims unicode whitespace at the edges', () => {
    expect(highlightLedgerKeyFor('　LV123　')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor(' LV123 ')).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor('﻿LV123')).toBe('nls_highlight_ledger_v1_lv123');
  });

  it('does not trim or collapse whitespace inside the id', () => {
    expect(highlightLedgerKeyFor('LV 123')).toBe('nls_highlight_ledger_v1_lv 123');
    expect(highlightLedgerKeyFor('lv  123')).toBe('nls_highlight_ledger_v1_lv  123');
    expect(highlightLedgerKeyFor('lv\t123')).toBe('nls_highlight_ledger_v1_lv\t123');
  });

  it('returns empty string for null / undefined / empty string', () => {
    expect(highlightLedgerKeyFor(null)).toBe('');
    expect(highlightLedgerKeyFor(undefined)).toBe('');
    expect(highlightLedgerKeyFor()).toBe('');
    expect(highlightLedgerKeyFor('')).toBe('');
  });

  it('returns empty string for whitespace-only strings', () => {
    expect(highlightLedgerKeyFor(' ')).toBe('');
    expect(highlightLedgerKeyFor('   ')).toBe('');
    expect(highlightLedgerKeyFor('\t')).toBe('');
    expect(highlightLedgerKeyFor('\n\r\t ')).toBe('');
    expect(highlightLedgerKeyFor('　')).toBe('');
    expect(highlightLedgerKeyFor(' 　 ')).toBe('');
  });

  it('returns empty string for other falsy inputs', () => {
    expect(highlightLedgerKeyFor(0)).toBe('');
    expect(highlightLedgerKeyFor(-0)).toBe('');
    expect(highlightLedgerKeyFor(false)).toBe('');
    expect(highlightLedgerKeyFor(NaN)).toBe('');
  });

  it('distinguishes the number 0 from the string "0"', () => {
    expect(highlightLedgerKeyFor(0)).toBe('');
    expect(highlightLedgerKeyFor('0')).toBe('nls_highlight_ledger_v1_0');
    expect(highlightLedgerKeyFor(' 0 ')).toBe('nls_highlight_ledger_v1_0');
    expect(highlightLedgerKeyFor('000')).toBe('nls_highlight_ledger_v1_000');
  });

  it('stringifies numeric inputs', () => {
    expect(highlightLedgerKeyFor(123)).toBe('nls_highlight_ledger_v1_123');
    expect(highlightLedgerKeyFor(-1)).toBe('nls_highlight_ledger_v1_-1');
    expect(highlightLedgerKeyFor(1.5)).toBe('nls_highlight_ledger_v1_1.5');
    expect(highlightLedgerKeyFor(true)).toBe('nls_highlight_ledger_v1_true');
    expect(highlightLedgerKeyFor(1e21)).toBe('nls_highlight_ledger_v1_1e+21');
  });

  it('preserves leading zeros and does not parse the id as a number', () => {
    expect(highlightLedgerKeyFor('lv000000001')).toBe('nls_highlight_ledger_v1_lv000000001');
    expect(highlightLedgerKeyFor('000123')).toBe('nls_highlight_ledger_v1_000123');
    expect(highlightLedgerKeyFor('lv00123')).not.toBe(highlightLedgerKeyFor('lv123'));
  });

  it('keeps hyphens, underscores and other punctuation as-is', () => {
    expect(highlightLedgerKeyFor('lv_123-abc')).toBe('nls_highlight_ledger_v1_lv_123-abc');
    expect(highlightLedgerKeyFor('LV.123')).toBe('nls_highlight_ledger_v1_lv.123');
    expect(highlightLedgerKeyFor('lv:123')).toBe('nls_highlight_ledger_v1_lv:123');
    expect(highlightLedgerKeyFor('lv/123')).toBe('nls_highlight_ledger_v1_lv/123');
  });

  it('handles very long ids without truncation', () => {
    const longId = 'a'.repeat(1000);
    expect(highlightLedgerKeyFor(longId)).toBe(`nls_highlight_ledger_v1_${longId}`);
    expect(highlightLedgerKeyFor(longId).length).toBe('nls_highlight_ledger_v1_'.length + 1000);
    expect(highlightLedgerKeyFor('LV' + '9'.repeat(100))).toBe(
      `nls_highlight_ledger_v1_lv${'9'.repeat(100)}`,
    );
    expect(highlightLedgerKeyFor('9'.repeat(100))).toBe(`nls_highlight_ledger_v1_${'9'.repeat(100)}`);
  });

  it('handles a huge numeric string', () => {
    expect(highlightLedgerKeyFor('12345678901234567890')).toBe(
      'nls_highlight_ledger_v1_12345678901234567890',
    );
  });

  it('lowercases full-width Latin letters to full-width lowercase', () => {
    expect(highlightLedgerKeyFor('ＬＶ１２３')).toBe('nls_highlight_ledger_v1_ｌｖ１２３');
    expect(highlightLedgerKeyFor('ｌｖ１２３')).toBe('nls_highlight_ledger_v1_ｌｖ１２３');
    expect(highlightLedgerKeyFor('ＡＢＣ')).toBe('nls_highlight_ledger_v1_ａｂｃ');
    expect(highlightLedgerKeyFor('AbCＤｅＦ')).toBe('nls_highlight_ledger_v1_abcｄｅｆ');
  });

  it('does not convert full-width digits to half-width digits', () => {
    expect(highlightLedgerKeyFor('  LV１２３  ')).toBe('nls_highlight_ledger_v1_lv１２３');
    expect(highlightLedgerKeyFor('ＬＶ１２３')).not.toBe(highlightLedgerKeyFor('LV123'));
  });

  it('keeps other full-width / Japanese characters unchanged', () => {
    expect(highlightLedgerKeyFor('全角テスト')).toBe('nls_highlight_ledger_v1_全角テスト');
    expect(highlightLedgerKeyFor('ライブ１２３')).toBe('nls_highlight_ledger_v1_ライブ１２３');
  });

  it('keeps emoji unchanged while lowercasing surrounding letters', () => {
    expect(highlightLedgerKeyFor('🎉LV123🎉')).toBe('nls_highlight_ledger_v1_🎉lv123🎉');
    expect(highlightLedgerKeyFor('LV🎉123')).toBe('nls_highlight_ledger_v1_lv🎉123');
    expect(highlightLedgerKeyFor('🎉')).toBe('nls_highlight_ledger_v1_🎉');
    expect(highlightLedgerKeyFor(' 😀LV1 ')).toBe('nls_highlight_ledger_v1_😀lv1');
  });

  it('stringifies non-string inputs via String()', () => {
    expect(highlightLedgerKeyFor(['LV123'])).toBe('nls_highlight_ledger_v1_lv123');
    expect(highlightLedgerKeyFor(['a', 'b'])).toBe('nls_highlight_ledger_v1_a,b');
    expect(highlightLedgerKeyFor([])).toBe('');
    expect(highlightLedgerKeyFor({})).toBe('nls_highlight_ledger_v1_[object object]');
  });

  it('always returns a string', () => {
    for (const input of [null, undefined, '', '   ', 0, 123, false, 'LV123', '🎉', 'ＬＶ１２３']) {
      expect(typeof highlightLedgerKeyFor(input)).toBe('string');
    }
  });

  it('is deterministic for the same input', () => {
    expect(highlightLedgerKeyFor(' LV123 ')).toBe(highlightLedgerKeyFor(' LV123 '));
    expect(highlightLedgerKeyFor(null)).toBe(highlightLedgerKeyFor(null));
  });
});
