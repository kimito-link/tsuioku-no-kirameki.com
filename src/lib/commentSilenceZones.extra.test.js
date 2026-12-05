import { describe, it, expect } from 'vitest';
import { detectCommentSilenceZones } from './commentSilenceZones.js';

describe('detectCommentSilenceZones - 基本動作と例示', () => {
  it('例: 1000 と 61000 で既定しきい値ちょうどの 1 区間を返す（quality unknown）', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 'まえ' },
      { capturedAt: 61000, text: 'あと' },
      { capturedAt: 62000, text: 'つぎ' }
    ]);
    expect(result).toEqual([
      {
        startAt: 1000,
        endAt: 61000,
        durationMs: 60000,
        quality: 'unknown',
        afterCount: 0,
        beforeText: 'まえ',
        afterText: 'あと'
      }
    ]);
  });

  it('例: windowMs 10000 のとき afterCount 3 で neutral になる', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 61500, text: 'あと2' },
        { capturedAt: 70000, text: 'あと3' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result).toEqual([
      {
        startAt: 1000,
        endAt: 61000,
        durationMs: 60000,
        quality: 'neutral',
        afterCount: 3,
        beforeText: 'まえ',
        afterText: 'あと1'
      }
    ]);
  });

  it('沈黙がない場合は空配列を返す', () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: 1000, text: 'テスト1' },
        { capturedAt: 2000, text: 'テスト2' },
        { capturedAt: 3000, text: 'テスト3' }
      ])
    ).toEqual([]);
  });

  it('複数の沈黙区間を昇順にすべて返す', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 'a' },
      { capturedAt: 61000, text: 'b' },
      { capturedAt: 62000, text: 'c' },
      { capturedAt: 122000, text: 'd' },
      { capturedAt: 123000, text: 'e' }
    ]);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ startAt: 1000, endAt: 61000, durationMs: 60000 });
    expect(result[1]).toMatchObject({ startAt: 62000, endAt: 122000, durationMs: 60000 });
  });

  it('opts を省略すると既定（thresholdMs 60000 / quality unknown）になる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 'まえ' },
      { capturedAt: 60999, text: 'あと' }
    ]);
    expect(result).toEqual([]);
  });

  it('opts に undefined を渡すと既定として扱われる', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと' }
      ],
      undefined
    );
    expect(result).toHaveLength(1);
    expect(result[0].durationMs).toBe(60000);
  });

  it('opts に空オブジェクトを渡すと既定になる', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと' }
      ],
      {}
    );
    expect(result).toHaveLength(1);
    expect(result[0].quality).toBe('unknown');
    expect(result[0].afterCount).toBe(0);
  });

  it('opts に null を渡すと TypeError を投げる', () => {
    expect(() =>
      detectCommentSilenceZones(
        [
          { capturedAt: 1000, text: 'まえ' },
          { capturedAt: 61000, text: 'あと' }
        ],
        null
      )
    ).toThrow(TypeError);
  });
});

