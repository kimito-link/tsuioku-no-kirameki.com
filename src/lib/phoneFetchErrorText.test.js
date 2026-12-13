import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { phoneFetchErrorText, PHONE_BAD_DATA_TEXT } from './phoneFetchErrorText.js';

describe('phoneFetchErrorText: スマホで読めなかったとき、次にすることを日本語で出す', () => {
  it('400（リンクが壊れている）は、PC から送り直したリンクを開き直すよう言う', () => {
    const m = phoneFetchErrorText(400);
    expect(m).toContain('このリンクは使えません');
    expect(m).toContain('「📱 スマホへ送信」');
    expect(m).not.toContain('HTTP');
  });
  it('500番台はサーバー側なので、待てば自動で取り直すと言う', () => {
    const m = phoneFetchErrorText(503);
    expect(m).toContain('（503）');
    expect(m).toContain('自動で取り直します');
  });
  it('ほかの番号も番号を残し、待つよう言う', () => {
    expect(phoneFetchErrorText(429)).toContain('（429）');
    expect(phoneFetchErrorText(429)).toContain('少し待つと');
  });
  it('中身が読めないときは「不正」と言わず、送り直しを案内する', () => {
    expect(PHONE_BAD_DATA_TEXT).not.toContain('不正');
    expect(PHONE_BAD_DATA_TEXT).toContain('「📱 スマホへ送信」をもう一度押して');
  });
  for (const file of ['../../app/app.js', '../../app/live-view.js']) {
    it(`${file.replace('../../', '')} がこの一文を使い、「HTTP 番号」や「不正」を出さない`, () => {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(src).toContain('showError(phoneFetchErrorText(res.status));');
      expect(src).toContain('showError(PHONE_BAD_DATA_TEXT);');
      expect(src).not.toContain('取得に失敗しました (HTTP');
      expect(src).not.toContain('データの形式が不正です');
    });
  }
});
