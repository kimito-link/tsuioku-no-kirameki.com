import { describe, it, expect } from 'vitest';
import {
  MARKETING_EXPORT_STATE_PARAM,
  withMarketingExportState,
  isMarketingExportTabFinished,
} from './marketingExportTabState.js';

describe('MARKETING_EXPORT_STATE_PARAM', () => {
  it('is the string "state"', () => {
    expect(MARKETING_EXPORT_STATE_PARAM).toBe('state');
  });
});

describe('withMarketingExportState', () => {
  it('adds state=done to a URL that already has lv', () => {
    expect(
      withMarketingExportState(
        'https://example.com/marketing-export.html?lv=lid-001',
        'done',
      ),
    ).toBe('https://example.com/marketing-export.html?lv=lid-001&state=done');
  });

  it('adds state=error to a URL with no query string', () => {
    expect(
      withMarketingExportState('https://example.com/marketing-export.html', 'error'),
    ).toBe('https://example.com/marketing-export.html?state=error');
  });

  it('adds state when there is no lv parameter', () => {
    expect(
      withMarketingExportState('https://example.com/marketing-export.html?foo=bar', 'done'),
    ).toBe('https://example.com/marketing-export.html?foo=bar&state=done');
  });

  it('preserves all other query parameters', () => {
    expect(
      withMarketingExportState(
        'https://example.com/marketing-export.html?lv=lid-002&mode=full&flag=1&empty=',
        'done',
      ),
    ).toBe(
      'https://example.com/marketing-export.html?lv=lid-002&mode=full&flag=1&empty=&state=done',
    );
  });

  it('preserves the hash while adding state before it', () => {
    expect(
      withMarketingExportState(
        'https://example.com/marketing-export.html?lv=lid-003#result',
        'done',
      ),
    ).toBe('https://example.com/marketing-export.html?lv=lid-003&state=done#result');
  });

  it('preserves a hash when there is no query string', () => {
    expect(
      withMarketingExportState('https://example.com/marketing-export.html#top', 'error'),
    ).toBe('https://example.com/marketing-export.html?state=error#top');
  });

  it('does not treat a state-like hash as the query state', () => {
    const result = withMarketingExportState(
      'https://example.com/marketing-export.html?lv=lid-006#state=old',
      'done',
    );
    expect(result).toBe(
      'https://example.com/marketing-export.html?lv=lid-006&state=done#state=old',
    );
    expect(new URL(result).searchParams.get('state')).toBe('done');
    expect(new URL(result).hash).toBe('#state=old');
  });

  it('overwrites an existing state value in place', () => {
    expect(
      withMarketingExportState(
        'https://example.com/marketing-export.html?lv=lid-004&state=processing',
        'done',
      ),
    ).toBe('https://example.com/marketing-export.html?lv=lid-004&state=done');
  });

  it('overwrites done with error and error with done', () => {
    expect(
      withMarketingExportState('https://example.com/a.html?state=done', 'error'),
    ).toBe('https://example.com/a.html?state=error');
    expect(
      withMarketingExportState('https://example.com/a.html?state=error', 'done'),
    ).toBe('https://example.com/a.html?state=done');
  });

  it('is idempotent for the same state', () => {
    const once = withMarketingExportState(
      'https://example.com/marketing-export.html?lv=lid-007',
      'done',
    );
    expect(withMarketingExportState(once, 'done')).toBe(once);
  });

  it('collapses duplicated state parameters into a single one', () => {
    expect(
      withMarketingExportState(
        'https://example.com/marketing-export.html?state=processing&lv=lid-005&state=error',
        'done',
      ),
    ).toBe('https://example.com/marketing-export.html?state=done&lv=lid-005');
  });

  it('treats STATE as a different parameter from state', () => {
    expect(
      withMarketingExportState(
        'https://example.com/marketing-export.html?STATE=processing&lv=lid-008',
        'done',
      ),
    ).toBe('https://example.com/marketing-export.html?STATE=processing&lv=lid-008&state=done');
  });

  it('preserves host, port and path', () => {
    expect(
      withMarketingExportState(
        'https://example.com:8443/deep/path/marketing-export.html?lv=lid-009',
        'error',
      ),
    ).toBe(
      'https://example.com:8443/deep/path/marketing-export.html?lv=lid-009&state=error',
    );
  });

  it('stores an empty-string state as an empty value', () => {
    const result = withMarketingExportState(
      'https://example.com/marketing-export.html?lv=lid-010',
      '',
    );
    expect(result).toBe('https://example.com/marketing-export.html?lv=lid-010&state=');
    expect(new URL(result).searchParams.get('state')).toBe('');
  });

  it('stores non-done/error state strings verbatim', () => {
    for (const state of ['processing', 'DONE', 'Done', 'donee', 'err', '0', 'false']) {
      const result = withMarketingExportState(
        'https://example.com/marketing-export.html?lv=lid-011',
        state,
      );
      expect(new URL(result).searchParams.get('state')).toBe(state);
      expect(new URL(result).searchParams.get('lv')).toBe('lid-011');
    }
  });

  it('round-trips a state value containing spaces', () => {
    const result = withMarketingExportState(
      'https://example.com/marketing-export.html?lv=lid-012',
      'done ',
    );
    expect(new URL(result).searchParams.get('state')).toBe('done ');
  });

  it('round-trips full-width and emoji state values', () => {
    for (const state of ['ｄｏｎｅ', '完了🎉', 'エラー⚠', 'ｴﾗｰ']) {
      const result = withMarketingExportState(
        'https://example.com/marketing-export.html?lv=lid-013',
        state,
      );
      expect(new URL(result).searchParams.get('state')).toBe(state);
    }
  });

  it('coerces null and undefined state values to their string forms', () => {
    const base = 'https://example.com/marketing-export.html?lv=lid-014';
    expect(new URL(withMarketingExportState(base, null)).searchParams.get('state')).toBe(
      'null',
    );
    expect(
      new URL(withMarketingExportState(base, undefined)).searchParams.get('state'),
    ).toBe('undefined');
    expect(new URL(withMarketingExportState(base, 0)).searchParams.get('state')).toBe('0');
  });

  it('preserves full-width and emoji query values while adding state', () => {
    const result = withMarketingExportState(
      'https://example.com/marketing-export.html?lv=ｌｉｄ－０１５&note=テスト🎬✨',
      'done',
    );
    const parsed = new URL(result);
    expect(parsed.searchParams.get('lv')).toBe('ｌｉｄ－０１５');
    expect(parsed.searchParams.get('note')).toBe('テスト🎬✨');
    expect(parsed.searchParams.get('state')).toBe('done');
  });

  it('handles a very long query value', () => {
    const huge = 'a'.repeat(10000);
    const result = withMarketingExportState(
      `https://example.com/marketing-export.html?lv=${huge}`,
      'done',
    );
    const parsed = new URL(result);
    expect(parsed.searchParams.get('lv')).toBe(huge);
    expect(parsed.searchParams.get('lv')).toHaveLength(10000);
    expect(parsed.searchParams.get('state')).toBe('done');
  });

  it('handles a very long state value', () => {
    const hugeState = 'x'.repeat(5000);
    const result = withMarketingExportState(
      'https://example.com/marketing-export.html?lv=lid-016',
      hugeState,
    );
    expect(new URL(result).searchParams.get('state')).toBe(hugeState);
    expect(new URL(result).searchParams.get('state')).toHaveLength(5000);
  });

  it('returns an empty string for empty, null and undefined href', () => {
    expect(withMarketingExportState('', 'done')).toBe('');
    expect(withMarketingExportState(null, 'done')).toBe('');
    expect(withMarketingExportState(undefined, 'done')).toBe('');
  });

  it('returns an empty string for falsy non-string href values 0 and false', () => {
    expect(withMarketingExportState(0, 'done')).toBe('');
    expect(withMarketingExportState(false, 'done')).toBe('');
  });

  it('returns the original string unchanged for a broken URL', () => {
    expect(withMarketingExportState('not a url', 'done')).toBe('not a url');
    expect(withMarketingExportState('://example.com/path', 'done')).toBe(
      '://example.com/path',
    );
    expect(withMarketingExportState('https://', 'done')).toBe('https://');
  });

  it('returns the original string unchanged for a relative URL', () => {
    expect(withMarketingExportState('/marketing-export.html?lv=lid-017', 'done')).toBe(
      '/marketing-export.html?lv=lid-017',
    );
    expect(withMarketingExportState('marketing-export.html?lv=lid-017', 'error')).toBe(
      'marketing-export.html?lv=lid-017',
    );
  });

  it('returns query-only and hash-only strings unchanged', () => {
    expect(withMarketingExportState('?lv=lid-018', 'done')).toBe('?lv=lid-018');
    expect(withMarketingExportState('#result', 'done')).toBe('#result');
  });

  it('returns a whitespace-only string unchanged', () => {
    expect(withMarketingExportState('   ', 'done')).toBe('   ');
  });

  it('returns a numeric href as its string form unchanged', () => {
    expect(withMarketingExportState(12345, 'done')).toBe('12345');
  });
});

