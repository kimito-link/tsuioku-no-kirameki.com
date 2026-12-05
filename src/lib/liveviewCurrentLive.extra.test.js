import { describe, it, expect } from 'vitest';
import {
  pickSnapshotLiveId,
  pickLiveForCard,
  isLiveSwitched,
} from './liveviewCurrentLive.js';

// src/lib/liveviewCurrentLive.extra.test.js
// 対象: pickSnapshotLiveId / pickLiveForCard / isLiveSwitched
// lv の有効条件: 前後空白を削り小文字化した後、'lv' + 1〜15桁の半角数字のみ

describe('pickSnapshotLiveId', () => {
  describe('鏡の優先順位: northStarMirror → laneMirror → statCardsMirror', () => {
    it('northStarMirror が有効なら最優先で返す（正規化する）', () => {
      const blob = {
        northStarMirror: { liveId: ' LV111 ' },
        laneMirror: { liveId: 'lv222' },
        statCardsMirror: { liveId: 'lv333' },
        lives: [{ liveId: 'lv444' }],
      };
      expect(pickSnapshotLiveId(blob)).toBe('lv111');
    });

    it('northStarMirror が無ければ laneMirror を返す', () => {
      const blob = {
        laneMirror: { liveId: 'LV222' },
        statCardsMirror: { liveId: 'lv333' },
        lives: [{ liveId: 'lv444' }],
      };
      expect(pickSnapshotLiveId(blob)).toBe('lv222');
    });

    it('northStar / lane が無ければ statCardsMirror を返す', () => {
      const blob = {
        statCardsMirror: { liveId: ' lv333\t' },
        lives: [{ liveId: 'lv444' }],
      };
      expect(pickSnapshotLiveId(blob)).toBe('lv333');
    });

    it('大文字は小文字に正規化される', () => {
      expect(pickSnapshotLiveId({ northStarMirror: { liveId: 'LV123' } })).toBe('lv123');
      expect(pickSnapshotLiveId({ northStarMirror: { liveId: 'Lv123' } })).toBe('lv123');
      expect(pickSnapshotLiveId({ northStarMirror: { liveId: 'lV123' } })).toBe('lv123');
    });

    it('前後の空白・タブ・改行は削られる', () => {
      expect(pickSnapshotLiveId({ northStarMirror: { liveId: '  lv123  ' } })).toBe('lv123');
      expect(pickSnapshotLiveId({ northStarMirror: { liveId: '\t\n lv123 \n\t' } })).toBe('lv123');
    });
  });

  describe('無効な鏡は飛ばして次を見る', () => {
    it('northStar が空文字なら lane を見る', () => {
      const blob = {
        northStarMirror: { liveId: '' },
        laneMirror: { liveId: 'lv222' },
      };
      expect(pickSnapshotLiveId(blob)).toBe('lv222');
    });

    it('northStar が空白のみなら lane を見る', () => {
      const blob = {
        northStarMirror: { liveId: '   ' },
        laneMirror: { liveId: 'lv222' },
      };
      expect(pickSnapshotLiveId(blob)).toBe('lv222');
    });

    it('northStar が null / undefined なら lane を見る', () => {
      expect(
        pickSnapshotLiveId({
          northStarMirror: { liveId: null },
          laneMirror: { liveId: 'lv222' },
        }),
      ).toBe('lv222');
      expect(
        pickSnapshotLiveId({
          northStarMirror: { liveId: undefined },
          laneMirror: { liveId: 'lv222' },
        }),
      ).toBe('lv222');
      expect(
        pickSnapshotLiveId({
          northStarMirror: null,
          laneMirror: { liveId: 'lv222' },
        }),
      ).toBe('lv222');
      expect(
        pickSnapshotLiveId({
          northStarMirror: undefined,
          laneMirror: { liveId: 'lv222' },
        }),
      ).toBe('lv222');
    });

    it('northStar が形式不正なら lane → statCards の順に見る', () => {
      const blob = {
        northStarMirror: { liveId: 'lvabc' },
        laneMirror: { liveId: 'lv' },
        statCardsMirror: { liveId: 'lv333' },
        lives: [{ liveId: 'lv444' }],
      };
      expect(pickSnapshotLiveId(blob)).toBe('lv333');
    });

    it('鏡自体が文字列・数値でも liveId は読めず次を見る', () => {
      const blob = {
        northStarMirror: 'lv111',
        laneMirror: 123,
        statCardsMirror: { liveId: 'lv333' },
      };
      expect(pickSnapshotLiveId(blob)).toBe('lv333');
    });

    it('鏡は liveId だけを見て lv フィールドは見ない', () => {
      const blob = {
        northStarMirror: { lv: 'lv111' },
        laneMirror: { lv: 'lv222' },
        statCardsMirror: { lv: 'lv333' },
        lives: [{ liveId: 'lv444' }],
      };
      expect(pickSnapshotLiveId(blob)).toBe('lv444');
    });

    it('鏡の liveId が数値・真偽値なら無効として飛ばす', () => {
      expect(
        pickSnapshotLiveId({
          northStarMirror: { liveId: 123 },
          laneMirror: { liveId: true },
          statCardsMirror: { liveId: 'lv333' },
        }),
      ).toBe('lv333');
    });
  });

  describe('鏡が無い / 全て無効なときは lives[0] に落ちる', () => {
    it('lives[0].liveId を優先し、正規化して返す', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: ' LV111 ', lv: 'lv222' }] })).toBe('lv111');
    });

    it('lives[0].liveId が無効なら lives[0].lv を見る', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'invalid', lv: 'lv222' }] })).toBe('lv222');
      expect(pickSnapshotLiveId({ lives: [{ liveId: '', lv: 'LV222' }] })).toBe('lv222');
      expect(pickSnapshotLiveId({ lives: [{ lv: ' lv222 ' }] })).toBe('lv222');
      expect(pickSnapshotLiveId({ lives: [{ liveId: null, lv: 'lv222' }] })).toBe('lv222');
    });

    it('lives[0] の liveId も lv も無効なら空文字', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'foo', lv: 'bar' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{}] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: '', lv: '' }] })).toBe('');
    });

    it('lives[1] 以降は見ない（鏡が無い場合）', () => {
      expect(
        pickSnapshotLiveId({ lives: [{ liveId: 'invalid' }, { liveId: 'lv222' }] }),
      ).toBe('');
    });

    it('lives[0] が null / undefined / 文字列でも空文字', () => {
      expect(pickSnapshotLiveId({ lives: [null] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [undefined] })).toBe('');
      expect(pickSnapshotLiveId({ lives: ['lv111'] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [123] })).toBe('');
    });

    it('lives が空配列なら空文字', () => {
      expect(pickSnapshotLiveId({ lives: [] })).toBe('');
    });

    it('lives が配列でなければ鏡が無いとき空文字', () => {
      expect(pickSnapshotLiveId({ lives: 'lv111' })).toBe('');
      expect(pickSnapshotLiveId({ lives: { 0: { liveId: 'lv111' }, length: 1 } })).toBe('');
      expect(pickSnapshotLiveId({ lives: null })).toBe('');
      expect(pickSnapshotLiveId({ lives: undefined })).toBe('');
      expect(pickSnapshotLiveId({ lives: 123 })).toBe('');
      expect(pickSnapshotLiveId({})).toBe('');
    });

    it('lives が配列でなくても鏡が有効なら鏡を返す', () => {
      expect(
        pickSnapshotLiveId({ northStarMirror: { liveId: 'lv111' }, lives: 'not-array' }),
      ).toBe('lv111');
    });
  });

  describe('jsonBlob 自体が異常な入力', () => {
    it('null / undefined なら空文字', () => {
      expect(pickSnapshotLiveId(null)).toBe('');
      expect(pickSnapshotLiveId(undefined)).toBe('');
      expect(pickSnapshotLiveId()).toBe('');
    });

    it('文字列 / 数値 / 真偽値なら空文字', () => {
      expect(pickSnapshotLiveId('lv111')).toBe('');
      expect(pickSnapshotLiveId('')).toBe('');
      expect(pickSnapshotLiveId(123)).toBe('');
      expect(pickSnapshotLiveId(0)).toBe('');
      expect(pickSnapshotLiveId(true)).toBe('');
      expect(pickSnapshotLiveId(false)).toBe('');
    });

    it('配列なら（lives プロパティが無ければ）空文字', () => {
      expect(pickSnapshotLiveId([])).toBe('');
      expect(pickSnapshotLiveId([{ liveId: 'lv111' }])).toBe('');
    });
  });

  describe('lv 形式の境界値', () => {
    it('1桁は有効、15桁は有効、16桁は無効', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv1' }] })).toBe('lv1');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv123456789012345' }] })).toBe(
        'lv123456789012345',
      );
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv1234567890123456' }] })).toBe('');
    });

    it('先行ゼロを含む15桁は有効', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv000000000000001' }] })).toBe(
        'lv000000000000001',
      );
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv0' }] })).toBe('lv0');
    });

    it('数字が無い lv のみ、数字以外の混入は無効', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lvabc' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv123abc' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv12a3' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: '123' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'xlv123' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv123x' }] })).toBe('');
    });

    it('内部の空白や記号があると無効', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv 123' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'l v123' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv-123' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv_123' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv123.0' }] })).toBe('');
    });

    it('全角文字は無効', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'ｌｖ１２３' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'LV１２３' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv１２３' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'ｌｖ123' }] })).toBe('');
    });

    it('絵文字を含むと無効', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv123😀' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: '😀lv123' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv12😀3' }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: '😀' }] })).toBe('');
    });

    it('巨大な値は無効（16桁超・非常に長い文字列）', () => {
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv' + '1'.repeat(100) }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'lv' + '1'.repeat(10000) }] })).toBe('');
      expect(pickSnapshotLiveId({ lives: [{ liveId: 'a'.repeat(10000) }] })).toBe('');
    });
  });
});

