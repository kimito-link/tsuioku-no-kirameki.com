import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createHiddenGiftAdReload } from './hiddenGiftAdReload.js';

const LV = 'lv352097934';

describe('会場を開いて隠れた横の欄が、ギフトと広告を読み直すか', () => {
  it('その配信でまだ一度も読んでいなければ読む。続けて同じ配信では読まない', () => {
    const r = createHiddenGiftAdReload();
    expect(r.take(LV)).toBe(true);
    expect(r.take(LV)).toBe(false);
  });

  it.each([`nls_koken_api_contrib_${LV}`, `nls_nicoad_api_ranking_${LV}`])('隠れている間に %s が書かれたら、もう一度だけ読む', (key) => {
    const r = createHiddenGiftAdReload();
    r.take(LV);
    r.note([key], LV);
    expect(r.take(LV)).toBe(true);
    expect(r.take(LV)).toBe(false);
  });

  it('コメントの保存と、ほかの配信の知らせでは読まない', () => {
    const r = createHiddenGiftAdReload();
    r.take(LV);
    r.note([`nls_cchunk_${LV}_0`, `nls_panel_summary_${LV}`, 'nls_koken_api_contrib_lv1'], LV);
    expect(r.take(LV)).toBe(false);
  });

  it('配信が替わったら読む。配信が分からない間は読まず、分かってから読む', () => {
    const r = createHiddenGiftAdReload();
    r.take(LV);
    expect(r.take('')).toBe(false);
    expect(r.take('LV352098116')).toBe(true);
    expect(r.take('lv352098116')).toBe(false);
  });
});

describe('横の欄への配線', () => {
  const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
  const hidden = src.slice(src.indexOf('recordLaneTick(_laneTickProbe, LANE_TICK_REASONS.DOC_HIDDEN)'), src.indexOf('recordLaneTick(_laneTickProbe, LANE_TICK_REASONS.DEFER_HEAVY)'));

  it('隠れた見回りは、ギフトと広告を読む描画を呼ぶ', () => {
    expect(hidden).toContain('_hiddenGiftAdReload.take(');
    expect(hidden).toContain('paintStoryUserLaneCoalesced(');
  });

  it('順位が保存された知らせを受け取る', () => {
    expect(src).toContain('_hiddenGiftAdReload.note(keys');
  });
});
