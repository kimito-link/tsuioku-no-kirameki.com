import { describe, it, expect } from 'vitest';
import { pickDevMonitorDebugSubset } from './devMonitorDebugSubset.js';

const EXPECTED_KEYS = [
  'wsViewerCount',
  'wsCommentCount',
  'wsAge',
  'intercept',
  'harvestPipeline',
  'embeddedVC',
  'programBeginAtMs',
  'embeddedBeginAt',
  'edProgramKeys',
  'poll',
  'dom',
  'pi',
  'piEnq',
  'piPost',
  'piWs',
  'piFetch',
  'piXhr',
  'piPhase',
  'fbScans',
  'fbFound',
  'fbRows',
  'fbProbe',
  'fbStep',
  'fbAttempts',
  'fbErr',
  'fetchLog',
  'fetchOther',
  'ndgr',
  'ndgrLdStream',
  'commentTypeVisibleSample',
];

describe('pickDevMonitorDebugSubset', () => {
  describe('null / undefined / 非オブジェクト入力は {} を返す', () => {
    it('null は {} を返す', () => {
      const result = pickDevMonitorDebugSubset(null);
      expect(result).toEqual({});
      expect(Object.keys(result)).toEqual([]);
    });

    it('undefined は {} を返す', () => {
      const result = pickDevMonitorDebugSubset(undefined);
      expect(result).toEqual({});
      expect(Object.keys(result)).toEqual([]);
    });

    it('引数なしは {} を返す', () => {
      const result = pickDevMonitorDebugSubset();
      expect(result).toEqual({});
      expect(Object.keys(result)).toEqual([]);
    });

    it('数値 0 は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(0)).toEqual({});
    });

    it('数値 42 は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(42)).toEqual({});
    });

    it('数値 -1 は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(-1)).toEqual({});
    });

    it('数値 Number.MAX_SAFE_INTEGER は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(Number.MAX_SAFE_INTEGER)).toEqual({});
    });

    it('数値 Number.MIN_SAFE_INTEGER は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(Number.MIN_SAFE_INTEGER)).toEqual({});
    });

    it('数値 NaN は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(NaN)).toEqual({});
    });

    it('数値 Infinity は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(Infinity)).toEqual({});
    });

    it('数値 -Infinity は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(-Infinity)).toEqual({});
    });

    it('空文字 "" は {} を返す', () => {
      expect(pickDevMonitorDebugSubset('')).toEqual({});
    });

    it('文字列 "wsViewerCount" は {} を返す', () => {
      expect(pickDevMonitorDebugSubset('wsViewerCount')).toEqual({});
    });

    it('文字列 "{}" は {} を返す', () => {
      expect(pickDevMonitorDebugSubset('{}')).toEqual({});
    });

    it('全角文字列 "１２３テスト" は {} を返す', () => {
      expect(pickDevMonitorDebugSubset('１２３テスト')).toEqual({});
    });

    it('絵文字文字列 "😀✨🎉" は {} を返す', () => {
      expect(pickDevMonitorDebugSubset('😀✨🎉')).toEqual({});
    });

    it('巨大な文字列は {} を返す', () => {
      expect(pickDevMonitorDebugSubset('x'.repeat(100000))).toEqual({});
    });

    it('true は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(true)).toEqual({});
    });

    it('false は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(false)).toEqual({});
    });

    it('関数は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(() => {})).toEqual({});
    });

    it('Symbol は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(Symbol('dummy'))).toEqual({});
    });

    it('BigInt は {} を返す', () => {
      expect(pickDevMonitorDebugSubset(10n)).toEqual({});
    });
  });

  describe('オブジェクト入力はちょうど30キーを順序どおり返す', () => {
    it('空オブジェクト {} は30キーすべて undefined で返す', () => {
      const result = pickDevMonitorDebugSubset({});
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      expect(Object.keys(result)).toHaveLength(30);
      for (const key of EXPECTED_KEYS) {
        expect(key in result).toBe(true);
        expect(result[key]).toBeUndefined();
      }
    });

    it('空配列 [] は object 扱いで30キーすべて undefined になる', () => {
      const result = pickDevMonitorDebugSubset([]);
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      expect(Object.keys(result)).toHaveLength(30);
      for (const key of EXPECTED_KEYS) {
        expect(key in result).toBe(true);
        expect(result[key]).toBeUndefined();
      }
    });

    it('要素のある配列も object 扱いで30キーすべて undefined になる', () => {
      const result = pickDevMonitorDebugSubset([1, 2, 3]);
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      for (const key of EXPECTED_KEYS) {
        expect(result[key]).toBeUndefined();
      }
    });

    it('Date オブジェクトも30キーすべて undefined になる', () => {
      const result = pickDevMonitorDebugSubset(new Date(0));
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      for (const key of EXPECTED_KEYS) {
        expect(result[key]).toBeUndefined();
      }
    });

    it('全30キーを渡すと値がそのまま返り順序も一致する', () => {
      const input = {
        wsViewerCount: 101,
        wsCommentCount: 202,
        wsAge: 303,
        intercept: 404,
        harvestPipeline: 505,
        embeddedVC: 606,
        programBeginAtMs: 1700000000000,
        embeddedBeginAt: 1700000001000,
        edProgramKeys: 707,
        poll: 808,
        dom: 909,
        pi: 1001,
        piEnq: 1002,
        piPost: 1003,
        piWs: 1004,
        piFetch: 1005,
        piXhr: 1006,
        piPhase: 1007,
        fbScans: 1008,
        fbFound: 1009,
        fbRows: 1010,
        fbProbe: 1011,
        fbStep: 1012,
        fbAttempts: 1013,
        fbErr: 1014,
        fetchLog: 1015,
        fetchOther: 1016,
        ndgr: 1017,
        ndgrLdStream: 1018,
        commentTypeVisibleSample: 1019,
      };
      const result = pickDevMonitorDebugSubset(input);
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      expect(result).toEqual(input);
      expect(result).not.toBe(input);
    });

    it('入力のキー順が逆でも出力のキー順は定義順になる', () => {
      const input = {
        commentTypeVisibleSample: 'sample-z',
        ndgrLdStream: 'sample-y',
        wsViewerCount: 1,
      };
      const result = pickDevMonitorDebugSubset(input);
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      expect(result.wsViewerCount).toBe(1);
      expect(result.ndgrLdStream).toBe('sample-y');
      expect(result.commentTypeVisibleSample).toBe('sample-z');
    });

    it('一部だけ渡すと残りはキーがあり値は undefined になる', () => {
      const result = pickDevMonitorDebugSubset({ wsViewerCount: 7, fbErr: 'dummy-error' });
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      expect(result.wsViewerCount).toBe(7);
      expect(result.fbErr).toBe('dummy-error');
      expect('wsCommentCount' in result).toBe(true);
      expect(result.wsCommentCount).toBeUndefined();
      expect('commentTypeVisibleSample' in result).toBe(true);
      expect(result.commentTypeVisibleSample).toBeUndefined();
    });

    it('明示的に undefined を渡したキーもキー自体はある', () => {
      const result = pickDevMonitorDebugSubset({ wsViewerCount: undefined, poll: undefined });
      expect('wsViewerCount' in result).toBe(true);
      expect(result.wsViewerCount).toBeUndefined();
      expect('poll' in result).toBe(true);
      expect(result.poll).toBeUndefined();
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
    });

    it('明示的に null を渡した値は null のまま保持される', () => {
      const result = pickDevMonitorDebugSubset({ wsViewerCount: null, dom: null, pi: null });
      expect(result.wsViewerCount).toBeNull();
      expect(result.dom).toBeNull();
      expect(result.pi).toBeNull();
    });
  });

  describe('リストに無いキーは落ちる', () => {
    it('domSample / textSample は落ちる', () => {
      const result = pickDevMonitorDebugSubset({
        wsViewerCount: 3,
        domSample: 'dummy-dom-sample',
        textSample: 'dummy-text-sample',
      });
      expect(result.wsViewerCount).toBe(3);
      expect('domSample' in result).toBe(false);
      expect('textSample' in result).toBe(false);
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
    });

    it('作り物の本文キーや未知キーは落ちる', () => {
      const result = pickDevMonitorDebugSubset({
        commentText: 'dummy comment body 12345',
        message: 'dummy message',
        authorName: 'dummy-author',
        extra: 999,
        unknownKey: true,
        wsCommentCount: 11,
      });
      expect(result.wsCommentCount).toBe(11);
      expect('commentText' in result).toBe(false);
      expect('message' in result).toBe(false);
      expect('authorName' in result).toBe(false);
      expect('extra' in result).toBe(false);
      expect('unknownKey' in result).toBe(false);
      expect(Object.keys(result)).toHaveLength(30);
    });

    it('大文字小文字違いや類似キーは別物として落ちる', () => {
      const result = pickDevMonitorDebugSubset({
        WsViewerCount: 1,
        WSViewerCount: 2,
        wsviewercount: 3,
        wsViewerCount_: 4,
        ' wsViewerCount': 5,
      });
      expect(result.wsViewerCount).toBeUndefined();
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
    });

    it('全角キーや絵文字キーは落ちる', () => {
      const result = pickDevMonitorDebugSubset({
        'ｗｓViewerCount': 1,
        '😀': 2,
        'テスト': 3,
      });
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      expect(result.wsViewerCount).toBeUndefined();
    });
  });

  describe('値はコピーせず同じ参照のまま保持される', () => {
    it('配列の値は同じ参照である (toBe)', () => {
      const arr = [1, 2, 3];
      const result = pickDevMonitorDebugSubset({ edProgramKeys: arr, fetchLog: arr });
      expect(result.edProgramKeys).toBe(arr);
      expect(result.fetchLog).toBe(arr);
    });

    it('オブジェクトの値は同じ参照である (toBe)', () => {
      const obj = { nested: { count: 1 } };
      const result = pickDevMonitorDebugSubset({ intercept: obj, harvestPipeline: obj });
      expect(result.intercept).toBe(obj);
      expect(result.harvestPipeline).toBe(obj);
    });

    it('空配列・空オブジェクトも同じ参照である', () => {
      const emptyArr = [];
      const emptyObj = {};
      const result = pickDevMonitorDebugSubset({ poll: emptyArr, dom: emptyObj });
      expect(result.poll).toBe(emptyArr);
      expect(result.dom).toBe(emptyObj);
    });

    it('関数の値も同じ参照である', () => {
      const fn = () => 42;
      const result = pickDevMonitorDebugSubset({ piPhase: fn });
      expect(result.piPhase).toBe(fn);
    });

    it('Date の値も同じ参照である', () => {
      const d = new Date(1234567890);
      const result = pickDevMonitorDebugSubset({ programBeginAtMs: d });
      expect(result.programBeginAtMs).toBe(d);
    });
  });

  describe('元の入力を変えない / 返り値は新しいオブジェクト', () => {
    it('入力オブジェクトを変更しない', () => {
      const nested = { a: 1 };
      const input = {
        wsViewerCount: 5,
        intercept: nested,
        domSample: 'should-drop',
      };
      const snapshotKeys = Object.keys(input);
      const result = pickDevMonitorDebugSubset(input);
      expect(Object.keys(input)).toEqual(snapshotKeys);
      expect(input.wsViewerCount).toBe(5);
      expect(input.intercept).toBe(nested);
      expect(input.domSample).toBe('should-drop');
      expect(result).not.toBe(input);
    });

    it('凍結した入力でも例外なく処理できる', () => {
      const input = Object.freeze({ wsViewerCount: 9, fbScans: 2 });
      const result = pickDevMonitorDebugSubset(input);
      expect(result.wsViewerCount).toBe(9);
      expect(result.fbScans).toBe(2);
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
    });

    it('同じ入力で2回呼ぶと別オブジェクトが返る', () => {
      const input = { wsViewerCount: 1 };
      const a = pickDevMonitorDebugSubset(input);
      const b = pickDevMonitorDebugSubset(input);
      expect(a).not.toBe(b);
      expect(a).toEqual(b);
    });

    it('返り値を変更しても入力に影響しない', () => {
      const input = { wsViewerCount: 1 };
      const result = pickDevMonitorDebugSubset(input);
      result.wsViewerCount = 999;
      result.extraAdded = true;
      expect(input.wsViewerCount).toBe(1);
      expect('extraAdded' in input).toBe(false);
    });
  });

  describe('境界値・型の混在', () => {
    it('0 / 負数 / 小数 / NaN / Infinity を値として保持する', () => {
      const result = pickDevMonitorDebugSubset({
        wsViewerCount: 0,
        wsCommentCount: -0,
        wsAge: -123,
        intercept: 3.14159,
        harvestPipeline: NaN,
        embeddedVC: Infinity,
        programBeginAtMs: -Infinity,
        embeddedBeginAt: Number.MAX_SAFE_INTEGER,
        edProgramKeys: Number.MIN_SAFE_INTEGER,
        poll: Number.MAX_VALUE,
        dom: Number.MIN_VALUE,
      });
      expect(result.wsViewerCount).toBe(0);
      expect(result.wsCommentCount).toBe(-0);
      expect(result.wsAge).toBe(-123);
      expect(result.intercept).toBe(3.14159);
      expect(Number.isNaN(result.harvestPipeline)).toBe(true);
      expect(result.embeddedVC).toBe(Infinity);
      expect(result.programBeginAtMs).toBe(-Infinity);
      expect(result.embeddedBeginAt).toBe(Number.MAX_SAFE_INTEGER);
      expect(result.edProgramKeys).toBe(Number.MIN_SAFE_INTEGER);
      expect(result.poll).toBe(Number.MAX_VALUE);
      expect(result.dom).toBe(Number.MIN_VALUE);
    });

    it('真偽値・空文字を値として保持する', () => {
      const result = pickDevMonitorDebugSubset({
        wsViewerCount: true,
        wsCommentCount: false,
        wsAge: '',
        intercept: '0',
      });
      expect(result.wsViewerCount).toBe(true);
      expect(result.wsCommentCount).toBe(false);
      expect(result.wsAge).toBe('');
      expect(result.intercept).toBe('0');
    });

    it('空文字・空白・改行を含む文字列を値として保持する', () => {
      const result = pickDevMonitorDebugSubset({
        fbErr: '',
        fbStep: '   ',
        fbProbe: '\n\t\r\n',
        fetchOther: ' dummy ',
      });
      expect(result.fbErr).toBe('');
      expect(result.fbStep).toBe('   ');
      expect(result.fbProbe).toBe('\n\t\r\n');
      expect(result.fetchOther).toBe(' dummy ');
    });

    it('全角文字・絵文字・サロゲートペアを値として保持する', () => {
      const result = pickDevMonitorDebugSubset({
        fbErr: 'エラー：テスト用ダミー',
        fbStep: '１２３４５ＡＢＣ',
        commentTypeVisibleSample: '😀✨🎉👍🏽',
        ndgr: '𐮷野家ダミー𐮷',
        ndgrLdStream: 'a😀b',
      });
      expect(result.fbErr).toBe('エラー：テスト用ダミー');
      expect(result.fbStep).toBe('１２３４５ＡＢＣ');
      expect(result.commentTypeVisibleSample).toBe('😀✨🎉👍🏽');
      expect(result.ndgr).toBe('𐮷野家ダミー𐮷');
      expect(result.ndgrLdStream).toBe('a😀b');
    });

    it('巨大な数値・巨大な文字列・巨大な配列を値として保持する', () => {
      const bigStr = 'ダミー'.repeat(50000);
      const bigArr = Array.from({ length: 10000 }, (_, i) => i);
      const result = pickDevMonitorDebugSubset({
        wsViewerCount: 1e308,
        wsCommentCount: -1e308,
        fbErr: bigStr,
        fetchLog: bigArr,
      });
      expect(result.wsViewerCount).toBe(1e308);
      expect(result.wsCommentCount).toBe(-1e308);
      expect(result.fbErr).toBe(bigStr);
      expect(result.fbErr).toHaveLength(150000);
      expect(result.fetchLog).toBe(bigArr);
      expect(result.fetchLog).toHaveLength(10000);
    });

    it('BigInt / Symbol を値として保持する', () => {
      const sym = Symbol('dummy-value');
      const result = pickDevMonitorDebugSubset({
        wsViewerCount: 9007199254740993n,
        wsAge: sym,
      });
      expect(result.wsViewerCount).toBe(9007199254740993n);
      expect(result.wsAge).toBe(sym);
    });

    it('全キーに異なる型を混在させても落ちない', () => {
      const arr = ['x'];
      const obj = { y: 1 };
      const input = {
        wsViewerCount: 0,
        wsCommentCount: '1',
        wsAge: true,
        intercept: null,
        harvestPipeline: undefined,
        embeddedVC: arr,
        programBeginAtMs: obj,
        embeddedBeginAt: NaN,
        edProgramKeys: '',
        poll: '全角テスト',
        dom: '😀',
        pi: -999,
        piEnq: 0.5,
        piPost: false,
        piWs: [],
        piFetch: {},
        piXhr: 'dummy',
        piPhase: 123456789,
        fbScans: null,
        fbFound: undefined,
        fbRows: true,
        fbProbe: 'probe',
        fbStep: 42,
        fbAttempts: -1,
        fbErr: '',
        fetchLog: arr,
        fetchOther: obj,
        ndgr: 777,
        ndgrLdStream: 'stream-dummy',
        commentTypeVisibleSample: 'visible-dummy',
      };
      const result = pickDevMonitorDebugSubset(input);
      expect(Object.keys(result)).toEqual(EXPECTED_KEYS);
      expect(result.wsViewerCount).toBe(0);
      expect(result.wsCommentCount).toBe('1');
      expect(result.wsAge).toBe(true);
      expect(result.intercept).toBeNull();
      expect(result.harvestPipeline).toBeUndefined();
      expect(result.embeddedVC).toBe(arr);
      expect(result.programBeginAtMs).toBe(obj);
      expect(Number.isNaN(result.embeddedBeginAt)).toBe(true);
      expect(result.poll).toBe('全角テスト');
      expect(result.dom).toBe('😀');
      expect(result.fetchLog).toBe(arr);
      expect(result.fetchOther).toBe(obj);
      expect(result.commentTypeVisibleSample).toBe('visible-dummy');
    });
  });
});