describe('detectCommentSilenceZones - comments の異常な入力', () => {
  it('comments が null の場合は空配列を返す', () => {
    expect(detectCommentSilenceZones(null)).toEqual([]);
  });

  it('comments が undefined の場合は空配列を返す', () => {
    expect(detectCommentSilenceZones(undefined)).toEqual([]);
  });

  it('comments が文字列の場合は空配列を返す', () => {
    expect(detectCommentSilenceZones('テスト文字列')).toEqual([]);
  });

  it('comments が空文字の場合は空配列を返す', () => {
    expect(detectCommentSilenceZones('')).toEqual([]);
  });

  it('comments が数値の場合は空配列を返す', () => {
    expect(detectCommentSilenceZones(12345)).toEqual([]);
  });

  it('comments が通常オブジェクトの場合は空配列を返す', () => {
    expect(detectCommentSilenceZones({ capturedAt: 1000, text: 'テスト' })).toEqual([]);
  });

  it('comments が空配列の場合は空配列を返す', () => {
    expect(detectCommentSilenceZones([])).toEqual([]);
  });

  it('有効なコメントが 1 件だけの場合は空配列を返す', () => {
    expect(detectCommentSilenceZones([{ capturedAt: 1000, text: 'テスト' }])).toEqual([]);
  });

  it('null / undefined / 文字列 / 数値の要素は捨てられる', () => {
    const result = detectCommentSilenceZones([
      null,
      undefined,
      'テスト文字列',
      999,
      true,
      { capturedAt: 1000, text: 'まえ' },
      { capturedAt: 61000, text: 'あと' }
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ startAt: 1000, endAt: 61000 });
  });

  it('capturedAt が 0 の要素は捨てられる', () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: 0, text: 'ゼロ' },
        { capturedAt: 1000, text: 'まえ' }
      ])
    ).toEqual([]);
  });

  it('capturedAt が負の要素は捨てられる', () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: -61000, text: 'マイナス' },
        { capturedAt: 1000, text: 'まえ' }
      ])
    ).toEqual([]);
  });

  it("capturedAt が文字列 '5' の要素は捨てられる", () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: '5', text: '文字列' },
        { capturedAt: 1000, text: 'まえ' }
      ])
    ).toEqual([]);
  });

  it('capturedAt が NaN の要素は捨てられる', () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: NaN, text: 'ナン' },
        { capturedAt: 1000, text: 'まえ' }
      ])
    ).toEqual([]);
  });

  it('capturedAt が Infinity / -Infinity の要素は捨てられる', () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: Infinity, text: '無限大' },
        { capturedAt: -Infinity, text: '負の無限大' },
        { capturedAt: 1000, text: 'まえ' }
      ])
    ).toEqual([]);
  });

  it('capturedAt が null / undefined / 欠落している要素は捨てられる', () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: null, text: 'ヌル' },
        { capturedAt: undefined, text: '未定義' },
        { text: '時刻なし' },
        {},
        { capturedAt: 1000, text: 'まえ' }
      ])
    ).toEqual([]);
  });

  it('capturedAt が真偽値の要素は捨てられる', () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: true, text: '真' },
        { capturedAt: 1000, text: 'まえ' }
      ])
    ).toEqual([]);
  });

  it('不正な要素を除外した残りで沈黙を判定する', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 0, text: '捨てる1' },
      { capturedAt: '61000', text: '捨てる2' },
      { capturedAt: NaN, text: '捨てる3' },
      null,
      { capturedAt: 1000, text: 'まえ' },
      { capturedAt: 61000, text: 'あと' }
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].beforeText).toBe('まえ');
    expect(result[0].afterText).toBe('あと');
  });
});

describe('detectCommentSilenceZones - ソートと入力の不変性', () => {
  it('capturedAt の昇順に並べ直してから判定する', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 62000, text: 'つぎ' },
      { capturedAt: 61000, text: 'あと' },
      { capturedAt: 1000, text: 'まえ' }
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      startAt: 1000,
      endAt: 61000,
      beforeText: 'まえ',
      afterText: 'あと'
    });
  });

  it('入力の配列は並べ替えない', () => {
    const input = [
      { capturedAt: 62000, text: 'つぎ' },
      { capturedAt: 1000, text: 'まえ' },
      { capturedAt: 61000, text: 'あと' }
    ];
    detectCommentSilenceZones(input);
    expect(input.map((c) => c.capturedAt)).toEqual([62000, 1000, 61000]);
  });

  it('capturedAt が同一の場合は gap 0 で区間にならない', () => {
    expect(
      detectCommentSilenceZones([
        { capturedAt: 1000, text: 'テスト1' },
        { capturedAt: 1000, text: 'テスト2' }
      ])
    ).toEqual([]);
  });

  it('同一時刻の後に大きな gap がある場合は 1 区間になる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 'テスト1' },
      { capturedAt: 1000, text: 'テスト2' },
      { capturedAt: 61000, text: 'あと' }
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ startAt: 1000, endAt: 61000, durationMs: 60000 });
  });
});