describe('isMarketingExportTabFinished', () => {
  it('returns true for state=done', () => {
    expect(
      isMarketingExportTabFinished(
        'https://example.com/marketing-export.html?lv=lid-101&state=done',
      ),
    ).toBe(true);
  });

  it('returns true for state=error', () => {
    expect(
      isMarketingExportTabFinished(
        'https://example.com/marketing-export.html?lv=lid-102&state=error',
      ),
    ).toBe(true);
  });

  it('returns true regardless of other parameters, order and hash', () => {
    expect(
      isMarketingExportTabFinished(
        'https://example.com/marketing-export.html?state=done&lv=lid-103&mode=full#result',
      ),
    ).toBe(true);
    expect(
      isMarketingExportTabFinished(
        'https://example.com/marketing-export.html?mode=full&state=error&lv=lid-103',
      ),
    ).toBe(true);
  });

  it('returns true for an uppercase scheme and host', () => {
    expect(
      isMarketingExportTabFinished('HTTPS://EXAMPLE.COM/marketing-export.html?state=done'),
    ).toBe(true);
  });

  it('returns true for a URL with port when state is finished', () => {
    expect(
      isMarketingExportTabFinished(
        'https://example.com:8443/marketing-export.html?lv=lid-104&state=error',
      ),
    ).toBe(true);
  });

  it('returns true for a percent-encoded spelling of done', () => {
    expect(
      isMarketingExportTabFinished('https://example.com/a.html?state=%64one'),
    ).toBe(true);
    expect(
      isMarketingExportTabFinished('https://example.com/a.html?state=%65rror'),
    ).toBe(true);
  });

  it('returns false when there is no state parameter', () => {
    expect(
      isMarketingExportTabFinished('https://example.com/marketing-export.html?lv=lid-105'),
    ).toBe(false);
    expect(isMarketingExportTabFinished('https://example.com/marketing-export.html')).toBe(
      false,
    );
  });

  it('returns false for other state values', () => {
    for (const state of [
      'processing',
      'pending',
      'running',
      'DONE',
      'Done',
      'ERROR',
      'Error',
      'donee',
      'done1',
      'err',
      'errorr',
      '0',
      '1',
      'true',
      'false',
      'null',
      'undefined',
      'done,error',
    ]) {
      expect(
        isMarketingExportTabFinished(
          `https://example.com/marketing-export.html?lv=lid-106&state=${state}`,
        ),
      ).toBe(false);
    }
  });

  it('returns false for an empty state value', () => {
    expect(
      isMarketingExportTabFinished('https://example.com/marketing-export.html?state='),
    ).toBe(false);
    expect(
      isMarketingExportTabFinished('https://example.com/marketing-export.html?state'),
    ).toBe(false);
  });

  it('returns false for state values with surrounding whitespace', () => {
    expect(
      isMarketingExportTabFinished('https://example.com/a.html?state=done%20'),
    ).toBe(false);
    expect(
      isMarketingExportTabFinished('https://example.com/a.html?state=%20done'),
    ).toBe(false);
    expect(isMarketingExportTabFinished('https://example.com/a.html?state=done+')).toBe(
      false,
    );
  });

  it('returns false for full-width and emoji state values', () => {
    for (const state of ['ｄｏｎｅ', 'ｅｒｒｏｒ', '完了', '🎉', 'done🎉', '⚠error']) {
      expect(
        isMarketingExportTabFinished(
          `https://example.com/a.html?state=${encodeURIComponent(state)}`,
        ),
      ).toBe(false);
    }
  });

  it('returns false when state only appears in the hash', () => {
    expect(
      isMarketingExportTabFinished(
        'https://example.com/marketing-export.html?lv=lid-107#state=done',
      ),
    ).toBe(false);
    expect(
      isMarketingExportTabFinished(
        'https://example.com/marketing-export.html?lv=lid-107&state=processing#state=done',
      ),
    ).toBe(false);
  });

  it('returns false when the parameter name only resembles state', () => {
    expect(isMarketingExportTabFinished('https://example.com/a.html?STATE=done')).toBe(
      false,
    );
    expect(isMarketingExportTabFinished('https://example.com/a.html?stateX=done')).toBe(
      false,
    );
    expect(isMarketingExportTabFinished('https://example.com/a.html?xstate=error')).toBe(
      false,
    );
    expect(isMarketingExportTabFinished('https://example.com/a.html?lv=state%3Ddone')).toBe(
      false,
    );
  });

  it('uses the first state parameter when it is duplicated', () => {
    expect(
      isMarketingExportTabFinished('https://example.com/a.html?state=done&state=processing'),
    ).toBe(true);
    expect(
      isMarketingExportTabFinished('https://example.com/a.html?state=processing&state=done'),
    ).toBe(false);
    expect(
      isMarketingExportTabFinished('https://example.com/a.html?state=error&state=done'),
    ).toBe(true);
  });

  it('returns false for a very long non-finished state value', () => {
    const huge = 'a'.repeat(10000);
    expect(isMarketingExportTabFinished(`https://example.com/a.html?state=${huge}`)).toBe(
      false,
    );
    expect(
      isMarketingExportTabFinished(`https://example.com/a.html?state=done${'a'.repeat(1000)}`),
    ).toBe(false);
  });

  it('returns true when a finished state follows a very long other parameter', () => {
    const huge = 'b'.repeat(10000);
    expect(
      isMarketingExportTabFinished(`https://example.com/a.html?lv=${huge}&state=done`),
    ).toBe(true);
  });

  it('returns true for an empty string', () => {
    expect(isMarketingExportTabFinished('')).toBe(true);
  });

  it('returns true for null and undefined', () => {
    expect(isMarketingExportTabFinished(null)).toBe(true);
    expect(isMarketingExportTabFinished(undefined)).toBe(true);
  });

  it('returns true for falsy non-string values 0 and false', () => {
    expect(isMarketingExportTabFinished(0)).toBe(true);
    expect(isMarketingExportTabFinished(false)).toBe(true);
  });

  it('returns true for broken URLs', () => {
    expect(isMarketingExportTabFinished('not a url')).toBe(true);
    expect(isMarketingExportTabFinished('://example.com/path?state=done')).toBe(true);
    expect(isMarketingExportTabFinished('https://')).toBe(true);
    expect(isMarketingExportTabFinished('   ')).toBe(true);
    expect(isMarketingExportTabFinished(12345)).toBe(true);
  });

  it('returns true for relative, query-only and hash-only strings', () => {
    expect(isMarketingExportTabFinished('/marketing-export.html?state=processing')).toBe(
      true,
    );
    expect(isMarketingExportTabFinished('?state=done')).toBe(true);
    expect(isMarketingExportTabFinished('#state=done')).toBe(true);
  });

  it('agrees with withMarketingExportState round-trips', () => {
    const base = 'https://example.com/marketing-export.html?lv=lid-108';
    expect(isMarketingExportTabFinished(withMarketingExportState(base, 'done'))).toBe(true);
    expect(isMarketingExportTabFinished(withMarketingExportState(base, 'error'))).toBe(
      true,
    );
    expect(
      isMarketingExportTabFinished(withMarketingExportState(base, 'processing')),
    ).toBe(false);
    expect(isMarketingExportTabFinished(withMarketingExportState(base, ''))).toBe(false);
  });
});