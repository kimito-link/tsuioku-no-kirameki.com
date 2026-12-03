import { describe, it, expect } from 'vitest';
import {
  COMMENT_MILESTONE_REPRIME_MIN_JUMP,
  shouldReprimeCommentMilestones,
} from './watchPopupCelebrationGuard.js';

describe('COMMENT_MILESTONE_REPRIME_MIN_JUMP', () => {
  it('100である', () => {
    expect(COMMENT_MILESTONE_REPRIME_MIN_JUMP).toBe(100);
  });
});

describe('shouldReprimeCommentMilestones', () => {
  describe('正常系: ちょうどの境界は false、1超えたら true', () => {
    it('prevHighWater=0, newCount=100（ちょうど+100）は false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-001',
          liveId: 'synthetic-live-001',
          prevHighWater: 0,
          newCount: 100,
        }),
      ).toBe(false);
    });

    it('prevHighWater=0, newCount=101 は true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-001',
          liveId: 'synthetic-live-001',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });

    it('prevHighWater=0, newCount=99 は false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-001',
          liveId: 'synthetic-live-001',
          prevHighWater: 0,
          newCount: 99,
        }),
      ).toBe(false);
    });

    it('prevHighWater=0, newCount=0 は false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-001',
          liveId: 'synthetic-live-001',
          prevHighWater: 0,
          newCount: 0,
        }),
      ).toBe(false);
    });

    it('prevHighWater=250, newCount=350（ちょうど+100）は false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-002',
          liveId: 'synthetic-live-002',
          prevHighWater: 250,
          newCount: 350,
        }),
      ).toBe(false);
    });

    it('prevHighWater=250, newCount=351 は true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-002',
          liveId: 'synthetic-live-002',
          prevHighWater: 250,
          newCount: 351,
        }),
      ).toBe(true);
    });

    it('prevHighWater=250, newCount=250（増えていない）は false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-002',
          liveId: 'synthetic-live-002',
          prevHighWater: 250,
          newCount: 250,
        }),
      ).toBe(false);
    });

    it('prevHighWater=250, newCount=200（減っている）は false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-002',
          liveId: 'synthetic-live-002',
          prevHighWater: 250,
          newCount: 200,
        }),
      ).toBe(false);
    });

    it('小数: prevHighWater=0.5, newCount=100.5（ちょうど+100）は false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-003',
          liveId: 'synthetic-live-003',
          prevHighWater: 0.5,
          newCount: 100.5,
        }),
      ).toBe(false);
    });

    it('小数: prevHighWater=0.5, newCount=100.6 は true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-003',
          liveId: 'synthetic-live-003',
          prevHighWater: 0.5,
          newCount: 100.6,
        }),
      ).toBe(true);
    });

    it('負の prevHighWater は弾かれない: prevHighWater=-50, newCount=50 は false、51 は true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-004',
          liveId: 'synthetic-live-004',
          prevHighWater: -50,
          newCount: 50,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-004',
          liveId: 'synthetic-live-004',
          prevHighWater: -50,
          newCount: 51,
        }),
      ).toBe(true);
    });

    it('負の prevHighWater: prevHighWater=-100, newCount=0 は false、1 は true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-004',
          liveId: 'synthetic-live-004',
          prevHighWater: -100,
          newCount: 0,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-004',
          liveId: 'synthetic-live-004',
          prevHighWater: -100,
          newCount: 1,
        }),
      ).toBe(true);
    });
  });

  describe('liveId の照合: 空・不一致は false', () => {
    it('primedLiveId が空文字なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '',
          liveId: 'synthetic-live-010',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('primedLiveId と liveId が両方空文字でも false（空はプライム済み扱いにならない）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '',
          liveId: '',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('primedLiveId が空白のみなら false（trim で空になる）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '   ',
          liveId: 'synthetic-live-010',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('primedLiveId がタブ・改行のみなら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '\t\n\r ',
          liveId: 'synthetic-live-010',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('primedLiveId が null なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: null,
          liveId: 'synthetic-live-010',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('primedLiveId が undefined なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: undefined,
          liveId: 'synthetic-live-010',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('primedLiveId が 0 / false なら false（|| \'\' で空になる）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 0,
          liveId: 'synthetic-live-010',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: false,
          liveId: 'synthetic-live-010',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('liveId が空文字で primedLiveId が非空なら false（不一致）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-010',
          liveId: '',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('liveId が null / undefined なら false（不一致）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-010',
          liveId: null,
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-010',
          liveId: undefined,
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('liveId が違えば false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-010',
          liveId: 'synthetic-live-011',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('liveId が前後に余分な文字を含む場合は false（部分一致では一致しない）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-010',
          liveId: 'xsynthetic-live-010',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-010',
          liveId: 'synthetic-live-010x',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });
  });

  describe('liveId の照合: 前後空白・大文字小文字は同じとみなす', () => {
    it('前後の空白は無視される', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '  synthetic-live-020  ',
          liveId: 'synthetic-live-020',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });

    it('前後のタブ・改行は無視される', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '\t synthetic-live-020 \n',
          liveId: 'synthetic-live-020',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });

    it('liveId 側の前後空白も無視される', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-020',
          liveId: '   synthetic-live-020   ',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });

    it('大文字小文字の違いは無視される', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'SYNTHETIC-LIVE-021',
          liveId: 'synthetic-live-021',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'Synthetic-Live-021',
          liveId: 'sYNTHETIC-lIVE-021',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });

    it('空白除去・大小無視でも件数差がちょうど100なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '  SYNTHETIC-LIVE-021 ',
          liveId: 'synthetic-live-021',
          prevHighWater: 0,
          newCount: 100,
        }),
      ).toBe(false);
    });

    it('内部の空白は除去されないので不一致として false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic live 022',
          liveId: 'syntheticlive022',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('数値の id は String 化されて照合される（123 と "123" は一致）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 123,
          liveId: '123',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '123',
          liveId: 123,
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });
  });

  describe('全角文字・絵文字を含む liveId', () => {
    it('全角英字が完全一致すれば true（ＡＢＣ と ａｂｃ は小文字化で一致）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'ＡＢＣ',
          liveId: 'ａｂｃ',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });

    it('全角英字と半角英字は別物として false（ＡＢＣ と abc は一致しない）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'ＡＢＣ',
          liveId: 'abc',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('全角数字と半角数字は別物として false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'ｌｉｖｅ１２３',
          liveId: 'live123',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('全角スペース（U+3000）は前後なら trim で除去される', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '　synthetic-live-030　',
          liveId: 'synthetic-live-030',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });

    it('日本語の id が完全一致すれば true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'テスト用ライブ',
          liveId: 'テスト用ライブ',
          prevHighWater: 10,
          newCount: 111,
        }),
      ).toBe(true);
    });

    it('日本語の id が1文字でも違えば false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'テスト用ライブ',
          liveId: 'テスト用ライブ別',
          prevHighWater: 10,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('絵文字を含む id が完全一致すれば true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '🎉synthetic-live-040',
          liveId: '🎉synthetic-live-040',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });

    it('絵文字が違えば false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '🎉synthetic-live-040',
          liveId: '🎊synthetic-live-040',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('絵文字のみの id でも完全一致すれば true、欠ければ false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '🎉🎉🎉',
          liveId: '🎉🎉🎉',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: '🎉🎉🎉',
          liveId: '🎉🎉',
          prevHighWater: 0,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('アクセント付き文字の大文字小文字は無視される（Ä と ä）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'ÄBC',
          liveId: 'äbc',
          prevHighWater: 0,
          newCount: 101,
        }),
      ).toBe(true);
    });
  });

  describe('prevHighWater の異常値', () => {
    it('prevHighWater が null なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          prevHighWater: null,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('prevHighWater が undefined なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          prevHighWater: undefined,
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('prevHighWater キー自体が欠けていても false（undefined と同じ）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          newCount: 100000,
        }),
      ).toBe(false);
    });

    it('prevHighWater が NaN なら false（NaN + 100 との比較は常に false）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          prevHighWater: NaN,
          newCount: 100000,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          prevHighWater: NaN,
          newCount: Number.MAX_VALUE,
        }),
      ).toBe(false);
    });

    it('prevHighWater が Infinity なら false（有限の newCount は Infinity + 100 を超えない）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          prevHighWater: Infinity,
          newCount: 1e308,
        }),
      ).toBe(false);
    });

    it('prevHighWater が -Infinity なら newCount は -Infinity + 100 を超えるので true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          prevHighWater: -Infinity,
          newCount: 0,
        }),
      ).toBe(true);
    });

    it('prevHighWater が文字列 "0" のときは +100 が文字列連結になり、newCount=101 は "0100" との比較で true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          prevHighWater: '0',
          newCount: 101,
        }),
      ).toBe(true);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-050',
          liveId: 'synthetic-live-050',
          prevHighWater: '0',
          newCount: 100,
        }),
      ).toBe(false);
    });
  });

  describe('newCount の異常値', () => {
    it('newCount が NaN なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: NaN,
        }),
      ).toBe(false);
    });

    it('newCount が Infinity なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: Infinity,
        }),
      ).toBe(false);
    });

    it('newCount が -Infinity なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: -Infinity,
        }),
      ).toBe(false);
    });

    it('newCount が負数なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: -1,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: -1000,
          newCount: -1,
        }),
      ).toBe(false);
    });

    it('newCount が -0 なら負数扱いではなく false（0 と同等で差が足りない）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: -0,
        }),
      ).toBe(false);
    });

    it('newCount が文字列なら false（Number.isFinite は文字列を変換しない）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: '1000',
        }),
      ).toBe(false);
    });

    it('newCount が null / undefined / boolean なら false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: null,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: undefined,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-060',
          liveId: 'synthetic-live-060',
          prevHighWater: 0,
          newCount: true,
        }),
      ).toBe(false);
    });
  });

  describe('巨大な値', () => {
    it('prevHighWater=1e15, newCount=1e15+100 は false、1e15+101 は true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-070',
          liveId: 'synthetic-live-070',
          prevHighWater: 1e15,
          newCount: 1e15 + 100,
        }),
      ).toBe(false);
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-070',
          liveId: 'synthetic-live-070',
          prevHighWater: 1e15,
          newCount: 1e15 + 101,
        }),
      ).toBe(true);
    });

    it('prevHighWater=Number.MAX_SAFE_INTEGER では +100 も +101 も同じ値に丸まるため false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-070',
          liveId: 'synthetic-live-070',
          prevHighWater: Number.MAX_SAFE_INTEGER,
          newCount: Number.MAX_SAFE_INTEGER + 101,
        }),
      ).toBe(false);
    });

    it('prevHighWater=Number.MAX_VALUE, newCount=Number.MAX_VALUE は false（+100 しても MAX_VALUE のまま）', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-070',
          liveId: 'synthetic-live-070',
          prevHighWater: Number.MAX_VALUE,
          newCount: Number.MAX_VALUE,
        }),
      ).toBe(false);
    });

    it('prevHighWater=0, newCount=Number.MAX_VALUE は true', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-070',
          liveId: 'synthetic-live-070',
          prevHighWater: 0,
          newCount: Number.MAX_VALUE,
        }),
      ).toBe(true);
    });

    it('prevHighWater=0, newCount=Number.MIN_VALUE は false', () => {
      expect(
        shouldReprimeCommentMilestones({
          primedLiveId: 'synthetic-live-070',
          liveId: 'synthetic-live-070',
          prevHighWater: 0,
          newCount: Number.MIN_VALUE,
        }),
      ).toBe(false);
    });
  });

  describe('state 自体の異常値', () => {
    it('state が空オブジェクトなら false（primedLiveId が空になる）', () => {
      expect(shouldReprimeCommentMilestones({})).toBe(false);
    });

    it('state が null なら TypeError を投げる', () => {
      expect(() => shouldReprimeCommentMilestones(null)).toThrow(TypeError);
    });

    it('state が undefined なら TypeError を投げる', () => {
      expect(() => shouldReprimeCommentMilestones(undefined)).toThrow(TypeError);
    });
  });
});