describe('detectCommentSilenceZones - thresholdMs の境界値', () => {
  it('gap がしきい値ちょうどの場合は区間に含まれる', () => {
    expect(
      detectCommentSilenceZones(
        [
          { capturedAt: 1000, text: 'まえ' },
          { capturedAt: 6000, text: 'あと' }
        ],
        { thresholdMs: 5000 }
      )
    ).toHaveLength(1);
  });

  it('gap がしきい値 - 1 の場合は区間にならない', () => {
    expect(
      detectCommentSilenceZones(
        [
          { capturedAt: 1000, text: 'まえ' },
          { capturedAt: 5999, text: 'あと' }
        ],
        { thresholdMs: 5000 }
      )
    ).toEqual([]);
  });

  it('gap がしきい値 + 1 の場合は区間になる', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 6001, text: 'あと' }
      ],
      { thresholdMs: 5000 }
    );
    expect(result).toHaveLength(1);
    expect(result[0].durationMs).toBe(5001);
  });

  it('カスタムしきい値 1ms では 1ms の gap も区間になる', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 1001, text: 'あと' }
      ],
      { thresholdMs: 1 }
    );
    expect(result).toHaveLength(1);
    expect(result[0].durationMs).toBe(1);
  });

  it.each([0, -1, -60000, NaN, '5000', null, undefined, true, {}])(
    'thresholdMs が正の数値でない場合 (%s) は既定 60000 が使われる',
    (thresholdMs) => {
      expect(
        detectCommentSilenceZones(
          [
            { capturedAt: 1000, text: 'まえ' },
            { capturedAt: 60999, text: 'あと' }
          ],
          { thresholdMs }
        )
      ).toEqual([]);
      expect(
        detectCommentSilenceZones(
          [
            { capturedAt: 1000, text: 'まえ' },
            { capturedAt: 61000, text: 'あと' }
          ],
          { thresholdMs }
        )
      ).toHaveLength(1);
    }
  );

  it('thresholdMs が Infinity の場合はどの gap も区間にならない', () => {
    expect(
      detectCommentSilenceZones(
        [
          { capturedAt: 1000, text: 'まえ' },
          { capturedAt: 999999, text: 'あと' }
        ],
        { thresholdMs: Infinity }
      )
    ).toEqual([]);
  });

  it('thresholdMs が巨大な値の場合はその値未満の gap は区間にならない', () => {
    expect(
      detectCommentSilenceZones(
        [
          { capturedAt: 1000, text: 'まえ' },
          { capturedAt: 61000, text: 'あと' }
        ],
        { thresholdMs: Number.MAX_SAFE_INTEGER }
      )
    ).toEqual([]);
  });
});

