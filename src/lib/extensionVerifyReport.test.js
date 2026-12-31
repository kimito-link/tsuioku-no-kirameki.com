import { describe, expect, it } from 'vitest';
import { extensionVerifyReportLine } from './extensionVerifyReport.js';

describe('extensionVerifyReportLine', () => {
  it('status 0 かつ行頭「結果:」があるときだけ OK', () => {
    expect(extensionVerifyReportLine(0, '画面 12\r\n結果: 合格\r\n')).toBe('REPORT verify:extension OK');
  });

  it('status 0 で行頭「結果:」が無いときは測れず(合格ではない)', () => {
    const line = 'REPORT verify:extension 測れず(結果の行が無い。★合格ではない)';
    expect(extensionVerifyReportLine(0, '')).toBe(line);
    expect(extensionVerifyReportLine(0, '途中に結果: とあるだけ\n  結果: 字下げ\n')).toBe(line);
  });

  it('status が 0 以外は指摘ありの文をそのまま返す', () => {
    expect(extensionVerifyReportLine(1, '結果: ★赤\n')).toBe(
      'REPORT verify:extension に指摘あり(exit=1)。証拠は .artifacts/extension-verify/'
    );
    expect(extensionVerifyReportLine(null, '')).toBe(
      'REPORT verify:extension に指摘あり(exit=null)。証拠は .artifacts/extension-verify/'
    );
  });
});
