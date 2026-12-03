import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { knownFlakeRegistry, validateFlakeRegistry, retriesForTest, knownFlakeRetries } from './lib/e2e-flake-policy.mjs';

const entry = { file: 'tests/e2e/example.spec.js', title: '架空のテスト', reason: '架空の競合' };
const registry = () => ({ schemaVersion: 1, maxRetries: 3, tests: [{ ...entry }] });

describe('known-flake registry', () => {
  it('only exact file and title matches receive three retries', () => {
    expect(retriesForTest(registry(), entry.file, entry.title)).toBe(3);
    for (const [file, title] of [[entry.file, '別のテスト'], ['tests/e2e/other.spec.js', entry.title], [entry.file + '.bak', entry.title], [entry.file, entry.title + ' ']]) {
      expect(retriesForTest(registry(), file, title)).toBe(0);
    }
  });
  it.each([null, {}, { ...registry(), maxRetries: 4 }, { ...registry(), maxRetries: -1 }, { ...registry(), tests: null }, { ...registry(), tests: [entry, entry] }, { ...registry(), tests: [{ ...entry, file: '../example.spec.js' }] }, { ...registry(), tests: [{ ...entry, file: 'tests/e2e/*.spec.js' }] }, { ...registry(), tests: [{ ...entry, reason: '' }] }])('rejects invalid or widened policies %#', (value) => {
    expect(() => validateFlakeRegistry(value)).toThrow();
  });
  it('looks up the real spec URL without changing test registration', () => {
    const e = knownFlakeRegistry.tests[0];
    expect(knownFlakeRetries(new URL('../' + e.file, import.meta.url).href, e.title)).toBe(3);
    expect(knownFlakeRetries(new URL('../' + e.file, import.meta.url).href, '名簿外')).toBe(0);
  });
  it('registers five existing cases in exactly three approved specs', () => {
    expect(knownFlakeRegistry.tests).toHaveLength(5);
    expect([...new Set(knownFlakeRegistry.tests.map((e) => e.file))].sort()).toEqual(['tests/e2e/mixch-recording.spec.js', 'tests/e2e/watch-messaging.spec.js', 'tests/e2e/whowatch-recording.spec.js']);
    for (const e of knownFlakeRegistry.tests) {
      const source = readFileSync(new URL('../' + e.file, import.meta.url), 'utf8');
      expect(source).toContain(`const title = '${e.title}';`);
      expect(source).toContain('test.describe.configure({ retries: knownFlakeRetries(import.meta.url, title) });');
    }
    const config = readFileSync(new URL('../playwright.config.js', import.meta.url), 'utf8');
    expect(config).toMatch(/retries: 0,/);
  });
});