describe('detectCommentSilenceZones - quality / windowMs', () => {
  const base = [
    { capturedAt: 1000, text: 'まえ' },
    { capturedAt: 61000, text: 'あと' }
  ];

  it('windowMs が無い場合は quality unknown で afterCount 0', () => {
    const result = detectCommentSilenceZones(base, { quality: {} });
    expect(result[0].quality).toBe('unknown');
    expect(result[0].afterCount).toBe(0);
  });

  it('quality 自体が無い場合は quality unknown で afterCount 0', () => {
    const result = detectCommentSilenceZones(base, {});
    expect(result[0].quality).toBe('unknown');
    expect(result[0].afterCount).toBe(0);
  });

  it('quality が null の場合は quality unknown で afterCount 0', () => {
    const result = detectCommentSilenceZones(base, { quality: null });
    expect(result[0].quality).toBe('unknown');
    expect(result[0].afterCount).toBe(0);
  });

  it.each([0, -1000, NaN, '10000', null, undefined, true])(
    'windowMs が正の数値でない場合 (%s) は quality unknown で afterCount 0',
    (windowMs) => {
      const result = detectCommentSilenceZones(base, { quality: { windowMs } });
      expect(result[0].quality).toBe('unknown');
      expect(result[0].afterCount).toBe(0);
    }
  );

  it('沈黙明け 1 件のみ（自身のみ）の場合は departed で afterCount 1', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと' },
        { capturedAt: 100000, text: '範囲外' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result[0].quality).toBe('departed');
    expect(result[0].afterCount).toBe(1);
  });

  it('afterCount 2 の場合は neutral', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 62000, text: 'あと2' },
        { capturedAt: 100000, text: '範囲外' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result[0].quality).toBe('neutral');
    expect(result[0].afterCount).toBe(2);
  });

  it('afterCount 4 の場合は neutral', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 62000, text: 'あと2' },
        { capturedAt: 63000, text: 'あと3' },
        { capturedAt: 64000, text: 'あと4' },
        { capturedAt: 100000, text: '範囲外' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result[0].quality).toBe('neutral');
    expect(result[0].afterCount).toBe(4);
  });

  it('afterCount 5 の場合は engaged', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 62000, text: 'あと2' },
        { capturedAt: 63000, text: 'あと3' },
        { capturedAt: 64000, text: 'あと4' },
        { capturedAt: 65000, text: 'あと5' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result[0].quality).toBe('engaged');
    expect(result[0].afterCount).toBe(5);
  });

  it('afterCount 6 の場合も engaged', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 61500, text: 'あと2' },
        { capturedAt: 62000, text: 'あと3' },
        { capturedAt: 62500, text: 'あと4' },
        { capturedAt: 63000, text: 'あと5' },
        { capturedAt: 63500, text: 'あと6' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result[0].quality).toBe('engaged');
    expect(result[0].afterCount).toBe(6);
  });

  it('windowMs の境目ちょうど（endAt + windowMs）のコメントは数えられる', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 71000, text: '境目' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result[0].afterCount).toBe(2);
    expect(result[0].quality).toBe('neutral');
  });

  it('windowMs の境目 + 1 のコメントは数えられない', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 71001, text: '範囲外' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result[0].afterCount).toBe(1);
    expect(result[0].quality).toBe('departed');
  });

  it('windowMs が Infinity の場合は残りすべてが数えられる', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 200000, text: 'あと2' },
        { capturedAt: 300000, text: 'あと3' }
      ],
      { quality: { windowMs: Infinity } }
    );
    expect(result[0].afterCount).toBe(3);
    expect(result[0].quality).toBe('neutral');
  });

  it('複数の区間では区間ごとに afterCount が独立して数えられる', () => {
    const result = detectCommentSilenceZones(
      [
        { capturedAt: 1000, text: 'まえ1' },
        { capturedAt: 61000, text: 'あと1' },
        { capturedAt: 62000, text: '中間' },
        { capturedAt: 122000, text: 'あと2-1' },
        { capturedAt: 123000, text: 'あと2-2' },
        { capturedAt: 124000, text: 'あと2-3' },
        { capturedAt: 125000, text: 'あと2-4' },
        { capturedAt: 126000, text: 'あと2-5' }
      ],
      { quality: { windowMs: 10000 } }
    );
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ afterCount: 2, quality: 'neutral' });
    expect(result[1]).toMatchObject({ afterCount: 5, quality: 'engaged' });
  });
});

