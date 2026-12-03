import { describe, it, expect } from 'vitest';
import { topSupportRankStripStableKey } from './topSupportRankStripStableKey.js';

describe('topSupportRankStripStableKey', () => {
  describe('基本形', () => {
    it('liveId・件数・1行を改行区切りで連結する', () => {
      expect(
        topSupportRankStripStableKey('syn-live-1', 10, [
          { userKey: 'syn-user-1', count: 3, nickname: 'syn-name-1' },
        ]),
      ).toBe('syn-live-1\n10\nsyn-user-1:3:syn-name-1');
    });

    it('複数行は渡された順序のまま改行で連結する', () => {
      expect(
        topSupportRankStripStableKey('syn-live-1', 20, [
          { userKey: 'syn-user-2', count: 2, nickname: 'syn-name-2' },
          { userKey: 'syn-user-1', count: 5, nickname: 'syn-name-1' },
          { userKey: 'syn-user-3', count: 1, nickname: 'syn-name-3' },
        ]),
      ).toBe(
        'syn-live-1\n20\nsyn-user-2:2:syn-name-2\nsyn-user-1:5:syn-name-1\nsyn-user-3:1:syn-name-3',
      );
    });

    it('重複した行もそのまま残す', () => {
      const row = { userKey: 'syn-user-1', count: 4, nickname: 'syn-name-1' };
      expect(topSupportRankStripStableKey('syn-live-1', 8, [row, row])).toBe(
        'syn-live-1\n8\nsyn-user-1:4:syn-name-1\nsyn-user-1:4:syn-name-1',
      );
    });

    it('同じ入力では同じキーを返し、nicknameだけが変わるとキーも変わる', () => {
      const base = [{ userKey: 'syn-user-1', count: 3, nickname: 'syn-name-1' }];
      const renamed = [{ userKey: 'syn-user-1', count: 3, nickname: 'syn-name-2' }];
      expect(topSupportRankStripStableKey('syn-live-1', 10, base)).toBe(
        topSupportRankStripStableKey('syn-live-1', 10, base),
      );
      expect(topSupportRankStripStableKey('syn-live-1', 10, renamed)).not.toBe(
        topSupportRankStripStableKey('syn-live-1', 10, base),
      );
    });

    it('nicknameが未指定の行は末尾が空になる', () => {
      expect(
        topSupportRankStripStableKey('syn-live-1', 1, [{ userKey: 'syn-user-1', count: 1 }]),
      ).toBe('syn-live-1\n1\nsyn-user-1:1:');
    });
  });

  describe('liveId の正規化', () => {
    it('前後の空白を取り除き小文字化する', () => {
      expect(topSupportRankStripStableKey('  Syn-LIVE-ABC  ', 0, [])).toBe('syn-live-abc\n0\n');
    });

    it('タブや改行も前後から取り除く', () => {
      expect(topSupportRankStripStableKey('\t\n Syn-Live \r\n', 0, [])).toBe('syn-live\n0\n');
    });

    it('内部の空白は残す', () => {
      expect(topSupportRankStripStableKey(' syn live 1 ', 0, [])).toBe('syn live 1\n0\n');
    });

    it('全角英字は全角小文字になる', () => {
      expect(topSupportRankStripStableKey('ＡＢＣ１２３', 3, [])).toBe('ａｂｃ１２３\n3\n');
      expect(topSupportRankStripStableKey('  ＬＩＶＥ  ', 1, [])).toBe('ｌｉｖｅ\n1\n');
    });

    it('null / undefined / 空文字は空文字になる', () => {
      expect(topSupportRankStripStableKey(null, 0, [])).toBe('\n0\n');
      expect(topSupportRankStripStableKey(undefined, 0, [])).toBe('\n0\n');
      expect(topSupportRankStripStableKey('', 0, [])).toBe('\n0\n');
      expect(topSupportRankStripStableKey('   ', 0, [])).toBe('\n0\n');
    });

    it('falsy な数値・真偽値は空文字になる', () => {
      expect(topSupportRankStripStableKey(0, 0, [])).toBe('\n0\n');
      expect(topSupportRankStripStableKey(false, 0, [])).toBe('\n0\n');
      expect(topSupportRankStripStableKey(Number.NaN, 0, [])).toBe('\n0\n');
    });

    it('truthy な数値・真偽値・BigIntは文字列化される', () => {
      expect(topSupportRankStripStableKey(123, 0, [])).toBe('123\n0\n');
      expect(topSupportRankStripStableKey(true, 0, [])).toBe('true\n0\n');
      expect(topSupportRankStripStableKey(10n, 0, [])).toBe('10\n0\n');
    });

    it('配列とオブジェクトは String 化される', () => {
      expect(topSupportRankStripStableKey(['Syn'], 0, [])).toBe('syn\n0\n');
      expect(topSupportRankStripStableKey([], 0, [])).toBe('\n0\n');
      expect(topSupportRankStripStableKey({}, 0, [])).toBe('[object object]\n0\n');
    });

    it('絵文字を含む liveId はそのまま残る', () => {
      expect(topSupportRankStripStableKey(' Syn-😀-Live ', 0, [])).toBe('syn-😀-live\n0\n');
    });

    it('巨大な liveId でも切り捨てない', () => {
      expect(topSupportRankStripStableKey('SYN-' + 'A'.repeat(10000), 1, [])).toBe(
        'syn-' + 'a'.repeat(10000) + '\n1\n',
      );
    });
  });

  describe('entryCount の正規化', () => {
    it('小数は切り捨てる', () => {
      expect(topSupportRankStripStableKey('syn-live', 3.9, [])).toBe('syn-live\n3\n');
      expect(topSupportRankStripStableKey('syn-live', 3.1, [])).toBe('syn-live\n3\n');
      expect(topSupportRankStripStableKey('syn-live', 0.999, [])).toBe('syn-live\n0\n');
    });

    it('負数は 0 に丸める', () => {
      expect(topSupportRankStripStableKey('syn-live', -1, [])).toBe('syn-live\n0\n');
      expect(topSupportRankStripStableKey('syn-live', -0.5, [])).toBe('syn-live\n0\n');
      expect(topSupportRankStripStableKey('syn-live', -100.9, [])).toBe('syn-live\n0\n');
    });

    it('NaN / null / undefined / 空文字 / 非数値文字列は 0 になる', () => {
      expect(topSupportRankStripStableKey('syn-live', Number.NaN, [])).toBe('syn-live\n0\n');
      expect(topSupportRankStripStableKey('syn-live', null, [])).toBe('syn-live\n0\n');
      expect(topSupportRankStripStableKey('syn-live', undefined, [])).toBe('syn-live\n0\n');
      expect(topSupportRankStripStableKey('syn-live', '', [])).toBe('syn-live\n0\n');
      expect(topSupportRankStripStableKey('syn-live', 'abc', [])).toBe('syn-live\n0\n');
    });

    it('文字列数値は数値として扱う', () => {
      expect(topSupportRankStripStableKey('syn-live', '12', [])).toBe('syn-live\n12\n');
      expect(topSupportRankStripStableKey('syn-live', ' 7.9 ', [])).toBe('syn-live\n7\n');
      expect(topSupportRankStripStableKey('syn-live', '-3', [])).toBe('syn-live\n0\n');
      expect(topSupportRankStripStableKey('syn-live', '0x10', [])).toBe('syn-live\n16\n');
    });

    it('真偽値と BigInt は数値として扱う', () => {
      expect(topSupportRankStripStableKey('syn-live', true, [])).toBe('syn-live\n1\n');
      expect(topSupportRankStripStableKey('syn-live', false, [])).toBe('syn-live\n0\n');
      expect(topSupportRankStripStableKey('syn-live', 5n, [])).toBe('syn-live\n5\n');
    });

    it('Infinity は Infinity のまま、-Infinity は 0 になる', () => {
      expect(topSupportRankStripStableKey('syn-live', Infinity, [])).toBe('syn-live\nInfinity\n');
      expect(topSupportRankStripStableKey('syn-live', -Infinity, [])).toBe('syn-live\n0\n');
    });

    it('巨大な値でもそのまま文字列化する', () => {
      expect(topSupportRankStripStableKey('syn-live', Number.MAX_SAFE_INTEGER, [])).toBe(
        'syn-live\n9007199254740991\n',
      );
      expect(topSupportRankStripStableKey('syn-live', 1e21, [])).toBe('syn-live\n1e+21\n');
    });
  });

  describe('stripRooms が配列でない・空のとき', () => {
    it('空配列では末尾改行で終わる', () => {
      expect(topSupportRankStripStableKey('syn-live', 3, [])).toBe('syn-live\n3\n');
    });

    it('null / undefined では空配列として扱う', () => {
      expect(topSupportRankStripStableKey('syn-live', 3, null)).toBe('syn-live\n3\n');
      expect(topSupportRankStripStableKey('syn-live', 3, undefined)).toBe('syn-live\n3\n');
      expect(topSupportRankStripStableKey('syn-live', 3)).toBe('syn-live\n3\n');
    });

    it('文字列・数値・真偽値・オブジェクトは配列として扱わない', () => {
      expect(topSupportRankStripStableKey('syn-live', 3, 'not-an-array')).toBe('syn-live\n3\n');
      expect(topSupportRankStripStableKey('syn-live', 3, 42)).toBe('syn-live\n3\n');
      expect(topSupportRankStripStableKey('syn-live', 3, true)).toBe('syn-live\n3\n');
      expect(
        topSupportRankStripStableKey('syn-live', 3, { userKey: 'syn-user-1', count: 1 }),
      ).toBe('syn-live\n3\n');
      expect(topSupportRankStripStableKey('syn-live', 3, { length: 1 })).toBe('syn-live\n3\n');
    });

    it('すべて未指定では "\\n0\\n" になる', () => {
      expect(topSupportRankStripStableKey()).toBe('\n0\n');
      expect(topSupportRankStripStableKey(null, null, null)).toBe('\n0\n');
      expect(topSupportRankStripStableKey(undefined, undefined, undefined)).toBe('\n0\n');
      expect(topSupportRankStripStableKey('', '', '')).toBe('\n0\n');
    });
  });

  describe('行の userKey / count / nickname が欠けている・null のとき', () => {
    it('null / undefined / 空オブジェクトの行は ":0:" になる', () => {
      expect(topSupportRankStripStableKey('syn-live', 3, [null, undefined, {}])).toBe(
        'syn-live\n3\n:0:\n:0:\n:0:',
      );
    });

    it('各フィールドが null の行は ":0:" になる', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 3, [
          { userKey: null, count: null, nickname: null },
        ]),
      ).toBe('syn-live\n3\n:0:');
    });

    it('各フィールドが undefined の行は ":0:" になる', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 3, [
          { userKey: undefined, count: undefined, nickname: undefined },
        ]),
      ).toBe('syn-live\n3\n:0:');
    });

    it('プリミティブな行でも例外にならず ":0:" 相当になる', () => {
      expect(topSupportRankStripStableKey('syn-live', 3, [0, 'syn-text', true])).toBe(
        'syn-live\n3\n:0:\n:0:\n:0:',
      );
    });
  });

  describe('行の userKey', () => {
    it('trim も小文字化もしない', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: '  Syn-User-MiX  ', count: 1, nickname: 'syn-name' },
        ]),
      ).toBe('syn-live\n1\n  Syn-User-MiX  :1:syn-name');
    });

    it('0 や false は空文字にならず文字列化される（nullish のみ空）', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 0, count: 1, nickname: 'syn-name' },
          { userKey: false, count: 1, nickname: 'syn-name' },
          { userKey: 123, count: 1, nickname: 'syn-name' },
          { userKey: 10n, count: 1, nickname: 'syn-name' },
        ]),
      ).toBe('syn-live\n1\n0:1:syn-name\nfalse:1:syn-name\n123:1:syn-name\n10:1:syn-name');
    });

    it('全角文字や絵文字を含む userKey はそのまま残る', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'ｓｙｎ-😀', count: 1, nickname: 'syn-name' },
        ]),
      ).toBe('syn-live\n1\nｓｙｎ-😀:1:syn-name');
    });
  });

  describe('行の count', () => {
    it('小数は切り捨て、負数は 0 に丸める', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 5.9, nickname: 'syn-name' },
          { userKey: 'syn-user-2', count: -2, nickname: 'syn-name' },
          { userKey: 'syn-user-3', count: -0.5, nickname: 'syn-name' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:5:syn-name\nsyn-user-2:0:syn-name\nsyn-user-3:0:syn-name');
    });

    it('NaN や非数値文字列は 0 になる', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: Number.NaN, nickname: 'syn-name' },
          { userKey: 'syn-user-2', count: 'abc', nickname: 'syn-name' },
          { userKey: 'syn-user-3', count: '', nickname: 'syn-name' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:0:syn-name\nsyn-user-2:0:syn-name\nsyn-user-3:0:syn-name');
    });

    it('文字列数値・真偽値・BigIntは数値として扱う', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: '5.9', nickname: 'syn-name' },
          { userKey: 'syn-user-2', count: ' 12 ', nickname: 'syn-name' },
          { userKey: 'syn-user-3', count: true, nickname: 'syn-name' },
          { userKey: 'syn-user-4', count: false, nickname: 'syn-name' },
          { userKey: 'syn-user-5', count: 5n, nickname: 'syn-name' },
        ]),
      ).toBe(
        'syn-live\n1\nsyn-user-1:5:syn-name\nsyn-user-2:12:syn-name\nsyn-user-3:1:syn-name\nsyn-user-4:0:syn-name\nsyn-user-5:5:syn-name',
      );
    });

    it('Infinity や巨大な値もそのまま文字列化する', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: Infinity, nickname: 'syn-name' },
          { userKey: 'syn-user-2', count: Number.MAX_SAFE_INTEGER, nickname: 'syn-name' },
          { userKey: 'syn-user-3', count: 1e21, nickname: 'syn-name' },
        ]),
      ).toBe(
        'syn-live\n1\nsyn-user-1:Infinity:syn-name\nsyn-user-2:9007199254740991:syn-name\nsyn-user-3:1e+21:syn-name',
      );
    });
  });

  describe('行の nickname', () => {
    it('前後の空白だけを取り除き、小文字化はしない', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: '  Syn Name  ' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:Syn Name');
    });

    it('タブ・改行も前後から取り除く', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: '\t\n  syn-name \r\n' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:syn-name');
    });

    it('全角スペースも前後から取り除き、内部の全角スペースは残す', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: '　 テスト　名前　' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:テスト　名前');
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: 'syn　name' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:syn　name');
    });

    it('空白だけの nickname は空文字になる', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: ' 　 ' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:');
    });

    it('絵文字や全角文字はそのまま残る', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: '  😀 syn 🎉  ' },
          { userKey: 'syn-user-2', count: 1, nickname: 'ＳＹＮ名前' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:😀 syn 🎉\nsyn-user-2:1:ＳＹＮ名前');
    });

    it('数値や真偽値の nickname は文字列化される', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: 123 },
          { userKey: 'syn-user-2', count: 1, nickname: false },
          { userKey: 'syn-user-3', count: 1, nickname: 0 },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:123\nsyn-user-2:1:false\nsyn-user-3:1:0');
    });

    it('コロンや内部の改行はそのまま含まれる', () => {
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: 'syn:name' },
          { userKey: 'syn-user-2', count: 1, nickname: 'syn\nname' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:syn:name\nsyn-user-2:1:syn\nname');
    });

    it('巨大な nickname でも切り捨てない', () => {
      const nick = 'syn-' + 'a'.repeat(10000);
      expect(
        topSupportRankStripStableKey('syn-live', 1, [
          { userKey: 'syn-user-1', count: 1, nickname: '  ' + nick + '  ' },
        ]),
      ).toBe('syn-live\n1\nsyn-user-1:1:' + nick);
    });
  });
});