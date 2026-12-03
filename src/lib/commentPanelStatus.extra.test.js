import { describe, it, expect } from 'vitest';
import {
  parseCommentPanelStatusPayload,
  commentPanelStatusRelevantToLiveId
} from './commentPanelStatus.js';

describe('parseCommentPanelStatusPayload', () => {
  describe('raw が null / undefined / 非オブジェクトのとき null', () => {
    it('null は null', () => {
      expect(parseCommentPanelStatusPayload(null)).toBeNull();
    });

    it('undefined は null', () => {
      expect(parseCommentPanelStatusPayload(undefined)).toBeNull();
    });

    it('引数なしは null', () => {
      expect(parseCommentPanelStatusPayload()).toBeNull();
    });

    it('空文字は null', () => {
      expect(parseCommentPanelStatusPayload('')).toBeNull();
    });

    it('文字列は null', () => {
      expect(parseCommentPanelStatusPayload('{"ok":false,"updatedAt":1}')).toBeNull();
    });

    it('数値 0 は null', () => {
      expect(parseCommentPanelStatusPayload(0)).toBeNull();
    });

    it('数値は null', () => {
      expect(parseCommentPanelStatusPayload(123)).toBeNull();
    });

    it('真偽値は null', () => {
      expect(parseCommentPanelStatusPayload(true)).toBeNull();
      expect(parseCommentPanelStatusPayload(false)).toBeNull();
    });

    it('NaN は null', () => {
      expect(parseCommentPanelStatusPayload(Number.NaN)).toBeNull();
    });

    it('関数は null', () => {
      expect(parseCommentPanelStatusPayload(() => ({ ok: false, updatedAt: 1 }))).toBeNull();
    });

    it('BigInt は null', () => {
      expect(parseCommentPanelStatusPayload(10n)).toBeNull();
    });
  });

  describe('ok が厳密に false でないとき null', () => {
    it('ok: true は null', () => {
      expect(parseCommentPanelStatusPayload({ ok: true, updatedAt: 100 })).toBeNull();
    });

    it('ok が無い (undefined) は null', () => {
      expect(parseCommentPanelStatusPayload({ updatedAt: 100 })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: undefined, updatedAt: 100 })).toBeNull();
    });

    it('ok: 0 は null', () => {
      expect(parseCommentPanelStatusPayload({ ok: 0, updatedAt: 100 })).toBeNull();
    });

    it("ok: 'false' は null", () => {
      expect(parseCommentPanelStatusPayload({ ok: 'false', updatedAt: 100 })).toBeNull();
    });

    it('ok: null は null', () => {
      expect(parseCommentPanelStatusPayload({ ok: null, updatedAt: 100 })).toBeNull();
    });

    it('ok: 1 は null', () => {
      expect(parseCommentPanelStatusPayload({ ok: 1, updatedAt: 100 })).toBeNull();
    });

    it('空オブジェクトは null', () => {
      expect(parseCommentPanelStatusPayload({})).toBeNull();
    });

    it('配列は ok が無いので null', () => {
      expect(parseCommentPanelStatusPayload([])).toBeNull();
    });
  });

  describe('正常系の基本形', () => {
    it('ok: false と数値の updatedAt だけを返す', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 1700000000000 })).toEqual({
        ok: false,
        updatedAt: 1700000000000
      });
    });

    it('updatedAt: 0 は有効', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 0 })).toEqual({
        ok: false,
        updatedAt: 0
      });
    });

    it('updatedAt の負数はそのまま返る', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: -1 })).toEqual({
        ok: false,
        updatedAt: -1
      });
    });

    it('updatedAt の小数はそのまま返る', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 123.456 })).toEqual({
        ok: false,
        updatedAt: 123.456
      });
    });

    it('余計なキーは出ない', () => {
      const result = parseCommentPanelStatusPayload({
        ok: false,
        updatedAt: 42,
        liveId: 'live-synthetic-001',
        code: 'SYNTHETIC_CODE',
        extra: 'should-not-appear',
        message: 'synthetic message',
        nested: { a: 1 }
      });
      expect(result).toEqual({
        ok: false,
        updatedAt: 42,
        liveId: 'live-synthetic-001',
        code: 'SYNTHETIC_CODE'
      });
      expect(Object.keys(result).sort()).toEqual(['code', 'liveId', 'ok', 'updatedAt']);
    });

    it('liveId / code が無いときキーは含まれない', () => {
      const result = parseCommentPanelStatusPayload({ ok: false, updatedAt: 7 });
      expect(result).toEqual({ ok: false, updatedAt: 7 });
      expect('liveId' in result).toBe(false);
      expect('code' in result).toBe(false);
    });
  });

  describe('updatedAt の変換', () => {
    it('文字列数値は数値で返る', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '1700000000000' })).toEqual({
        ok: false,
        updatedAt: 1700000000000
      });
    });

    it('前後空白付き文字列数値は数値で返る', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '  42  ' })).toEqual({
        ok: false,
        updatedAt: 42
      });
    });

    it("指数表記 '1e3' は 1000 になる", () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '1e3' })).toEqual({
        ok: false,
        updatedAt: 1000
      });
    });

    it("16進表記 '0x10' は 16 になる", () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '0x10' })).toEqual({
        ok: false,
        updatedAt: 16
      });
    });

    it('空文字の updatedAt は 0 になる', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '' })).toEqual({
        ok: false,
        updatedAt: 0
      });
    });

    it('空白だけの updatedAt は 0 になる', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '   ' })).toEqual({
        ok: false,
        updatedAt: 0
      });
    });

    it('null の updatedAt は 0 になる', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: null })).toEqual({
        ok: false,
        updatedAt: 0
      });
    });

    it('false の updatedAt は 0、true は 1 になる', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: false })).toEqual({
        ok: false,
        updatedAt: 0
      });
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: true })).toEqual({
        ok: false,
        updatedAt: 1
      });
    });

    it('空配列の updatedAt は 0、[123] は 123 になる', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: [] })).toEqual({
        ok: false,
        updatedAt: 0
      });
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: [123] })).toEqual({
        ok: false,
        updatedAt: 123
      });
    });

    it('BigInt の updatedAt は数値で返る', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 100n })).toEqual({
        ok: false,
        updatedAt: 100
      });
    });

    it('巨大な有限数はそのまま返る', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 1e308 })).toEqual({
        ok: false,
        updatedAt: 1e308
      });
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: Number.MAX_SAFE_INTEGER })
      ).toEqual({ ok: false, updatedAt: 9007199254740991 });
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '999999999999999999999' })).toEqual({
        ok: false,
        updatedAt: 1e21
      });
    });

    it('undefined / キー無しは null', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: undefined })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false })).toBeNull();
    });

    it('NaN は null', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: Number.NaN })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 'NaN' })).toBeNull();
    });

    it('Infinity / -Infinity は null', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: Infinity })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: -Infinity })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 'Infinity' })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '-Infinity' })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: Number('1e309') })).toBeNull();
    });

    it('数値化できない文字列は null', () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 'abc' })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '12a' })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: '１２３' })).toBeNull();
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: {} })).toBeNull();
    });
  });

  describe('liveId の扱い', () => {
    it('前後空白を落として入る', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: '  live-synthetic-002  ' })
      ).toEqual({ ok: false, updatedAt: 1, liveId: 'live-synthetic-002' });
    });

    it('タブ・改行の空白も落とす', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: '\t\n live-x \r\n' })
      ).toEqual({ ok: false, updatedAt: 1, liveId: 'live-x' });
    });

    it('全角スペースも落とす', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: '　live-fullwidth　' })
      ).toEqual({ ok: false, updatedAt: 1, liveId: 'live-fullwidth' });
    });

    it('NBSP も落とす', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: ' live-nbsp ' })
      ).toEqual({ ok: false, updatedAt: 1, liveId: 'live-nbsp' });
    });

    it('空文字・空白だけ・全角スペースだけはキー自体が無い', () => {
      for (const liveId of ['', '   ', '\t\n', '　']) {
        const result = parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId });
        expect(result).toEqual({ ok: false, updatedAt: 1 });
        expect('liveId' in result).toBe(false);
      }
    });

    it('null / undefined はキー自体が無い', () => {
      for (const liveId of [null, undefined]) {
        const result = parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId });
        expect(result).toEqual({ ok: false, updatedAt: 1 });
        expect('liveId' in result).toBe(false);
      }
    });

    it("数値 0 のとき '0' が入る", () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: 0 })).toEqual({
        ok: false,
        updatedAt: 1,
        liveId: '0'
      });
    });

    it("数値は文字列化して入る", () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: 123 })).toEqual({
        ok: false,
        updatedAt: 1,
        liveId: '123'
      });
    });

    it("false は 'false' として入る", () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: false })).toEqual({
        ok: false,
        updatedAt: 1,
        liveId: 'false'
      });
    });

    it('全角文字はそのまま入る', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: 'ライブ合成１２３' })
      ).toEqual({ ok: false, updatedAt: 1, liveId: 'ライブ合成１２３' });
    });

    it('絵文字はそのまま入る（前後空白だけ落ちる）', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: '  🎉live-emoji✨  ' })
      ).toEqual({ ok: false, updatedAt: 1, liveId: '🎉live-emoji✨' });
    });

    it('内部の空白は保持される', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: 'live a b' })
      ).toEqual({ ok: false, updatedAt: 1, liveId: 'live a b' });
    });

    it('巨大な文字列もそのまま入る', () => {
      const huge = 'x'.repeat(10000);
      const result = parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: huge });
      expect(result).toEqual({ ok: false, updatedAt: 1, liveId: huge });
      expect(result.liveId).toHaveLength(10000);
    });
  });

  describe('code の扱い', () => {
    it('前後空白を落として入る', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, code: '  PANEL_NOT_FOUND  ' })
      ).toEqual({ ok: false, updatedAt: 1, code: 'PANEL_NOT_FOUND' });
    });

    it('空文字・空白だけ・全角スペースだけはキー自体が無い', () => {
      for (const code of ['', '   ', '　']) {
        const result = parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, code });
        expect(result).toEqual({ ok: false, updatedAt: 1 });
        expect('code' in result).toBe(false);
      }
    });

    it('null / undefined はキー自体が無い', () => {
      for (const code of [null, undefined]) {
        const result = parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, code });
        expect(result).toEqual({ ok: false, updatedAt: 1 });
        expect('code' in result).toBe(false);
      }
    });

    it("数値 0 のとき '0' が入る", () => {
      expect(parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, code: 0 })).toEqual({
        ok: false,
        updatedAt: 1,
        code: '0'
      });
    });

    it('絵文字・全角文字を含む code はそのまま入る', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, code: ' エラー🎉０１ ' })
      ).toEqual({ ok: false, updatedAt: 1, code: 'エラー🎉０１' });
    });

    it('liveId と code は独立に省略される', () => {
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: 'live-only', code: '' })
      ).toEqual({ ok: false, updatedAt: 1, liveId: 'live-only' });
      expect(
        parseCommentPanelStatusPayload({ ok: false, updatedAt: 1, liveId: ' ', code: 'CODE_ONLY' })
      ).toEqual({ ok: false, updatedAt: 1, code: 'CODE_ONLY' });
    });
  });
});

