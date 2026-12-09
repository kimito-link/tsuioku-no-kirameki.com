import { describe, it, expect } from 'vitest';
import {
  BLACK_NOTICEABLE_MS,
  BLACK_LONG_MS,
  buildBlackCurtainRows,
  formatBlackCurtainLedger,
} from './blackCurtainLedger.js';

describe('定数', () => {
  it('BLACK_NOTICEABLE_MS は 400、BLACK_LONG_MS は 1500', () => {
    expect(BLACK_NOTICEABLE_MS).toBe(400);
    expect(BLACK_LONG_MS).toBe(1500);
  });
});

describe('buildBlackCurtainRows / 入力の扱い', () => {
  it('配列でなければ []', () => {
    expect(buildBlackCurtainRows(null)).toEqual([]);
    expect(buildBlackCurtainRows(undefined)).toEqual([]);
    expect(buildBlackCurtainRows()).toEqual([]);
    expect(buildBlackCurtainRows('')).toEqual([]);
    expect(buildBlackCurtainRows('あいうえお')).toEqual([]);
    expect(buildBlackCurtainRows('🚪')).toEqual([]);
    expect(buildBlackCurtainRows(0)).toEqual([]);
    expect(buildBlackCurtainRows(123)).toEqual([]);
    expect(buildBlackCurtainRows(true)).toEqual([]);
    expect(buildBlackCurtainRows({ id: 1000, docToFirstPaintMs: 10 })).toEqual([]);
  });

  it('空配列は []', () => {
    expect(buildBlackCurtainRows([])).toEqual([]);
  });

  it('null・object でない要素は捨てる', () => {
    expect(
      buildBlackCurtainRows([null, undefined, 0, 1, 'x', '', true, false, [{ id: 1 }]]),
    ).toEqual([]);
  });

  it('id が有限な数値でない要素は捨てる（文字列・全角・絵文字・NaN・Infinity）', () => {
    expect(
      buildBlackCurtainRows([
        { id: 'x' },
        { id: '1000' },
        { id: '' },
        { id: '　' },
        { id: '１０００' },
        { id: '🚪' },
        { id: null },
        { id: undefined },
        { id: NaN },
        { id: Infinity },
        { id: -Infinity },
        { id: true },
        { id: {} },
        { id: [] },
        {},
        { docToFirstPaintMs: 10 },
      ]),
    ).toEqual([]);
  });

  it('仕様の例どおりに変換・除外・降順ソートする', () => {
    const rows = buildBlackCurtainRows([
      { id: 1000, clickToFirstPaintMs: 500, clickToDocMs: 300 },
      { id: 3000.4, clickMissing: true, clickToFirstPaintMs: 999, docToFirstPaintMs: 2000, scriptAtMs: 1200 },
      { id: 2000, docToFirstPaintMs: 399.6 },
      { id: 'x' },
      { id: 4000 },
      null,
    ]);
    expect(rows).toEqual([
      { id: 4000, source: 'doc', blackMs: null, grade: 'unpainted', where: 'none', clickToDocMs: null, docToFirstPaintMs: null, scriptAtMs: null },
      { id: 3000, source: 'doc', blackMs: 2000, grade: 'long', where: 'before_script', clickToDocMs: null, docToFirstPaintMs: 2000, scriptAtMs: 1200 },
      { id: 2000, source: 'doc', blackMs: 400, grade: 'ok', where: 'none', clickToDocMs: null, docToFirstPaintMs: 399.6, scriptAtMs: null },
      { id: 1000, source: 'click', blackMs: 500, grade: 'noticeable', where: 'click_to_doc', clickToDocMs: 300, docToFirstPaintMs: null, scriptAtMs: null },
    ]);
  });

  it('id は Math.round し、結果は丸めた id の降順', () => {
    const rows = buildBlackCurtainRows([
      { id: 1000.4, docToFirstPaintMs: 10 },
      { id: 1000.5, docToFirstPaintMs: 10 },
      { id: 999.5, docToFirstPaintMs: 10 },
      { id: -1.5, docToFirstPaintMs: 10 },
    ]);
    // Math.round(-1.5) は -1
    expect(rows.map((r) => r.id)).toEqual([1001, 1000, 1000, -1]);
  });

  it('id が 0 や負でも有限なら残す', () => {
    expect(buildBlackCurtainRows([{ id: 0, docToFirstPaintMs: 10 }])).toHaveLength(1);
    expect(buildBlackCurtainRows([{ id: -500, docToFirstPaintMs: 10 }])[0].id).toBe(-500);
  });

  it('余分なフィールド（全角・絵文字を含む作り物の文字列）は無視する', () => {
    const rows = buildBlackCurtainRows([
      { id: 100, docToFirstPaintMs: 10, note: 'テスト用メモ🚪', label: 'ＡＢＣ１２３' },
    ]);
    expect(rows).toEqual([
      { id: 100, source: 'doc', blackMs: 10, grade: 'ok', where: 'none', clickToDocMs: null, docToFirstPaintMs: 10, scriptAtMs: null },
    ]);
  });

  it('入力配列・要素を変更しない', () => {
    const input = [{ id: 2000, docToFirstPaintMs: 500 }, { id: 1000, docToFirstPaintMs: 10 }];
    const snapshot = JSON.parse(JSON.stringify(input));
    buildBlackCurtainRows(input);
    expect(input).toEqual(snapshot);
  });
});

