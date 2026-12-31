import { describe, expect, it } from 'vitest';
import { savedRowsOf } from '../e2e/savedRows.js';

const LV = 'lv888888888';
const main = { id: 'c_1', liveId: LV, commentNo: '26', text: '送った文', userId: '10070777', capturedAt: 1_798_658_743_000, selfPosted: true };
const tail = { commentNo: '26', text: '送った文', userId: '10070777', capturedAt: 1_798_658_743_000 };

describe('savedRowsOf: 記録に入った行を、二重記録を隠さずに返す', () => {
  it('畳み込みの途中(本体とテールの両方に同じ番号)は1件', () => {
    expect(savedRowsOf({ [`nls_cchunk_${LV}_0`]: [main], [`nls_ctail_${LV}`]: [tail] }, LV)).toHaveLength(1);
  });

  it('本体に同じ番号が2件あれば2件のまま(本物の二重記録は隠さない)', () => {
    expect(savedRowsOf({ [`nls_cchunk_${LV}_0`]: [main, { ...main, id: 'c_2' }], [`nls_ctail_${LV}`]: [] }, LV)).toHaveLength(2);
  });

  it('本体1件とテール2件なら、重なりは1件だけ外して2件(テールの中の二重も隠さない)', () => {
    expect(savedRowsOf({ [`nls_cchunk_${LV}_0`]: [main], [`nls_ctail_${LV}`]: [tail, { ...tail }] }, LV)).toHaveLength(2);
  });

  it('番号の違う同じ文は別の発言。ほかの配信の行と、行でない値は数えない', () => {
    const bag = {
      [`nls_cchunk_${LV}_0`]: [main],
      [`nls_ctail_${LV}`]: [{ ...tail, commentNo: '27' }],
      [`nls_cchunk_${LV}_meta`]: { n: 1 },
      nls_cchunk_lv1_0: [main],
    };
    expect(savedRowsOf(bag, LV).map((r) => r.commentNo)).toEqual(['26', '27']);
  });
});
