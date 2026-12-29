import { describe, it, expect } from 'vitest';
import { buildReportCommentsCsv, csvEscapeField } from './reportCommentsCsv.js';
import { cleanNdgrChatRows } from './cleanNdgrChatRows.js';
import { createCommentEntry } from './commentRecord.js';
import { summarizeIdentifierStats } from './broadcastReportSummary.js';

describe('csvEscapeField', () => {
  it('普通の文字列はそのまま', () => {
    expect(csvEscapeField('hello')).toBe('hello');
  });

  it('カンマ含むはダブルクォートで囲む', () => {
    expect(csvEscapeField('a,b')).toBe('"a,b"');
  });

  it('ダブルクォート含むは "" にエスケープしてから囲む', () => {
    expect(csvEscapeField('a"b')).toBe('"a""b"');
  });

  it('改行 (LF/CR/CRLF) を含むは囲む', () => {
    expect(csvEscapeField('a\nb')).toBe('"a\nb"');
    expect(csvEscapeField('a\r\nb')).toBe('"a\r\nb"');
    expect(csvEscapeField('a\rb')).toBe('"a\rb"');
  });

  it('null/undefined は空文字', () => {
    expect(csvEscapeField(null)).toBe('');
    expect(csvEscapeField(undefined)).toBe('');
  });

  it('数値は文字列化', () => {
    expect(csvEscapeField(42)).toBe('42');
  });

  it('CSV インジェクション対策: =+@-tab で始まる場合は単引用符でプレフィックス', () => {
    // Excel/LibreOffice で関数として実行されないように
    expect(csvEscapeField('=SUM(A1)')).toBe(`"'=SUM(A1)"`);
    expect(csvEscapeField('+CMD')).toBe(`"'+CMD"`);
    expect(csvEscapeField('-1+1')).toBe(`"'-1+1"`);
    expect(csvEscapeField('@import')).toBe(`"'@import"`);
    expect(csvEscapeField('\tTAB')).toBe(`"'\tTAB"`);
  });

  it('頭が CR でも単引用符を足す(応援者 CSV の csvCell と同じく)', () => {
    expect(csvEscapeField('\r=SUM(A1)')).toBe(`"'\r=SUM(A1)"`);
  });
});