describe('buildBlackCurtainRows / source と blackMs の選択', () => {
  it('clickMissing !== true かつ clickToFirstPaintMs が数値なら click', () => {
    const [r] = buildBlackCurtainRows([
      { id: 1, clickToFirstPaintMs: 500, docToFirstPaintMs: 9999 },
    ]);
    expect(r.source).toBe('click');
    expect(r.blackMs).toBe(500);
  });

  it('clickMissing が true なら click 値があっても doc を使う', () => {
    const [r] = buildBlackCurtainRows([
      { id: 1, clickMissing: true, clickToFirstPaintMs: 500, docToFirstPaintMs: 200 },
    ]);
    expect(r.source).toBe('doc');
    expect(r.blackMs).toBe(200);
  });

  it('clickMissing が true 以外（false / 0 / 1 / 文字列 / null）なら click 判定のまま', () => {
    for (const v of [false, 0, 1, 'true', '', null, undefined]) {
      const [r] = buildBlackCurtainRows([
        { id: 1, clickMissing: v, clickToFirstPaintMs: 500, docToFirstPaintMs: 200 },
      ]);
      expect(r.source).toBe('click');
      expect(r.blackMs).toBe(500);
    }
  });

  it('clickToFirstPaintMs が数値でなければ doc に落ちる', () => {
    for (const v of [null, undefined, '500', '', NaN, Infinity, -Infinity, true, {}]) {
      const [r] = buildBlackCurtainRows([
        { id: 1, clickToFirstPaintMs: v, docToFirstPaintMs: 200 },
      ]);
      expect(r.source).toBe('doc');
      expect(r.blackMs).toBe(200);
    }
  });

  it('どちらの描画時間も無ければ blackMs は null で unpainted', () => {
    const [r] = buildBlackCurtainRows([{ id: 1 }]);
    expect(r).toMatchObject({ source: 'doc', blackMs: null, grade: 'unpainted' });
  });

  it('click 側が有効で doc が無くても click の値を使う', () => {
    const [r] = buildBlackCurtainRows([{ id: 1, clickToFirstPaintMs: 0 }]);
    expect(r).toMatchObject({ source: 'click', blackMs: 0, grade: 'ok' });
  });

  it('blackMs は丸めるが clickToDocMs / docToFirstPaintMs / scriptAtMs は生の数値を保持する', () => {
    const [r] = buildBlackCurtainRows([
      { id: 1, clickToFirstPaintMs: 500.6, clickToDocMs: 300.4, docToFirstPaintMs: 200.2, scriptAtMs: 100.9 },
    ]);
    expect(r.blackMs).toBe(501);
    expect(r.clickToDocMs).toBe(300.4);
    expect(r.docToFirstPaintMs).toBe(200.2);
    expect(r.scriptAtMs).toBe(100.9);
  });

  it('区間フィールドが数値でなければ null になる', () => {
    const [r] = buildBlackCurtainRows([
      { id: 1, docToFirstPaintMs: 10, clickToDocMs: '300', scriptAtMs: NaN },
    ]);
    expect(r.clickToDocMs).toBeNull();
    expect(r.scriptAtMs).toBeNull();
    expect(r.docToFirstPaintMs).toBe(10);
  });

  it('巨大な値でもそのまま扱う', () => {
    const [r] = buildBlackCurtainRows([
      { id: 1e12, docToFirstPaintMs: 1e9 },
    ]);
    expect(r).toMatchObject({ id: 1e12, blackMs: 1e9, grade: 'long' });
  });
});

