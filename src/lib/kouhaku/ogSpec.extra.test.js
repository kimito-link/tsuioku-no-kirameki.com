import { describe, it, expect } from 'vitest';
import { ogSpecForEntry, ogSpecForBoard } from './ogSpec.js';

const FOOTER = '公式は1日1回更新  ·  tsuioku-no-kirameki.com/live/kouhaku/';
const TITLE = '紅白歌枠合戦2026';

describe('ogSpecForEntry', () => {
  describe('basic / defaults', () => {
    it('returns full spec for a typical aka entry', () => {
      expect(
        ogSpecForEntry(
          {
            team: 'aka',
            teamLabel: '紅組',
            rank: 1,
            displayName: '作り物の名前A',
            scoreLabel: '100pt',
            gapLabel: 'あと10pt',
            deltaLabel: '+5pt',
          },
          '2026-12-01',
        ),
      ).toEqual({
        title: TITLE,
        team: '紅組',
        teamId: 'aka',
        rank: '1位',
        name: '作り物の名前A',
        score: '公式 100pt',
        gap: 'あと10pt',
        delta: '+5pt',
        updated: '最終の公式更新 2026-12-01',
        footer: FOOTER,
      });
    });

    it('returns full spec for a typical shiro entry without teamLabel', () => {
      expect(
        ogSpecForEntry(
          {
            team: 'shiro',
            rank: 2,
            displayName: '作り物の名前B',
            scoreLabel: '90pt',
            gapLabel: 'あと20pt',
            deltaLabel: '+3pt',
          },
          '2026-12-02',
        ),
      ).toEqual({
        title: TITLE,
        team: '白組',
        teamId: 'shiro',
        rank: '2位',
        name: '作り物の名前B',
        score: '公式 90pt',
        gap: 'あと20pt',
        delta: '+3pt',
        updated: '最終の公式更新 2026-12-02',
        footer: FOOTER,
      });
    });

    it('uses aka / 紅組 as default team when team is omitted', () => {
      const result = ogSpecForEntry({ rank: 3, displayName: '作り物の名前C' }, '');
      expect(result.team).toBe('紅組');
      expect(result.teamId).toBe('aka');
    });

    it('always returns the fixed title and footer', () => {
      const result = ogSpecForEntry({}, 'いつか');
      expect(result.title).toBe(TITLE);
      expect(result.footer).toBe(FOOTER);
    });
  });

  describe('null / undefined / empty entry', () => {
    it('handles null entry', () => {
      expect(ogSpecForEntry(null, '')).toEqual({
        title: TITLE,
        team: '紅組',
        teamId: 'aka',
        rank: '—位',
        name: '',
        score: '',
        gap: '',
        delta: '',
        updated: '公式は1日1回更新',
        footer: FOOTER,
      });
    });

    it('handles undefined entry', () => {
      expect(ogSpecForEntry(undefined, undefined)).toEqual({
        title: TITLE,
        team: '紅組',
        teamId: 'aka',
        rank: '—位',
        name: '',
        score: '',
        gap: '',
        delta: '',
        updated: '公式は1日1回更新',
        footer: FOOTER,
      });
    });

    it('handles no arguments', () => {
      const result = ogSpecForEntry();
      expect(result.teamId).toBe('aka');
      expect(result.team).toBe('紅組');
      expect(result.rank).toBe('—位');
      expect(result.name).toBe('');
      expect(result.score).toBe('');
      expect(result.gap).toBe('');
      expect(result.delta).toBe('');
      expect(result.updated).toBe('公式は1日1回更新');
    });

    it('handles empty object entry', () => {
      const result = ogSpecForEntry({}, null);
      expect(result.teamId).toBe('aka');
      expect(result.team).toBe('紅組');
      expect(result.rank).toBe('—位');
      expect(result.name).toBe('');
      expect(result.score).toBe('');
      expect(result.gap).toBe('');
      expect(result.delta).toBe('');
    });

    it('handles falsy non-object entries', () => {
      for (const entry of [false, 0, '', NaN]) {
        const result = ogSpecForEntry(entry, '');
        expect(result.teamId).toBe('aka');
        expect(result.team).toBe('紅組');
        expect(result.rank).toBe('—位');
        expect(result.name).toBe('');
      }
    });

    it('handles truthy non-object entries without team fields', () => {
      for (const entry of ['shiro', 123, true, []]) {
        const result = ogSpecForEntry(entry, '');
        expect(result.teamId).toBe('aka');
        expect(result.team).toBe('紅組');
        expect(result.rank).toBe('—位');
        expect(result.name).toBe('');
        expect(result.score).toBe('');
      }
    });
  });

  describe('team / teamId / teamLabel', () => {
    it('maps exactly "shiro" to shiro / 白組', () => {
      const result = ogSpecForEntry({ team: 'shiro' }, '');
      expect(result.teamId).toBe('shiro');
      expect(result.team).toBe('白組');
    });

    it('maps exactly "aka" to aka / 紅組', () => {
      const result = ogSpecForEntry({ team: 'aka' }, '');
      expect(result.teamId).toBe('aka');
      expect(result.team).toBe('紅組');
    });

    it('maps any other team value to aka', () => {
      for (const team of [
        'SHIRO',
        'Shiro',
        ' shiro',
        'shiro ',
        'ｓｈｉｒｏ',
        '白組',
        'red',
        '',
        null,
        undefined,
        0,
        1,
        true,
        false,
      ]) {
        const result = ogSpecForEntry({ team }, '');
        expect(result.teamId).toBe('aka');
        expect(result.team).toBe('紅組');
      }
    });

    it('prefers teamLabel over the derived label for shiro', () => {
      const result = ogSpecForEntry({ team: 'shiro', teamLabel: '作り物の組名' }, '');
      expect(result.team).toBe('作り物の組名');
      expect(result.teamId).toBe('shiro');
    });

    it('prefers teamLabel over the derived label for aka', () => {
      const result = ogSpecForEntry({ team: 'aka', teamLabel: '別の組名' }, '');
      expect(result.team).toBe('別の組名');
      expect(result.teamId).toBe('aka');
    });

    it('prefers teamLabel even when team is unknown', () => {
      const result = ogSpecForEntry({ team: 'unknown', teamLabel: '優先される組名' }, '');
      expect(result.team).toBe('優先される組名');
      expect(result.teamId).toBe('aka');
    });

    it('falls back when teamLabel is empty string', () => {
      expect(ogSpecForEntry({ team: 'shiro', teamLabel: '' }, '').team).toBe('白組');
      expect(ogSpecForEntry({ team: 'aka', teamLabel: '' }, '').team).toBe('紅組');
    });

    it('falls back when teamLabel is null / undefined / falsy', () => {
      for (const teamLabel of [null, undefined, 0, false, NaN]) {
        expect(ogSpecForEntry({ team: 'shiro', teamLabel }, '').team).toBe('白組');
        expect(ogSpecForEntry({ teamLabel }, '').team).toBe('紅組');
      }
    });

    it('passes through full-width, emoji and long teamLabel as-is', () => {
      expect(ogSpecForEntry({ teamLabel: 'ゼンカクグミ' }, '').team).toBe('ゼンカクグミ');
      expect(ogSpecForEntry({ teamLabel: '🎤✨組' }, '').team).toBe('🎤✨組');
      const long = '組'.repeat(1000);
      expect(ogSpecForEntry({ teamLabel: long }, '').team).toBe(long);
    });

    it('treats a whitespace-only teamLabel as truthy', () => {
      expect(ogSpecForEntry({ team: 'shiro', teamLabel: ' ' }, '').team).toBe(' ');
      expect(ogSpecForEntry({ team: 'shiro', teamLabel: '　' }, '').team).toBe('　');
    });
  });

  describe('rank', () => {
    it('formats positive ranks', () => {
      expect(ogSpecForEntry({ rank: 1 }, '').rank).toBe('1位');
      expect(ogSpecForEntry({ rank: 10 }, '').rank).toBe('10位');
      expect(ogSpecForEntry({ rank: 999 }, '').rank).toBe('999位');
    });

    it('treats 0 as missing', () => {
      expect(ogSpecForEntry({ rank: 0 }, '').rank).toBe('—位');
    });

    it('treats null / undefined / empty / NaN / false as missing', () => {
      for (const rank of [null, undefined, '', NaN, false]) {
        expect(ogSpecForEntry({ rank }, '').rank).toBe('—位');
      }
      expect(ogSpecForEntry({}, '').rank).toBe('—位');
    });

    it('formats negative and fractional ranks as-is', () => {
      expect(ogSpecForEntry({ rank: -1 }, '').rank).toBe('-1位');
      expect(ogSpecForEntry({ rank: -100 }, '').rank).toBe('-100位');
      expect(ogSpecForEntry({ rank: 1.5 }, '').rank).toBe('1.5位');
      expect(ogSpecForEntry({ rank: 0.5 }, '').rank).toBe('0.5位');
    });

    it('formats huge ranks', () => {
      expect(ogSpecForEntry({ rank: 1000000000 }, '').rank).toBe('1000000000位');
      expect(ogSpecForEntry({ rank: Number.MAX_SAFE_INTEGER }, '').rank).toBe(
        '9007199254740991位',
      );
      expect(ogSpecForEntry({ rank: Infinity }, '').rank).toBe('Infinity位');
    });

    it('passes through a truthy string rank', () => {
      expect(ogSpecForEntry({ rank: '3' }, '').rank).toBe('3位');
      expect(ogSpecForEntry({ rank: '—' }, '').rank).toBe('—位');
      expect(ogSpecForEntry({ rank: '１２' }, '').rank).toBe('１２位');
    });
  });

  describe('name / displayName', () => {
    it('passes through displayName as-is', () => {
      expect(ogSpecForEntry({ displayName: '作り物の名前' }, '').name).toBe('作り物の名前');
    });

    it('returns empty string for missing / falsy displayName', () => {
      for (const displayName of ['', null, undefined, 0, false, NaN]) {
        expect(ogSpecForEntry({ displayName }, '').name).toBe('');
      }
      expect(ogSpecForEntry({}, '').name).toBe('');
    });

    it('passes through full-width, emoji, spaces and symbols', () => {
      expect(ogSpecForEntry({ displayName: 'ゼンカク　ナマエ' }, '').name).toBe('ゼンカク　ナマエ');
      expect(ogSpecForEntry({ displayName: '🎤 作り物 🎶' }, '').name).toBe('🎤 作り物 🎶');
      expect(ogSpecForEntry({ displayName: '  前後スペース  ' }, '').name).toBe('  前後スペース  ');
      expect(ogSpecForEntry({ displayName: '<b>&"\'</b>' }, '').name).toBe('<b>&"\'</b>');
      expect(ogSpecForEntry({ displayName: '改行\n含む名前' }, '').name).toBe('改行\n含む名前');
    });

    it('passes through a very long displayName', () => {
      const long = 'あ'.repeat(10000);
      const result = ogSpecForEntry({ displayName: long }, '');
      expect(result.name).toBe(long);
      expect(result.name.length).toBe(10000);
    });
  });

  describe('score / gap / delta', () => {
    it('prefixes scoreLabel with "公式 "', () => {
      expect(ogSpecForEntry({ scoreLabel: '123pt' }, '').score).toBe('公式 123pt');
      expect(ogSpecForEntry({ scoreLabel: '0pt' }, '').score).toBe('公式 0pt');
      expect(ogSpecForEntry({ scoreLabel: '１２３ｐｔ' }, '').score).toBe('公式 １２３ｐｔ');
      expect(ogSpecForEntry({ scoreLabel: '🎶100' }, '').score).toBe('公式 🎶100');
    });

    it('returns empty score for falsy scoreLabel', () => {
      for (const scoreLabel of ['', null, undefined, 0, false, NaN]) {
        expect(ogSpecForEntry({ scoreLabel }, '').score).toBe('');
      }
    });

    it('passes through gapLabel and deltaLabel as-is', () => {
      const result = ogSpecForEntry({ gapLabel: 'あと1pt', deltaLabel: '-2pt' }, '');
      expect(result.gap).toBe('あと1pt');
      expect(result.delta).toBe('-2pt');
    });

    it('returns empty gap / delta for falsy values', () => {
      for (const v of ['', null, undefined, 0, false, NaN]) {
        const result = ogSpecForEntry({ gapLabel: v, deltaLabel: v }, '');
        expect(result.gap).toBe('');
        expect(result.delta).toBe('');
      }
    });

    it('passes through full-width, emoji and long gap / delta', () => {
      const long = 'x'.repeat(5000);
      const result = ogSpecForEntry(
        { gapLabel: 'ギャップ✨', deltaLabel: 'デルタ　全角', scoreLabel: long },
        '',
      );
      expect(result.gap).toBe('ギャップ✨');
      expect(result.delta).toBe('デルタ　全角');
      expect(result.score).toBe(`公式 ${long}`);
    });

    it('treats whitespace-only labels as truthy', () => {
      const result = ogSpecForEntry({ scoreLabel: ' ', gapLabel: ' ', deltaLabel: ' ' }, '');
      expect(result.score).toBe('公式  ');
      expect(result.gap).toBe(' ');
      expect(result.delta).toBe(' ');
    });
  });

  describe('updated / officialUpdateLabel', () => {
    it('prefixes a truthy label', () => {
      expect(ogSpecForEntry({}, '2026-12-31').updated).toBe('最終の公式更新 2026-12-31');
      expect(ogSpecForEntry({}, '１２月３１日').updated).toBe('最終の公式更新 １２月３１日');
      expect(ogSpecForEntry({}, '🎤更新').updated).toBe('最終の公式更新 🎤更新');
    });

    it('uses the fallback for falsy labels', () => {
      for (const label of ['', null, undefined, 0, false, NaN]) {
        expect(ogSpecForEntry({}, label).updated).toBe('公式は1日1回更新');
      }
      expect(ogSpecForEntry({}).updated).toBe('公式は1日1回更新');
    });

    it('treats a whitespace-only label as truthy', () => {
      expect(ogSpecForEntry({}, ' ').updated).toBe('最終の公式更新  ');
      expect(ogSpecForEntry({}, '　').updated).toBe('最終の公式更新 　');
    });

    it('passes through a very long label', () => {
      const long = '更'.repeat(5000);
      expect(ogSpecForEntry({}, long).updated).toBe(`最終の公式更新 ${long}`);
    });
  });

  describe('extra fields and purity', () => {
    it('ignores unknown fields on entry', () => {
      const result = ogSpecForEntry(
        { rank: 5, displayName: '作り物', unknown: '無視される', extra: 123 },
        '',
      );
      expect(Object.keys(result).sort()).toEqual(
        ['delta', 'footer', 'gap', 'name', 'rank', 'score', 'team', 'teamId', 'title', 'updated'].sort(),
      );
      expect(result.rank).toBe('5位');
      expect(result.name).toBe('作り物');
    });

    it('does not mutate the entry', () => {
      const entry = { team: 'shiro', rank: 1, displayName: '作り物' };
      ogSpecForEntry(entry, 'ラベル');
      expect(entry).toEqual({ team: 'shiro', rank: 1, displayName: '作り物' });
    });
  });
});