describe('buildReportCommentsCsv', () => {
  it('空配列 → ヘッダ行のみ', () => {
    const csv = buildReportCommentsCsv([]);
    expect(csv).toBe(
      // 前の9列の名前・順はそのまま、応援の 種類・金額・単位 を末尾に足す(reportCommentsCsvSupportColumns.test.js)
      '#,commentNo,userId,nickname,text,vpos,is184,selfPosted,capturedAtIso,種類,金額,単位\r\n'
    );
  });

  it('1 件 → ヘッダ + 1 行', () => {
    const csv = buildReportCommentsCsv([
      {
        commentNo: '42',
        userId: '12345',
        nickname: 'taro',
        text: 'hello',
        vpos: 100,
        capturedAt: Date.UTC(2026, 3, 30, 10, 0, 0)
      }
    ]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('#,commentNo,userId,nickname,text,vpos,is184,selfPosted,capturedAtIso,種類,金額,単位');
    // index=1, commentNo=42, userId=12345, nickname=taro, text=hello, vpos=100, is184=false, selfPosted=false, ISO, 応援でない行は空3つ
    expect(lines[1]).toBe(
      '1,42,12345,taro,hello,100,false,false,2026-04-30T19:00:00.000+09:00,,,'
    );
  });

  it('記録時刻は日本時間(+09:00)で書く: 日本の0時〜8時59分のコメントが前の日付にならない', () => {
    // 日本時間 12/23 00:30 = UTC 12/22 15:30。UTC(…Z)で書くと日付の欄が 2026-12-22 になっていた。
    const at0030 = Date.UTC(2026, 11, 22, 15, 30, 0);
    const at0859 = Date.UTC(2026, 11, 22, 23, 59, 59);
    const at2359 = Date.UTC(2026, 11, 22, 14, 59, 59);
    const csv = buildReportCommentsCsv([
      { commentNo: '1', text: 'a', capturedAt: at0030 },
      { commentNo: '2', text: 'b', capturedAt: at0859 },
      { commentNo: '3', text: 'c', capturedAt: at2359 }
    ]);
    // capturedAtIso は9列目(末尾には応援の3列が続く)
    const cols = csv.split('\r\n').slice(1, 4).map((line) => line.split(',')[8]);
    expect(cols).toEqual([
      '2026-12-23T00:30:00.000+09:00',
      '2026-12-23T08:59:59.000+09:00',
      '2026-12-22T23:59:59.000+09:00'
    ]);
    // 同じ瞬間を指す(読み戻すと元の時刻)。
    expect(cols.map((c) => Date.parse(c))).toEqual([at0030, at0859, at2359]);
  });

  it('184 (a:...) 検出', () => {
    const csv = buildReportCommentsCsv([
      { commentNo: '1', userId: 'a:abc', text: 'x', capturedAt: 0 }
    ]);
    expect(csv).toContain(',true,false,');
  });

  it('selfPosted=true', () => {
    const csv = buildReportCommentsCsv([
      { commentNo: '1', userId: '1', text: 'x', selfPosted: true, capturedAt: 0 }
    ]);
    expect(csv).toContain(',false,true,');
  });

  it('カンマ・引用符・改行を含む本文がエスケープされる', () => {
    const csv = buildReportCommentsCsv([
      { commentNo: '1', userId: '1', text: 'a, "b"\nc', capturedAt: 0 }
    ]);
    // text 列だけ抜粋
    expect(csv).toContain('"a, ""b""\nc"');
  });

  it('複数件の順序は引数の順序を保持', () => {
    const csv = buildReportCommentsCsv([
      { commentNo: '10', userId: '1', text: 'A', capturedAt: 0 },
      { commentNo: '20', userId: '2', text: 'B', capturedAt: 0 }
    ]);
    const lines = csv.split('\r\n').filter((l) => l);
    expect(lines.length).toBe(3); // header + 2 rows
    expect(lines[1]).toContain(',10,1,,A,');
    expect(lines[2]).toContain(',20,2,,B,');
  });

  it('capturedAt が無効値 → ISO 列は空', () => {
    const csv = buildReportCommentsCsv([
      { commentNo: '1', userId: '1', text: 'x', capturedAt: 0 },
      { commentNo: '2', userId: '1', text: 'y', capturedAt: NaN },
      { commentNo: '3', userId: '1', text: 'z' }
    ]);
    const lines = csv.split('\r\n').filter((l) => l);
    // 末尾が空文字 → trailing 区切り後に空
    expect(lines[1].endsWith(',')).toBe(true);
    expect(lines[2].endsWith(',')).toBe(true);
    expect(lines[3].endsWith(',')).toBe(true);
  });

  it('CSV インジェクション対策で text が = で始まると単引用符プレフィックス', () => {
    const csv = buildReportCommentsCsv([
      { commentNo: '1', userId: '1', text: '=cmd|"/c calc"!A1', capturedAt: 0 }
    ]);
    expect(csv).toContain(`"'=cmd|""/c calc""!A1"`);
  });

  it('vpos が無いときは空欄', () => {
    const csv = buildReportCommentsCsv([
      { commentNo: '1', userId: '1', text: 'x', capturedAt: 0 }
    ]);
    const lines = csv.split('\r\n').filter((l) => l);
    // vpos 列は 6 番目（0-index で 5）→ 空文字
    const cols = lines[1].split(',');
    expect(cols[5]).toBe('');
  });
});

// v0.1.1559: タイムシフトの a: 無し hashed 匿名 ID も is184=true で出力する（列名・列順は不変）。
describe('buildReportCommentsCsv: hashed 匿名 (v0.1.1559)', () => {
  it('hashed 匿名 uid の行は is184=true', () => {
    const csv = buildReportCommentsCsv([
      { commentNo: '635', userId: 'sIEHqCaHKR_Pe1v1ZU61TnVABv8', text: 'のうや', capturedAt: 0 }
    ]);
    const line = csv.split(/\r?\n/)[1];
    expect(line).toContain(',true,false,');
    expect(line).toContain('sIEHqCaHKR_Pe1v1ZU61TnVABv8');
  });
  it('数値 uid は従来どおり is184=false', () => {
    const csv = buildReportCommentsCsv([{ commentNo: '1', userId: '14014777', text: 'x', capturedAt: 0 }]);
    expect(csv.split(/\r?\n/)[1]).toContain(',false,false,');
  });
});

// CSV の is184 列とレポートの内訳「匿名（184 / a:プレフィックス）」は同じ保存行の正本 isStoredComment184 で決める。
// userId の無い保存行(NDGR で ID が取れず is184 の印だけ残った行)を、内訳は 184 に数え、CSV は false にしていた。
describe('buildReportCommentsCsv: is184 列はレポートの内訳と同じ数になる', () => {
  /** @param {string} csv */
  const is184Column = (csv) =>
    csv
      .split('\r\n')
      .filter((l) => l)
      .slice(1)
      .map((l) => l.split(',')[6]);

  it('userId の無い保存行に is184 の印があれば true(内訳の 184 件数と一致する)', () => {
    const stored = cleanNdgrChatRows([
      { commentNo: '1', text: 'hi', userId: null, is184: true },
      { commentNo: '2', text: 'yo', userId: '12345', is184: true },
      { commentNo: '3', text: 'ok', userId: 'a:AbCdEfGhIjKlMnOp' },
      { commentNo: '4', text: 'no', userId: null }
    ]).map((r) => createCommentEntry({ liveId: 'lv1', capturedAt: 1700000000000, ...r }));
    const col = is184Column(buildReportCommentsCsv(stored));
    expect(col).toEqual(['true', 'false', 'true', 'false']);
    const trueCount = col.filter((v) => v === 'true').length;
    expect(trueCount).toBe(summarizeIdentifierStats(stored).anonymous184Count);
  });
});