describe('buildBlackCurtainRows / grade の境界値（丸める前の値で判定）', () => {
  const gradeOf = (ms) => buildBlackCurtainRows([{ id: 1, docToFirstPaintMs: ms }])[0];

  it('null は unpainted', () => {
    expect(buildBlackCurtainRows([{ id: 1 }])[0].grade).toBe('unpainted');
  });

  it('400 未満は ok、399.6 は表示 400 でも ok', () => {
    expect(gradeOf(0).grade).toBe('ok');
    expect(gradeOf(-100).grade).toBe('ok');
    expect(gradeOf(399).grade).toBe('ok');
    expect(gradeOf(399.6)).toMatchObject({ grade: 'ok', blackMs: 400 });
    expect(gradeOf(399.9)).toMatchObject({ grade: 'ok', blackMs: 400 });
  });

  it('400 ちょうどから noticeable、1500 未満まで', () => {
    expect(gradeOf(400).grade).toBe('noticeable');
    expect(gradeOf(400.4)).toMatchObject({ grade: 'noticeable', blackMs: 400 });
    expect(gradeOf(1499).grade).toBe('noticeable');
    expect(gradeOf(1499.9)).toMatchObject({ grade: 'noticeable', blackMs: 1500 });
  });

  it('1500 ちょうどから long', () => {
    expect(gradeOf(1500).grade).toBe('long');
    expect(gradeOf(1500.1).grade).toBe('long');
    expect(gradeOf(1e9).grade).toBe('long');
  });
});