describe('pickLiveForCard', () => {
  it('lives が配列でない・空なら null', () => {
    expect(pickLiveForCard(null)).toBeNull();
    expect(pickLiveForCard(undefined)).toBeNull();
    expect(pickLiveForCard()).toBeNull();
    expect(pickLiveForCard('lv111')).toBeNull();
    expect(pickLiveForCard(123)).toBeNull();
    expect(pickLiveForCard(true)).toBeNull();
    expect(pickLiveForCard({})).toBeNull();
    expect(pickLiveForCard({ lives: [] })).toBeNull();
    expect(pickLiveForCard({ lives: 'lv111' })).toBeNull();
    expect(pickLiveForCard({ lives: null })).toBeNull();
    expect(pickLiveForCard({ lives: undefined })).toBeNull();
    expect(pickLiveForCard({ lives: { 0: { liveId: 'lv111' }, length: 1 } })).toBeNull();
  });

  it('鏡が無ければ lives[0] をその参照のまま返す', () => {
    const first = { liveId: 'lv111', title: 'synthetic-a' };
    const second = { liveId: 'lv222', title: 'synthetic-b' };
    expect(pickLiveForCard({ lives: [first, second] })).toBe(first);
  });

  it('鏡の lv と liveId が一致する要素をその参照のまま返す', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: 'lv222' };
    const blob = {
      northStarMirror: { liveId: 'lv222' },
      lives: [first, second],
    };
    expect(pickLiveForCard(blob)).toBe(second);
  });

  it('一致判定は正規化して行う（大文字・前後空白の違いを吸収）', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: ' LV222 ' };
    const blob = {
      laneMirror: { liveId: 'LV222' },
      lives: [first, second],
    };
    expect(pickLiveForCard(blob)).toBe(second);
  });

  it('liveId で一致しなくても lv フィールドで一致すればその要素を返す', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: 'invalid', lv: 'lv333' };
    const blob = {
      statCardsMirror: { liveId: 'lv333' },
      lives: [first, second],
    };
    expect(pickLiveForCard(blob)).toBe(second);
  });

  it('lives 側の lv フィールドも正規化して照合する', () => {
    const first = { liveId: 'lv111' };
    const second = { lv: ' LV333 ' };
    const blob = {
      statCardsMirror: { liveId: 'lv333' },
      lives: [first, second],
    };
    expect(pickLiveForCard(blob)).toBe(second);
  });

  it('鏡の優先順位どおり northStar の対象を選ぶ', () => {
    const a = { liveId: 'lv111' };
    const b = { liveId: 'lv222' };
    const c = { liveId: 'lv333' };
    const blob = {
      northStarMirror: { liveId: 'lv333' },
      laneMirror: { liveId: 'lv222' },
      lives: [a, b, c],
    };
    expect(pickLiveForCard(blob)).toBe(c);
  });

  it('無効な鏡は飛ばし、次の鏡の対象を選ぶ', () => {
    const a = { liveId: 'lv111' };
    const b = { liveId: 'lv222' };
    const blob = {
      northStarMirror: { liveId: 'lvabc' },
      laneMirror: { liveId: 'lv222' },
      lives: [a, b],
    };
    expect(pickLiveForCard(blob)).toBe(b);
  });

  it('鏡が lives[0] 自身を指していれば lives[0] を返す', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: 'lv222' };
    expect(
      pickLiveForCard({ northStarMirror: { liveId: 'lv111' }, lives: [first, second] }),
    ).toBe(first);
  });

  it('複数が一致する場合は最初に見つかった要素を返す', () => {
    const first = { lv: 'lv555' };
    const second = { liveId: 'lv555' };
    const blob = {
      northStarMirror: { liveId: 'lv555' },
      lives: [first, second],
    };
    expect(pickLiveForCard(blob)).toBe(first);
  });

  it('鏡の対象が lives に無ければ lives[0] にフォールバックする', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: 'lv222' };
    const blob = {
      northStarMirror: { liveId: 'lv999' },
      lives: [first, second],
    };
    expect(pickLiveForCard(blob)).toBe(first);
  });

  it('鏡が全て無効で lives[0].liveId が有効なら lives[0] を返す', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: 'lv222' };
    const blob = {
      northStarMirror: { liveId: 'not-a-lv' },
      lives: [first, second],
    };
    expect(pickLiveForCard(blob)).toBe(first);
  });

  it('lives[0] の lv だけが有効な場合も lives[0] を返す（自分自身に一致）', () => {
    const first = { lv: 'lv111' };
    const second = { liveId: 'lv222' };
    expect(pickLiveForCard({ lives: [first, second] })).toBe(first);
  });

  it('lives の途中に null / undefined があっても一致検索は続く', () => {
    const target = { liveId: 'lv222' };
    const blob = {
      northStarMirror: { liveId: 'lv222' },
      lives: [null, undefined, target],
    };
    expect(pickLiveForCard(blob)).toBe(target);
  });

  it('lives[0] が null で鏡にも一致が無ければ null', () => {
    expect(pickLiveForCard({ lives: [null] })).toBeNull();
    expect(pickLiveForCard({ lives: [null, { liveId: 'lv222' }] })).toBeNull();
    expect(
      pickLiveForCard({
        northStarMirror: { liveId: 'lv999' },
        lives: [null, { liveId: 'lv222' }],
      }),
    ).toBeNull();
  });

  it('lives[0] が null でも鏡に一致する要素があればそれを返す', () => {
    const target = { liveId: 'lv222' };
    const blob = {
      northStarMirror: { liveId: 'lv222' },
      lives: [null, target],
    };
    expect(pickLiveForCard(blob)).toBe(target);
  });

  it('lives[0] が falsy な値（0 / 空文字 / false）で一致が無ければ null', () => {
    expect(pickLiveForCard({ lives: [0] })).toBeNull();
    expect(pickLiveForCard({ lives: [''] })).toBeNull();
    expect(pickLiveForCard({ lives: [false] })).toBeNull();
    expect(pickLiveForCard({ lives: [undefined] })).toBeNull();
  });

  it('全角・絵文字の lv は一致扱いにならず lives[0] にフォールバックする', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: 'lv１２３' };
    const blob = {
      northStarMirror: { liveId: 'lv１２３' },
      lives: [first, second],
    };
    expect(pickLiveForCard(blob)).toBe(first);

    const third = { liveId: 'lv123😀' };
    expect(
      pickLiveForCard({
        northStarMirror: { liveId: 'lv123😀' },
        lives: [first, third],
      }),
    ).toBe(first);
  });

  it('16桁の lv は一致扱いにならない', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: 'lv1234567890123456' };
    expect(
      pickLiveForCard({
        northStarMirror: { liveId: 'lv1234567890123456' },
        lives: [first, second],
      }),
    ).toBe(first);
  });

  it('15桁の lv は一致する', () => {
    const first = { liveId: 'lv111' };
    const second = { liveId: 'lv123456789012345' };
    expect(
      pickLiveForCard({
        northStarMirror: { liveId: 'lv123456789012345' },
        lives: [first, second],
      }),
    ).toBe(second);
  });
});

