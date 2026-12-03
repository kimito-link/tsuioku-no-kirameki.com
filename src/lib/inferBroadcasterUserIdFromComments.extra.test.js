import { describe, it, expect } from 'vitest';
import {
  inferBroadcasterUserIdDetailed,
  inferBroadcasterUserIdFromComments,
} from './inferBroadcasterUserIdFromComments.js';

describe('inferBroadcasterUserIdDetailed - explicit broadcasterUserId', () => {
  it('5桁の数字なら explicit で採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '12345' }),
    ).toEqual({ uid: '12345', source: 'explicit', candidateCount: 1 });
  });

  it('14桁の数字なら explicit で採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '12345678901234' }),
    ).toEqual({ uid: '12345678901234', source: 'explicit', candidateCount: 1 });
  });

  it('前後空白込みでも5桁の数字なら explicit で採用し空白は除去する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '  12345  ' }),
    ).toEqual({ uid: '12345', source: 'explicit', candidateCount: 1 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '\t\n 98765 \r\n' }),
    ).toEqual({ uid: '98765', source: 'explicit', candidateCount: 1 });
  });

  it('先行ゼロを含む5桁はそのまま採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '00123' }),
    ).toEqual({ uid: '00123', source: 'explicit', candidateCount: 1 });
  });

  it('数値型の5桁は文字列化されて explicit で採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: 12345 }),
    ).toEqual({ uid: '12345', source: 'explicit', candidateCount: 1 });
  });

  it('4桁は不採用で次へ進み、他に根拠がなければ none になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '1234' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('15桁は不採用で次へ進み、他に根拠がなければ none になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '123456789012345' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('英字入りは不採用になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '1234a' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: 'abcde' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '12345a' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('数字の途中に空白がある場合は不採用になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '123 45' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '12 345' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('全角数字は不採用になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '１２３４５' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('空文字・null・undefined・空白のみは不採用になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: null }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: undefined }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '     ' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '　' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('巨大な数字文字列は不採用になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '1'.repeat(100) }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterUserId: '9'.repeat(10000) }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('explicit が無効でも pageUrl が有効なら pageUrl へ進む', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterUserId: '1234',
        broadcasterPageUrl: 'https://example.invalid/user/54321',
      }),
    ).toEqual({ uid: '54321', source: 'pageUrl', candidateCount: 1 });
  });

  it('explicit が有効なら pageUrl や inferred より優先される', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '99999', nickname: '作り物配信者' }],
        {
          broadcasterUserId: '11111',
          broadcasterPageUrl: 'https://example.invalid/user/22222',
          broadcasterName: '作り物配信者',
        },
      ),
    ).toEqual({ uid: '11111', source: 'explicit', candidateCount: 1 });
  });
});

describe('inferBroadcasterUserIdDetailed - broadcasterPageUrl', () => {
  it('/user/<5桁> が末尾なら pageUrl で採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/12345',
      }),
    ).toEqual({ uid: '12345', source: 'pageUrl', candidateCount: 1 });
  });

  it('/user/<14桁> が末尾なら pageUrl で採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/12345678901234',
      }),
    ).toEqual({ uid: '12345678901234', source: 'pageUrl', candidateCount: 1 });
  });

  it('/user/<数字> の直後が / なら採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/12345/',
      }),
    ).toEqual({ uid: '12345', source: 'pageUrl', candidateCount: 1 });
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/12345/videos',
      }),
    ).toEqual({ uid: '12345', source: 'pageUrl', candidateCount: 1 });
  });

  it('/user/<数字> の直後が ? なら採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/12345?tab=live',
      }),
    ).toEqual({ uid: '12345', source: 'pageUrl', candidateCount: 1 });
  });

  it('/user/<数字> の直後が # なら採用する', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/12345#profile',
      }),
    ).toEqual({ uid: '12345', source: 'pageUrl', candidateCount: 1 });
  });

  it('URL の前後空白は除去されてから判定される', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: '  https://example.invalid/user/24680  ',
      }),
    ).toEqual({ uid: '24680', source: 'pageUrl', candidateCount: 1 });
  });

  it('/user/1234 は桁数不足で取れない', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/1234',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/1234/',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('15桁の数字は取れない', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/123456789012345',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/123456789012345/',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('数字の直後が英字の場合は取れない', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/12345abc',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/12345-extra',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('/user/ を含まない・空・null・undefined・数値では取れない', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/channel/12345',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterPageUrl: '' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterPageUrl: null }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterPageUrl: undefined }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterPageUrl: 12345 }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('全角数字の /user/ は取れない', () => {
    expect(
      inferBroadcasterUserIdDetailed([], {
        broadcasterPageUrl: 'https://example.invalid/user/１２３４５',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('pageUrl が有効なら inferred より優先される', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '99999', nickname: '作り物配信者' }],
        {
          broadcasterPageUrl: 'https://example.invalid/user/22222',
          broadcasterName: '作り物配信者',
        },
      ),
    ).toEqual({ uid: '22222', source: 'pageUrl', candidateCount: 1 });
  });

  it('pageUrl が無効なら inferred へ進む', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '99999', nickname: '作り物配信者' }],
        {
          broadcasterPageUrl: 'https://example.invalid/user/1234',
          broadcasterName: '作り物配信者',
        },
      ),
    ).toEqual({ uid: '99999', source: 'inferred', candidateCount: 1 });
  });
});