describe('buildBlackCurtainRows / where の判定', () => {
  it('blackMs が 400 未満なら区間が大きくても none', () => {
    const [r] = buildBlackCurtainRows([
      { id: 1, clickToFirstPaintMs: 399, clickToDocMs: 399, docToFirstPaintMs: 399, scriptAtMs: 399 },
    ]);
    expect(r.where).toBe('none');
  });

  it('blackMs が null なら none', () => {
    // 押下側も文書側の描画時間も無いときだけ blackMs は null。区間フィールドだけでは埋まらない
    const [r] = buildBlackCurtainRows([
      { id: 1, clickToDocMs: 1000, scriptAtMs: 1000 },
    ]);
    expect(r.blackMs).toBeNull();
    expect(r.where).toBe('none');
  });

  it('click_to_doc: click かつ clickToDocMs >= 300 かつ blackMs の半分以上', () => {
    // ちょうど 300、ちょうど半分
    expect(
      buildBlackCurtainRows([{ id: 1, clickToFirstPaintMs: 600, clickToDocMs: 300 }])[0].where,
    ).toBe('click_to_doc');
    expect(
      buildBlackCurtainRows([{ id: 1, clickToFirstPaintMs: 500, clickToDocMs: 300 }])[0].where,
    ).toBe('click_to_doc');
  });

  it('click_to_doc: 300 未満、または半分未満なら次の判定へ落ちる', () => {
    // 299 < 300、doc も script も無いので none
    expect(
      buildBlackCurtainRows([{ id: 1, clickToFirstPaintMs: 600, clickToDocMs: 299 }])[0].where,
    ).toBe('none');
    // 300 だが 601 の半分 (300.5) 未満、doc は 200 で after_script にもならない
    expect(
      buildBlackCurtainRows([
        { id: 1, clickToFirstPaintMs: 601, clickToDocMs: 300, docToFirstPaintMs: 200 },
      ])[0].where,
    ).toBe('none');
    // clickToDocMs が null / 文字列なら click_to_doc にならない
    expect(
      buildBlackCurtainRows([{ id: 1, clickToFirstPaintMs: 600, clickToDocMs: '300' }])[0].where,
    ).toBe('none');
  });

  it('click_to_doc は doc ソースでは選ばれない', () => {
    const [r] = buildBlackCurtainRows([
      { id: 1, clickMissing: true, clickToFirstPaintMs: 600, clickToDocMs: 600, docToFirstPaintMs: 600 },
    ]);
    expect(r.source).toBe('doc');
    expect(r.where).toBe('after_script');
  });

  it('before_script: doc と scriptAtMs があり scriptAtMs >= 300 かつ doc の半分以上', () => {
    expect(
      buildBlackCurtainRows([{ id: 1, docToFirstPaintMs: 600, scriptAtMs: 300 }])[0].where,
    ).toBe('before_script');
    expect(
      buildBlackCurtainRows([{ id: 1, docToFirstPaintMs: 2000, scriptAtMs: 1200 }])[0].where,
    ).toBe('before_script');
    // click ソースでも click_to_doc を満たさなければ before_script になりうる
    expect(
      buildBlackCurtainRows([
        { id: 1, clickToFirstPaintMs: 1000, clickToDocMs: 100, docToFirstPaintMs: 800, scriptAtMs: 400 },
      ])[0].where,
    ).toBe('before_script');
  });

  it('before_script を満たさなければ after_script: scriptAtMs が 300 未満 / 半分未満 / 無し', () => {
    expect(
      buildBlackCurtainRows([{ id: 1, docToFirstPaintMs: 1000, scriptAtMs: 100 }])[0].where,
    ).toBe('after_script');
    expect(
      buildBlackCurtainRows([{ id: 1, docToFirstPaintMs: 1000, scriptAtMs: 499 }])[0].where,
    ).toBe('after_script');
    expect(
      buildBlackCurtainRows([{ id: 1, docToFirstPaintMs: 1000 }])[0].where,
    ).toBe('after_script');
    // doc がちょうど 300 でも after_script になる（blackMs >= 400 が前提）
    expect(
      buildBlackCurtainRows([
        { id: 1, clickToFirstPaintMs: 500, docToFirstPaintMs: 300 },
      ])[0].where,
    ).toBe('after_script');
  });

  it('どの区間も 300 未満なら none', () => {
    expect(
      buildBlackCurtainRows([
        { id: 1, clickToFirstPaintMs: 500, clickToDocMs: 299, docToFirstPaintMs: 299, scriptAtMs: 299 },
      ])[0].where,
    ).toBe('none');
    // 文書→描画が 500ms なら、その区間自体が 300ms 以上なので after_script
    expect(
      buildBlackCurtainRows([{ id: 1, docToFirstPaintMs: 500 }])[0].where,
    ).toBe('after_script');
  });

  it('優先順位は click_to_doc > before_script > after_script', () => {
    const [r] = buildBlackCurtainRows([
      {
        id: 1,
        clickToFirstPaintMs: 1000,
        clickToDocMs: 600,
        docToFirstPaintMs: 900,
        scriptAtMs: 800,
      },
    ]);
    expect(r.where).toBe('click_to_doc');
  });
});

describe('formatBlackCurtainLedger / 空・異常入力', () => {
  it('行が無ければ空文字', () => {
    expect(formatBlackCurtainLedger([], 100000)).toBe('');
    expect(formatBlackCurtainLedger(null, 100000)).toBe('');
    expect(formatBlackCurtainLedger(undefined, 100000)).toBe('');
    expect(formatBlackCurtainLedger('', 100000)).toBe('');
    expect(formatBlackCurtainLedger('テスト🚪', 100000)).toBe('');
    expect(formatBlackCurtainLedger(123, 100000)).toBe('');
    expect(formatBlackCurtainLedger([{ id: 'x' }, null, { id: NaN }], 100000)).toBe('');
  });
});