describe('isLiveSwitched', () => {
  it('両方有効で異なれば true', () => {
    expect(isLiveSwitched('lv111', 'lv222')).toBe(true);
    expect(isLiveSwitched('lv1', 'lv2')).toBe(true);
    expect(isLiveSwitched('lv123456789012345', 'lv123456789012344')).toBe(true);
  });

  it('同じ lv なら false', () => {
    expect(isLiveSwitched('lv111', 'lv111')).toBe(false);
    expect(isLiveSwitched('lv1', 'lv1')).toBe(false);
  });

  it('大文字小文字だけの違いは false', () => {
    expect(isLiveSwitched('LV111', 'lv111')).toBe(false);
    expect(isLiveSwitched('Lv111', 'lV111')).toBe(false);
  });

  it('前後空白だけの違いは false', () => {
    expect(isLiveSwitched(' lv111 ', 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', '\t lv111 \n')).toBe(false);
    expect(isLiveSwitched(' LV111 ', 'lv111')).toBe(false);
  });

  it('正規化後に異なれば true（空白・大文字があっても）', () => {
    expect(isLiveSwitched(' LV111 ', 'lv222')).toBe(true);
    expect(isLiveSwitched('lv111', ' LV222 ')).toBe(true);
  });

  it('片方が空・null・undefined なら false', () => {
    expect(isLiveSwitched('', 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', '')).toBe(false);
    expect(isLiveSwitched('', '')).toBe(false);
    expect(isLiveSwitched('   ', 'lv111')).toBe(false);
    expect(isLiveSwitched(null, 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', null)).toBe(false);
    expect(isLiveSwitched(null, null)).toBe(false);
    expect(isLiveSwitched(undefined, 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', undefined)).toBe(false);
    expect(isLiveSwitched(undefined, undefined)).toBe(false);
    expect(isLiveSwitched()).toBe(false);
  });

  it('片方または両方が形式不正なら false（異なっていても）', () => {
    expect(isLiveSwitched('lvabc', 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', 'lvabc')).toBe(false);
    expect(isLiveSwitched('lvabc', 'lvdef')).toBe(false);
    expect(isLiveSwitched('lv', 'lv111')).toBe(false);
    expect(isLiveSwitched('foo', 'bar')).toBe(false);
    expect(isLiveSwitched('123', '456')).toBe(false);
  });

  it('桁数の境界: 16桁が絡むと false、15桁同士の相違は true', () => {
    expect(isLiveSwitched('lv1234567890123456', 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', 'lv1234567890123456')).toBe(false);
    expect(isLiveSwitched('lv1234567890123456', 'lv1234567890123457')).toBe(false);
    expect(isLiveSwitched('lv123456789012345', 'lv111')).toBe(true);
  });

  it('数値・真偽値・オブジェクトは無効として false', () => {
    expect(isLiveSwitched(111, 222)).toBe(false);
    expect(isLiveSwitched(111, 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', 222)).toBe(false);
    expect(isLiveSwitched(true, 'lv111')).toBe(false);
    expect(isLiveSwitched({}, 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', {})).toBe(false);
  });

  it('全角文字・絵文字は無効として false', () => {
    expect(isLiveSwitched('ｌｖ１１１', 'lv222')).toBe(false);
    expect(isLiveSwitched('lv111', 'ｌｖ２２２')).toBe(false);
    expect(isLiveSwitched('lv１１１', 'lv222')).toBe(false);
    expect(isLiveSwitched('lv111😀', 'lv222')).toBe(false);
    expect(isLiveSwitched('lv111', '😀lv222')).toBe(false);
    expect(isLiveSwitched('😀', '🎉')).toBe(false);
  });

  it('内部空白や記号を含む値は無効として false', () => {
    expect(isLiveSwitched('lv 111', 'lv222')).toBe(false);
    expect(isLiveSwitched('lv111', 'lv-222')).toBe(false);
  });

  it('巨大な値は無効として false', () => {
    const huge = 'lv' + '1'.repeat(10000);
    expect(isLiveSwitched(huge, 'lv111')).toBe(false);
    expect(isLiveSwitched('lv111', huge)).toBe(false);
    expect(isLiveSwitched(huge, 'lv' + '2'.repeat(10000))).toBe(false);
    expect(isLiveSwitched('a'.repeat(10000), 'b'.repeat(10000))).toBe(false);
  });

  it('先行ゼロの有無は別の lv として扱う（文字列として比較）', () => {
    expect(isLiveSwitched('lv001', 'lv1')).toBe(true);
    expect(isLiveSwitched('lv001', ' LV001 ')).toBe(false);
  });
});