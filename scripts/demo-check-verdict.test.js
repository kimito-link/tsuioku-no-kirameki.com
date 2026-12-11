import { describe, expect, it } from 'vitest';
import { recordCheckVerdict } from './demo-check-verdict.mjs';

describe('実物デモの「記録」の○×', () => {
  it('動画のページで応援数が隠れていて読めないときは × にしない(ニコ動の動画)', () => {
    expect(recordCheckVerdict({ c0: null, c1: null, quietOk: true, countShown: false }).mark).toBe('—');
  });
  it('見えているのに読めないときは ×(ライブでも動画でも)', () => {
    expect(recordCheckVerdict({ c0: null, c1: null, quietOk: false, countShown: true })).toEqual({ mark: '×', detail: '件数が読めない' });
    expect(recordCheckVerdict({ c0: null, c1: null, quietOk: true, countShown: true }).mark).toBe('×');
  });
  it('ライブで応援数が隠れていて読めないときも ×(ライブは数を出すもの)', () => {
    expect(recordCheckVerdict({ c0: null, c1: null, quietOk: false, countShown: false }).mark).toBe('×');
  });
  it('1件以上なら ○ と増えた数', () => {
    expect(recordCheckVerdict({ c0: 10, c1: 1234, quietOk: false })).toEqual({ mark: '○', detail: '1,234 件(+1224)' });
    expect(recordCheckVerdict({ c0: 5, c1: 5, quietOk: true, countShown: false })).toEqual({ mark: '○', detail: '5 件' });
  });
  it('0件は、動画なら —、ライブなら ×', () => {
    expect(recordCheckVerdict({ c0: 0, c1: 0, quietOk: true }).mark).toBe('—');
    expect(recordCheckVerdict({ c0: 0, c1: 0, quietOk: false }).mark).toBe('×');
  });
});