describe('formatBlackCurtainLedger / 仕様の例', () => {
  it('例1: 長い1回・気づく1回・最長500ms と各行', () => {
    const text = formatBlackCurtainLedger(
      [{ id: 1000, clickToFirstPaintMs: 500, clickToDocMs: 300 }, { id: 4000 }],
      100000,
    );
    expect(text).toBe(
      [
        '黒い幕の記録: 直近2回のうち 長い1回(1500ms以上か未描画)・気づく1回(400ms以上)・最長500ms',
        '  ・2分前 押下なし(切替など・下限) 最初の描画が取れず [未描画]',
        '  ・2分前 押下から 500ms [気づく] ← 主に 押下→文書開始(Chrome/SW側)',
      ].join('\n'),
    );
  });

  it('例2: すべて 400ms 未満の見出しと 2時間前', () => {
    const text = formatBlackCurtainLedger([{ id: 0, docToFirstPaintMs: 10 }], 5400000);
    expect(text).toBe(
      [
        '黒い幕の記録: 直近1回のすべてが400ms未満(最長10ms)',
        '  ・2時間前 押下なし(切替など・下限) 10ms [速い]',
      ].join('\n'),
    );
  });
});

describe('formatBlackCurtainLedger / 見出し', () => {
  it('すべて ok なら「すべてが400ms未満」で最長は丸めた blackMs の最大', () => {
    const text = formatBlackCurtainLedger(
      [
        { id: 1000, docToFirstPaintMs: 399.6 },
        { id: 2000, docToFirstPaintMs: 10 },
      ],
      3000,
    );
    expect(text.split('\n')[0]).toBe('黒い幕の記録: 直近2回のすべてが400ms未満(最長400ms)');
  });

  it('noticeable のみでも「うち」形式になり、長い は 0 回', () => {
    const text = formatBlackCurtainLedger([{ id: 1000, docToFirstPaintMs: 400 }], 2000);
    expect(text.split('\n')[0]).toBe(
      '黒い幕の記録: 直近1回のうち 長い0回(1500ms以上か未描画)・気づく1回(400ms以上)・最長400ms',
    );
  });

  it('long と unpainted はどちらも「長い」に数える', () => {
    const text = formatBlackCurtainLedger(
      [{ id: 1000, docToFirstPaintMs: 1500 }, { id: 2000 }, { id: 3000, docToFirstPaintMs: 500 }],
      4000,
    );
    expect(text.split('\n')[0]).toBe(
      '黒い幕の記録: 直近3回のうち 長い2回(1500ms以上か未描画)・気づく1回(400ms以上)・最長1500ms',
    );
  });

  it('数値の blackMs が1つも無ければ最長は ?ms', () => {
    const text = formatBlackCurtainLedger([{ id: 1000 }, { id: 2000 }], 5000);
    expect(text).toBe(
      [
        '黒い幕の記録: 直近2回のうち 長い2回(1500ms以上か未描画)・気づく0回(400ms以上)・最長?ms',
        '  ・3秒前 押下なし(切替など・下限) 最初の描画が取れず [未描画]',
        '  ・4秒前 押下なし(切替など・下限) 最初の描画が取れず [未描画]',
      ].join('\n'),
    );
  });

  it('最長は null を除いた最大で、巨大な値もそのまま出る', () => {
    const text = formatBlackCurtainLedger(
      [{ id: 1000 }, { id: 2000, docToFirstPaintMs: 1000000000 }],
      3000,
    );
    expect(text.split('\n')[0]).toContain('最長1000000000ms');
  });
});

