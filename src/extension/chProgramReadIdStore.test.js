import { describe, expect, it, vi } from 'vitest';
import { loadChProgramAliasBag, resolveChProgramReadId, resolveChProgramReadIds } from './chProgramReadIdStore.js';

/**
 * PR B1: 読み手が storage から読む ID を決める係。get の回数と「今は ch… のまま」を確かめる。
 */
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const MIN = 60 * 1000;
const ALIAS = { ch2646436: { lv: 'lv349000099', beginAtMs: NOW - 60 * MIN, at: NOW - 10 * MIN } };

/** @param {Record<string, unknown>} store */
function fakeGet(store) {
  return vi.fn(async (keys) => {
    const list = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, store[k]]));
  });
}

describe('resolveChProgramReadIds', () => {
  it('★今(content が ch… に書く): lv… の軽いキーが空なので ch… のまま。get は対応表+軽いキーの 2 回', async () => {
    const get = fakeGet({ nls_ch_program_alias_v1: ALIAS, nls_csummary_ch2646436: { updatedAt: NOW } });
    const r = await resolveChProgramReadIds(['ch2646436'], { get, nowMs: NOW });
    expect(r.readIds.get('ch2646436')).toBe('ch2646436');
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[1][0]).toEqual([
      'nls_csummary_lv349000099',
      'nls_panel_summary_lv349000099',
      'nls_csummary_ch2646436',
      'nls_panel_summary_ch2646436'
    ]);
  });
  it('lv… だけ・対応が無いときは軽いキーを読まない(get は対応表の 1 回だけ)', async () => {
    const get = fakeGet({});
    const r = await resolveChProgramReadIds(['lv1', 'ch2646436'], { get, nowMs: NOW });
    expect([...r.readIds]).toEqual([['lv1', 'lv1'], ['ch2646436', 'ch2646436']]);
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('対応表を渡されたら読み直さない', async () => {
    const get = fakeGet({});
    await resolveChProgramReadIds(['lv1'], { get, nowMs: NOW, aliasBag: null });
    expect(get).not.toHaveBeenCalled();
  });
  it('次の段階(lv… が新しい)なら lv…', async () => {
    const get = fakeGet({
      nls_ch_program_alias_v1: ALIAS,
      nls_csummary_ch2646436: { updatedAt: NOW - 7 * 24 * 60 * MIN },
      nls_panel_summary_lv349000099: { updatedAt: NOW - 1000 }
    });
    const r = await resolveChProgramReadId('CH2646436', { get, nowMs: NOW });
    expect(r.readId).toBe('lv349000099');
  });
  it('★開いた直後(2026-12-14): lv… がまだ空でも、ch… が先週の記録だけなら lv…(popup・状態の画面・コメビュが同じ答え)', async () => {
    const get = fakeGet({ nls_ch_program_alias_v1: ALIAS, nls_csummary_ch2646436: { updatedAt: NOW - 7 * 24 * 60 * MIN } });
    const r = await resolveChProgramReadIds(['ch2646436'], { get, nowMs: NOW });
    expect(r.readIds.get('ch2646436')).toBe('lv349000099');
  });
  it('lv… がまだ空で ch… に今の番組の記録がある(退避中の content が書いている)なら ch…', async () => {
    const get = fakeGet({ nls_ch_program_alias_v1: ALIAS, nls_panel_summary_ch2646436: { updatedAt: NOW - 3000 } });
    expect((await resolveChProgramReadId('ch2646436', { get, nowMs: NOW })).readId).toBe('ch2646436');
  });
  it('読めない(storage が失敗)ときは生の ID のまま', async () => {
    const get = vi.fn(async (keys) => {
      if (keys === 'nls_ch_program_alias_v1') return { nls_ch_program_alias_v1: ALIAS };
      throw new Error('stall');
    });
    const r = await resolveChProgramReadIds(['ch2646436'], { get, nowMs: NOW });
    expect(r.readIds.get('ch2646436')).toBe('ch2646436');
    expect(await loadChProgramAliasBag(async () => { throw new Error('x'); })).toBeNull();
  });
});