describe('ogSpecForBoard', () => {
  it('returns the fixed board spec with a label', () => {
    expect(ogSpecForBoard('2026-12-01')).toEqual({
      title: TITLE,
      team: '紅組・白組',
      teamId: 'both',
      rank: 'イベントpt',
      name: '応援ランキング',
      score: '公式の順位',
      gap: '次の順位まで、あと何ptか',
      delta: '前回の公式更新からの伸び',
      updated: '最終の公式更新 2026-12-01',
      footer: FOOTER,
    });
  });

  it('returns the fixed board spec without a label', () => {
    expect(ogSpecForBoard('')).toEqual({
      title: TITLE,
      team: '紅組・白組',
      teamId: 'both',
      rank: 'イベントpt',
      name: '応援ランキング',
      score: '公式の順位',
      gap: '次の順位まで、あと何ptか',
      delta: '前回の公式更新からの伸び',
      updated: '公式は1日1回更新',
      footer: FOOTER,
    });
  });

  it('uses the fallback updated for falsy labels', () => {
    for (const label of ['', null, undefined, 0, false, NaN]) {
      expect(ogSpecForBoard(label).updated).toBe('公式は1日1回更新');
    }
    expect(ogSpecForBoard().updated).toBe('公式は1日1回更新');
  });

  it('prefixes truthy labels, including full-width, emoji and whitespace', () => {
    expect(ogSpecForBoard('１２月').updated).toBe('最終の公式更新 １２月');
    expect(ogSpecForBoard('✨更新✨').updated).toBe('最終の公式更新 ✨更新✨');
    expect(ogSpecForBoard(' ').updated).toBe('最終の公式更新  ');
    const long = '更'.repeat(5000);
    expect(ogSpecForBoard(long).updated).toBe(`最終の公式更新 ${long}`);
  });

  it('ignores extra arguments', () => {
    const result = ogSpecForBoard('ラベル', { team: 'shiro' }, 999);
    expect(result.teamId).toBe('both');
    expect(result.team).toBe('紅組・白組');
    expect(result.updated).toBe('最終の公式更新 ラベル');
  });

  it('returns a new object with the same fixed values on each call', () => {
    const a = ogSpecForBoard('同じ');
    const b = ogSpecForBoard('同じ');
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});
