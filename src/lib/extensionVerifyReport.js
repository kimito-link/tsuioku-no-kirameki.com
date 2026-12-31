// exit 0 でも行頭「結果:」が無い出力は、リンク越しで run.mjs の本体が動かなかった空振り。合格にしない。

/**
 * @param {number | null | undefined} status
 * @param {string | null | undefined} stdout
 * @returns {string}
 */
export function extensionVerifyReportLine(status, stdout) {
  const hasResultLine = String(stdout ?? '').split(/\r?\n/).some((line) => line.startsWith('結果:'));
  if (status === 0 && hasResultLine) return 'REPORT verify:extension OK';
  if (status === 0) return 'REPORT verify:extension 測れず(結果の行が無い。★合格ではない)';
  return `REPORT verify:extension に指摘あり(exit=${status ?? 'null'})。証拠は .artifacts/extension-verify/`;
}