describe('formatBlackCurtainLedger / 各行', () => {
  it('grade のラベル: 速い / 気づく / 長い / 未描画', () => {
    const text = formatBlackCurtainLedger(
      [
        { id: 4000, docToFirstPaintMs: 10 },
        { id: 3000, docToFirstPaintMs: 400 },
        { id: 2000, docToFirstPaintMs: 1500 },
        { id: 1000 },
      ],
      5000,
    );
    const lines = text.split('\n').slice(1);
    expect(lines[0]).toContain('[速い]');
    expect(lines[1]).toContain('[気づく]');
    expect(lines[2]).toContain('[長い]');
    expect(lines[3]).toContain('[未描画]');
    expect(lines[3]).toContain('最初の描画が取れず');
  });

  it('source のラベル: click は「押下から」、doc は「押下なし(切替など・下限)」', () => {
    const text = formatBlackCurtainLedger(
      [
        { id: 2000, clickToFirstPaintMs: 10 },
        { id: 1000, docToFirstPaintMs: 10 },
      ],
      3000,
    );
    const lines = text.split('\n').slice(1);
    expect(lines[0]).toContain('押下から 10ms');
    expect(lines[1]).toContain('押下なし(切替など・下限) 10ms');
  });

  it('where のラベルを付け、none のときは付けない', () => {
    const before = formatBlackCurtainLedger(
      [{ id: 1000, docToFirstPaintMs: 2000, scriptAtMs: 1200 }],
      2000,
    );
    expect(before.split('\n')[1]).toBe(
      '  ・1秒前 押下なし(切替など・下限) 2000ms [長い] ← 主に 文書作成→スクリプト開始(拡張プロセスが先に塞がっていた)',
    );

    const after = formatBlackCurtainLedger([{ id: 1000, docToFirstPaintMs: 1000 }], 2000);
    expect(after.split('\n')[1]).toBe(
      '  ・1秒前 押下なし(切替など・下限) 1000ms [気づく] ← 主に スクリプト開始→最初の描画',
    );

    const none = formatBlackCurtainLedger([{ id: 1000, docToFirstPaintMs: 10 }], 2000);
    expect(none.split('\n')[1]).toBe('  ・1秒前 押下なし(切替など・下限) 10ms [速い]');
    expect(none).not.toContain('←');
  });

  it('行は id 降順（新しい順）に並ぶ', () => {
    const text = formatBlackCurtainLedger(
      [
        { id: 1000, docToFirstPaintMs: 11 },
        { id: 3000, docToFirstPaintMs: 33 },
        { id: 2000, docToFirstPaintMs: 22 },
      ],
      4000,
    );
    const lines = text.split('\n').slice(1);
    expect(lines[0]).toContain('33ms');
    expect(lines[1]).toContain('22ms');
    expect(lines[2]).toContain('11ms');
  });
});

describe('formatBlackCurtainLedger / 経過時間 ago の境界値', () => {
  const lineAt = (now, id = 0) =>
    formatBlackCurtainLedger([{ id, docToFirstPaintMs: 10 }], now).split('\n')[1];

  it('0秒・秒の丸め', () => {
    expect(lineAt(0)).toContain('・0秒前 ');
    expect(lineAt(499)).toContain('・0秒前 ');
    expect(lineAt(500)).toContain('・1秒前 ');
    expect(lineAt(1000)).toContain('・1秒前 ');
  });

  it('90秒未満は秒、90秒からは分（89.5秒は丸めて90秒になるため分）', () => {
    expect(lineAt(89000)).toContain('・89秒前 ');
    expect(lineAt(89500)).toContain('・2分前 ');
    expect(lineAt(90000)).toContain('・2分前 ');
  });

  it('90分未満は分、90分からは時間', () => {
    expect(lineAt(89 * 60000)).toContain('・89分前 ');
    expect(lineAt(90 * 60000)).toContain('・2時間前 ');
    expect(lineAt(5400000)).toContain('・2時間前 ');
    expect(lineAt(10 * 3600000)).toContain('・10時間前 ');
  });

  it('未来（負）・NaN・now が異常なら ?', () => {
    expect(lineAt(999, 1000)).toContain('・? ');
    expect(lineAt(NaN)).toContain('・? ');
    expect(formatBlackCurtainLedger([{ id: 1000, docToFirstPaintMs: 10 }], undefined).split('\n')[1]).toContain('・? ');
    expect(formatBlackCurtainLedger([{ id: 1000, docToFirstPaintMs: 10 }], 'あとで🚪').split('\n')[1]).toContain('・? ');
  });
});