describe('commentPanelStatusRelevantToLiveId', () => {
  describe('payload が null / 非オブジェクトなら false', () => {
    it('null / undefined は false', () => {
      expect(commentPanelStatusRelevantToLiveId(null, 'live-a')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId(undefined, 'live-a')).toBe(false);
    });

    it('文字列・数値・真偽値は false', () => {
      expect(commentPanelStatusRelevantToLiveId('live-a', 'live-a')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId(123, '123')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId(0, '')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId('', '')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId(true, 'live-a')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId(false, 'live-a')).toBe(false);
    });

    it('関数は false', () => {
      expect(commentPanelStatusRelevantToLiveId(() => {}, 'live-a')).toBe(false);
    });
  });

  describe('payload.liveId が無い・空なら true', () => {
    it('liveId キーが無い場合は true', () => {
      expect(commentPanelStatusRelevantToLiveId({}, 'live-a')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ ok: false, updatedAt: 1 }, 'live-a')).toBe(true);
    });

    it('liveId が空文字・空白だけ・全角スペースだけなら true', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: '' }, 'live-a')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: '   ' }, 'live-a')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: '　' }, 'live-a')).toBe(true);
    });

    it('liveId が null / undefined / 0 / false なら true', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: null }, 'live-a')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: undefined }, 'live-a')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 0 }, '0')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: false }, 'false')).toBe(true);
    });

    it('配列 payload は liveId が無いので true', () => {
      expect(commentPanelStatusRelevantToLiveId([], 'live-a')).toBe(true);
    });

    it('viewerLiveId が無くても true', () => {
      expect(commentPanelStatusRelevantToLiveId({}, null)).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({}, undefined)).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({}, '')).toBe(true);
    });
  });

  describe('viewerLiveId が空 / null / undefined なら true', () => {
    it('空文字なら true', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, '')).toBe(true);
    });

    it('空白だけ・全角スペースだけなら true', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, '   ')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, '　')).toBe(true);
    });

    it('null / undefined なら true', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, null)).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, undefined)).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' })).toBe(true);
    });
  });

  describe('両方あるときの一致判定', () => {
    it('完全一致は true', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, 'live-a')).toBe(true);
    });

    it('不一致は false', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, 'live-b')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, 'live-aa')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-aa' }, 'live-a')).toBe(false);
    });

    it('前後空白を無視する', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: '  live-a  ' }, 'live-a')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, '  live-a  ')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: '\tlive-a\n' }, ' live-a ')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: '　live-a　' }, 'live-a')).toBe(true);
    });

    it('大文字小文字を無視する', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'Live-A' }, 'live-a')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'LIVE-A' }, 'live-a')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live-a' }, 'LIVE-A')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: '  AbC  ' }, ' aBc ')).toBe(true);
    });

    it('内部の空白は無視されない', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live a' }, 'livea')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'live a' }, 'live a')).toBe(true);
    });

    it('全角英字は半角英字とは一致しない', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'ＡＢＣ' }, 'abc')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'ＡＢＣ' }, 'ａｂｃ')).toBe(true);
    });

    it('全角文字同士はそのまま比較される', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'ライブ１２３' }, 'ライブ１２３')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 'ライブ１２３' }, 'ライブ１２４')).toBe(false);
    });

    it('絵文字を含む場合は絵文字も含めて比較される', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: '🎉Live' }, '🎉live')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: '🎉live' }, '✨live')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId({ liveId: '🎉live' }, 'live')).toBe(false);
    });

    it('数値の liveId は文字列化して比較される', () => {
      expect(commentPanelStatusRelevantToLiveId({ liveId: 123 }, '123')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: 123 }, '124')).toBe(false);
    });

    it('巨大な文字列でも一致すれば true、違えば false', () => {
      const huge = `live-${'x'.repeat(10000)}`;
      expect(commentPanelStatusRelevantToLiveId({ liveId: huge }, huge.toUpperCase())).toBe(true);
      expect(commentPanelStatusRelevantToLiveId({ liveId: huge }, `${huge}y`)).toBe(false);
    });

    it('parse した payload と組み合わせても判定できる', () => {
      const payload = parseCommentPanelStatusPayload({
        ok: false,
        updatedAt: 99,
        liveId: '  Synthetic-Live  '
      });
      expect(commentPanelStatusRelevantToLiveId(payload, 'synthetic-live')).toBe(true);
      expect(commentPanelStatusRelevantToLiveId(payload, 'other-live')).toBe(false);
      expect(commentPanelStatusRelevantToLiveId(payload, '')).toBe(true);
    });
  });
});