describe('detectCommentSilenceZones - beforeText / afterText', () => {
  it('text が欠落している場合は空文字になる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000 },
      { capturedAt: 61000 }
    ]);
    expect(result[0].beforeText).toBe('');
    expect(result[0].afterText).toBe('');
  });

  it('text が null / undefined の場合は空文字になる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: null },
      { capturedAt: 61000, text: undefined }
    ]);
    expect(result[0].beforeText).toBe('');
    expect(result[0].afterText).toBe('');
  });

  it('text が空文字の場合は空文字になる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: '' },
      { capturedAt: 61000, text: '' }
    ]);
    expect(result[0].beforeText).toBe('');
    expect(result[0].afterText).toBe('');
  });

  it('text が数値の場合は String 化される', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 12345 },
      { capturedAt: 61000, text: 67890 }
    ]);
    expect(result[0].beforeText).toBe('12345');
    expect(result[0].afterText).toBe('67890');
  });

  it('text が 0 や false の場合は空文字になる（falsy のため）', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 0 },
      { capturedAt: 61000, text: false }
    ]);
    expect(result[0].beforeText).toBe('');
    expect(result[0].afterText).toBe('');
  });

  it('text は先頭 60 文字で切り取られる', () => {
    const longText = 'a'.repeat(100);
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: longText },
      { capturedAt: 61000, text: longText }
    ]);
    expect(result[0].beforeText).toBe('a'.repeat(60));
    expect(result[0].afterText).toBe('a'.repeat(60));
    expect(result[0].beforeText).toHaveLength(60);
  });

  it('text がちょうど 60 文字の場合はそのまま返る', () => {
    const text60 = 'b'.repeat(60);
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: text60 },
      { capturedAt: 61000, text: text60 }
    ]);
    expect(result[0].beforeText).toBe(text60);
  });

  it('text が 61 文字の場合は 60 文字に切り取られる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 'c'.repeat(61) },
      { capturedAt: 61000, text: 'd'.repeat(61) }
    ]);
    expect(result[0].beforeText).toBe('c'.repeat(60));
    expect(result[0].afterText).toBe('d'.repeat(60));
  });

  it('全角文字の text はそのまま返り、61 文字以上は 60 文字に切り取られる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 'あいうえお全角テスト' },
      { capturedAt: 61000, text: 'あ'.repeat(61) }
    ]);
    expect(result[0].beforeText).toBe('あいうえお全角テスト');
    expect(result[0].afterText).toBe('あ'.repeat(60));
  });

  it('全角スペースや全角記号を含む text はそのまま返る', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: '　テスト！？＠＃' },
      { capturedAt: 61000, text: '　つぎ＠テスト' }
    ]);
    expect(result[0].beforeText).toBe('　テスト！？＠＃');
    expect(result[0].afterText).toBe('　つぎ＠テスト');
  });

  it('絵文字を含む text はそのまま返る', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: 'テスト😀🎉' },
      { capturedAt: 61000, text: 'あと😀✨テスト' }
    ]);
    expect(result[0].beforeText).toBe('テスト😀🎉');
    expect(result[0].afterText).toBe('あと😀✨テスト');
  });

  it('絵文字の切り取りは UTF-16 コードユニット単位で 60 になる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: '😀'.repeat(31) },
      { capturedAt: 61000, text: 'テスト' }
    ]);
    expect(result[0].beforeText).toBe('😀'.repeat(30));
    expect(result[0].beforeText).toHaveLength(60);
  });

  it('巨大な text でも先頭 60 文字だけが返る', () => {
    const huge = 'x'.repeat(10000);
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: huge },
      { capturedAt: 61000, text: huge }
    ]);
    expect(result[0].beforeText).toHaveLength(60);
    expect(result[0].beforeText).toBe('x'.repeat(60));
  });

  it('改行やタブを含む text はそのまま返る', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1000, text: '1行目\n2行目\tタブ' },
      { capturedAt: 61000, text: 'あと\r\nテスト' }
    ]);
    expect(result[0].beforeText).toBe('1行目\n2行目\tタブ');
    expect(result[0].afterText).toBe('あと\r\nテスト');
  });
});

describe('detectCommentSilenceZones - 巨大な値', () => {
  it('巨大な capturedAt でも gap を正しく計算する', () => {
    const start = Number.MAX_SAFE_INTEGER - 60000;
    const result = detectCommentSilenceZones([
      { capturedAt: start, text: 'まえ' },
      { capturedAt: Number.MAX_SAFE_INTEGER, text: 'あと' }
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      startAt: start,
      endAt: Number.MAX_SAFE_INTEGER,
      durationMs: 60000
    });
  });

  it('小さな正の capturedAt（1）からでも判定できる', () => {
    const result = detectCommentSilenceZones([
      { capturedAt: 1, text: 'まえ' },
      { capturedAt: 60001, text: 'あと' }
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].durationMs).toBe(60000);
  });

  it('大量のコメントの中から沈黙区間だけを返す', () => {
    const comments = [];
    for (let i = 0; i < 1000; i++) {
      comments.push({ capturedAt: 1000 + i * 1000, text: `テスト${i}` });
    }
    comments.push({ capturedAt: 1000 + 1000 * 1000 + 60000, text: 'あと' });
    const result = detectCommentSilenceZones(comments);
    expect(result).toHaveLength(1);
    expect(result[0].durationMs).toBe(61000);
    expect(result[0].afterText).toBe('あと');
  });
});