describe('inferBroadcasterUserIdDetailed - inferred の前提条件', () => {
  it('broadcasterName が空なら entries があっても none になる', () => {
    const entries = [{ userId: '12345', nickname: '作り物配信者' }];
    expect(inferBroadcasterUserIdDetailed(entries, { broadcasterName: '' })).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed(entries, { broadcasterName: '   ' })).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed(entries, { broadcasterName: '　' })).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed(entries, { broadcasterName: null })).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(
      inferBroadcasterUserIdDetailed(entries, { broadcasterName: undefined }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(inferBroadcasterUserIdDetailed(entries, {})).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
  });

  it('entries が配列でない場合は none になる', () => {
    const snapshot = { broadcasterName: '作り物配信者' };
    expect(inferBroadcasterUserIdDetailed(null, snapshot)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed(undefined, snapshot)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed('12345', snapshot)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed(12345, snapshot)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(
      inferBroadcasterUserIdDetailed(
        { userId: '12345', nickname: '作り物配信者' },
        snapshot,
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
    expect(inferBroadcasterUserIdDetailed({}, snapshot)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
  });

  it('entries が空配列なら none になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([], { broadcasterName: '作り物配信者' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('snapshot が null / undefined でも投げず none になる', () => {
    const entries = [{ userId: '12345', nickname: '作り物配信者' }];
    expect(() => inferBroadcasterUserIdDetailed(entries, null)).not.toThrow();
    expect(inferBroadcasterUserIdDetailed(entries, null)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(() => inferBroadcasterUserIdDetailed(entries, undefined)).not.toThrow();
    expect(inferBroadcasterUserIdDetailed(entries, undefined)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed(null, null)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed(undefined, undefined)).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
    expect(inferBroadcasterUserIdDetailed([], {})).toEqual({
      uid: '',
      source: 'none',
      candidateCount: 0,
    });
  });
});

describe('inferBroadcasterUserIdDetailed - inferred の一致判定', () => {
  it('nickname が broadcasterName と一致し uid が1種類だけなら inferred になる', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '作り物配信者' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('同じ uid が何回出ても candidateCount は 1 のままである', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '12345', nickname: '作り物配信者' },
          { userId: '12345', nickname: '作り物配信者' },
          { userId: '12345', nickname: '作り物配信者' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('一致した uid が2種類なら uid は空で candidateCount は 2 になる', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '12345', nickname: '作り物配信者' },
          { userId: '54321', nickname: '作り物配信者' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 2 });
  });

  it('一致した uid が3種類なら candidateCount は 3 になる', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '11111', nickname: '作り物配信者' },
          { userId: '22222', nickname: '作り物配信者' },
          { userId: '11111', nickname: '作り物配信者' },
          { userId: '33333', nickname: '作り物配信者' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 3 });
  });

  it('nickname が一致しない場合は候補にならない', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '12345', nickname: '作り物視聴者' },
          { userId: '54321', nickname: '別の作り物' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('nickname の部分一致や前方一致だけでは候補にならない', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '12345', nickname: '作り物配信者さん' },
          { userId: '54321', nickname: '作り物配信' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('uid が5桁・14桁のときだけ候補になり、4桁・15桁・英字入りは除外される', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '1234', nickname: '作り物配信者' },
          { userId: '123456789012345', nickname: '作り物配信者' },
          { userId: '1234a', nickname: '作り物配信者' },
          { userId: '12345', nickname: '作り物配信者' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345678901234', nickname: '作り物配信者' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '12345678901234', source: 'inferred', candidateCount: 1 });
  });

  it('entry の uid が数値型でも文字列化されて候補になる', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: 12345, nickname: '作り物配信者' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('entry の uid の前後空白は除去されてから判定される', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '  12345  ', nickname: '作り物配信者' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('entry の uid が全角数字・空・null・undefined の場合は候補にならない', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '１２３４５', nickname: '作り物配信者' },
          { userId: '', nickname: '作り物配信者' },
          { userId: null, nickname: '作り物配信者' },
          { userId: undefined, nickname: '作り物配信者' },
          { nickname: '作り物配信者' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('nickname が null・undefined・数値の場合は通常は一致しない', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '12345', nickname: null },
          { userId: '54321', nickname: undefined },
          { userId: '11111' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('entries に null・undefined・数値・文字列・真偽値が混ざっても投げない', () => {
    const entries = [
      null,
      undefined,
      0,
      12345,
      '作り物配信者',
      true,
      false,
      {},
      [],
      { userId: '12345', nickname: '作り物配信者' },
    ];
    expect(() =>
      inferBroadcasterUserIdDetailed(entries, { broadcasterName: '作り物配信者' }),
    ).not.toThrow();
    expect(
      inferBroadcasterUserIdDetailed(entries, { broadcasterName: '作り物配信者' }),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('entries が壊れた要素だけなら投げず none になる', () => {
    expect(
      inferBroadcasterUserIdDetailed([null, undefined, 42, 'x', {}], {
        broadcasterName: '作り物配信者',
      }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });
});

describe('inferBroadcasterUserIdDetailed - 名前の空白正規化・全角・絵文字', () => {
  it('broadcasterName と nickname の前後空白は削られて比較される', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '  作り物配信者  ' }],
        { broadcasterName: '  作り物配信者  ' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('連続する半角空白は1つに畳まれて比較される', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '作り物   配信者' }],
        { broadcasterName: '作り物 配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('タブや改行を含む空白の連続も1つに畳まれて比較される', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '作り物\t\n配信者' }],
        { broadcasterName: '作り物 配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('全角空白は \\s に含まれるため半角空白1つと等しく扱われる', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '作り物　配信者' }],
        { broadcasterName: '作り物 配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '作り物 配信者' }],
        { broadcasterName: '作り物　　配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '　作り物配信者　' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('空白の有無が異なる名前は一致しない', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '作り物 配信者' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('全角文字を含む名前はそのまま完全一致すれば候補になる', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: 'サクラ　タロウ' }],
        { broadcasterName: 'サクラ タロウ' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: 'ＡＢＣ配信者' }],
        { broadcasterName: 'ＡＢＣ配信者' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('全角と半角が異なる名前は一致しない', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: 'ABC配信者' }],
        { broadcasterName: 'ＡＢＣ配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('絵文字を含む名前はそのまま完全一致すれば候補になる', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '作り物😀配信者✨' }],
        { broadcasterName: '作り物😀配信者✨' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('絵文字が1つでも異なる名前は一致しない', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [
          { userId: '12345', nickname: '作り物😀配信者' },
          { userId: '54321', nickname: '作り物配信者' },
        ],
        { broadcasterName: '作り物😃配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('絵文字だけの名前でも一致すれば候補になる', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '13579', nickname: '😀✨' }],
        { broadcasterName: '😀✨' },
      ),
    ).toEqual({ uid: '13579', source: 'inferred', candidateCount: 1 });
  });

  it('broadcasterName が数値型の場合は文字列化されて比較される', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: '12345' }],
        { broadcasterName: 12345 },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: 12345 }],
        { broadcasterName: '12345' },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });
});

describe('inferBroadcasterUserIdDetailed - 巨大な値', () => {
  it('巨大な broadcasterName と巨大な nickname が一致すれば候補になる', () => {
    const hugeName = 'あ'.repeat(10000);
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: hugeName }],
        { broadcasterName: hugeName },
      ),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('巨大な broadcasterName と1文字だけ異なる巨大な nickname は一致しない', () => {
    const hugeName = 'あ'.repeat(10000);
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '12345', nickname: `${'あ'.repeat(9999)}い` }],
        { broadcasterName: hugeName },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('巨大な uid 文字列は候補にならない', () => {
    expect(
      inferBroadcasterUserIdDetailed(
        [{ userId: '1'.repeat(1000), nickname: '作り物配信者' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toEqual({ uid: '', source: 'none', candidateCount: 0 });
  });

  it('大量の entries の中から1種類だけ一致すれば inferred になる', () => {
    const entries = Array.from({ length: 1000 }, (_, i) => ({
      userId: '12345',
      nickname: i === 999 ? '作り物配信者' : `作り物視聴者${i}`,
    }));
    expect(
      inferBroadcasterUserIdDetailed(entries, { broadcasterName: '作り物配信者' }),
    ).toEqual({ uid: '12345', source: 'inferred', candidateCount: 1 });
  });

  it('大量の entries で2種類一致すれば candidateCount は 2 になる', () => {
    const entries = [
      ...Array.from({ length: 500 }, () => ({
        userId: '11111',
        nickname: '作り物配信者',
      })),
      ...Array.from({ length: 500 }, () => ({
        userId: '22222',
        nickname: '作り物配信者',
      })),
    ];
    expect(
      inferBroadcasterUserIdDetailed(entries, { broadcasterName: '作り物配信者' }),
    ).toEqual({ uid: '', source: 'none', candidateCount: 2 });
  });
});

describe('inferBroadcasterUserIdFromComments', () => {
  it('explicit のとき Detailed の uid だけを返す', () => {
    expect(
      inferBroadcasterUserIdFromComments([], { broadcasterUserId: ' 12345 ' }),
    ).toBe('12345');
  });

  it('pageUrl のとき Detailed の uid だけを返す', () => {
    expect(
      inferBroadcasterUserIdFromComments([], {
        broadcasterPageUrl: 'https://example.invalid/user/54321/',
      }),
    ).toBe('54321');
  });

  it('inferred のとき Detailed の uid だけを返す', () => {
    expect(
      inferBroadcasterUserIdFromComments(
        [{ userId: '13579', nickname: '作り物配信者' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toBe('13579');
  });

  it('候補が複数種類あるときは空文字を返す', () => {
    expect(
      inferBroadcasterUserIdFromComments(
        [
          { userId: '11111', nickname: '作り物配信者' },
          { userId: '22222', nickname: '作り物配信者' },
        ],
        { broadcasterName: '作り物配信者' },
      ),
    ).toBe('');
  });

  it('候補がないときは空文字を返す', () => {
    expect(inferBroadcasterUserIdFromComments([], {})).toBe('');
    expect(
      inferBroadcasterUserIdFromComments(
        [{ userId: '12345', nickname: '作り物視聴者' }],
        { broadcasterName: '作り物配信者' },
      ),
    ).toBe('');
  });

  it('snapshot や entries が null / undefined でも投げず空文字を返す', () => {
    expect(() => inferBroadcasterUserIdFromComments(null, null)).not.toThrow();
    expect(inferBroadcasterUserIdFromComments(null, null)).toBe('');
    expect(inferBroadcasterUserIdFromComments(undefined, undefined)).toBe('');
    expect(
      inferBroadcasterUserIdFromComments([null, 42, { userId: 'x' }], null),
    ).toBe('');
  });

  it('Detailed と常に同じ uid を返す', () => {
    const cases = [
      [[], { broadcasterUserId: '12345' }],
      [[], { broadcasterPageUrl: 'https://example.invalid/user/12345?x=1' }],
      [
        [{ userId: '99999', nickname: '作り物😀配信者' }],
        { broadcasterName: '作り物😀配信者' },
      ],
      [
        [{ userId: '99999', nickname: '作り物配信者' }],
        { broadcasterName: '別の作り物' },
      ],
      [null, null],
      [[], {}],
    ];
    for (const [entries, snapshot] of cases) {
      expect(inferBroadcasterUserIdFromComments(entries, snapshot)).toBe(
        inferBroadcasterUserIdDetailed(entries, snapshot).uid,
      );
    }
  });
});