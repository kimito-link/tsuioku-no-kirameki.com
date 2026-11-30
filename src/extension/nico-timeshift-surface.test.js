import { describe, it, expect } from 'vitest';
import { Window } from 'happy-dom';
import { createNicoTimeshiftSurface, renderNicoTimeshiftPanel } from './nico-timeshift-surface.js';
import { nicoTimeshiftSnapshotFields } from '../lib/niconico/nicoTimeshift.js';

const snap = (id = 'lv123') => ({ liveId: id, ...nicoTimeshiftSnapshotFields({ program: { status: 'ENDED', id, statistics: {} } }, `https://live.nicovideo.jp/watch/${id}`) });
const row = { liveId: 'lv123', commentNo: '1', userId: '123456', nickname: 'りんく', text: 'ありがとう！', vpos: 0 };
function fixture() {
  const w = new Window(); const doc = w.document;
  const parent = doc.createElement('div'); doc.body.appendChild(parent);
  let active = 'lv123';
  const surface = createNicoTimeshiftSurface({ document: doc, parent, getLiveId: () => active });
  return { doc, parent, surface, active: (id) => { active = id; } };
}

describe('既存画面へのタイムシフト表示', () => {
  it('ライブ・不明ではDOMを一切追加しない', () => {
    const f = fixture(); const before = f.parent.outerHTML;
    f.surface.update({ liveId: 'lv123', snapshot: { liveId: 'lv123' }, rows: [row] });
    expect(f.parent.outerHTML).toBe(before);
  });
  it('本文・色・参照と未計測の公式値を実際に描く', () => {
    const f = fixture();
    f.surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row, { ...row, commentNo: '2', text: '>>1 すごい！' }] });
    expect(f.parent.textContent).toContain('このタイムシフトのデータ');
    expect(f.parent.textContent).toContain('ありがとう！');
    expect(f.parent.textContent).toContain('>>1');
    expect(f.parent.textContent).toContain('ギフト 未計測');
    expect(f.parent.querySelectorAll('[data-emotion]').length).toBeGreaterThanOrEqual(2);
    expect(f.parent.querySelector('a[href="https://www.nicovideo.jp/user/123456"]')).not.toBeNull();
  });
  it('同じ内容では再描画せずdetailsの操作を保持する', () => {
    const f = fixture(); const input = { liveId: 'lv123', snapshot: snap(), rows: [row, { ...row, commentNo: '2', text: '>>1' }] };
    f.surface.update(input);
    const box = f.parent.firstElementChild; const details = f.parent.querySelector('details'); details.open = true;
    f.surface.update(input);
    expect(f.parent.firstElementChild).toBe(box); expect(f.parent.querySelector('details')).toBe(details); expect(details.open).toBe(true);
  });
  it('別番組への移動後に遅れた旧番組の結果を採らない', () => {
    const f = fixture(); f.surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row] });
    f.active('lv999'); f.surface.update({ liveId: 'lv999', snapshot: snap('lv999'), rows: [] });
    f.surface.source({ snapshot: snap() });
    expect(f.parent.querySelector('[data-timeshift-live-id]').getAttribute('data-timeshift-live-id')).toBe('lv999');
    expect(f.parent.textContent).not.toContain('ありがとう！');
  });
  it('終了証拠がなくなったら専用表示だけを外す', () => {
    const f = fixture(); const native = f.doc.createElement('button'); f.parent.appendChild(native);
    f.surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row] });
    f.surface.update({ liveId: 'lv123', snapshot: { liveId: 'lv123' } });
    expect(f.parent.children).toHaveLength(1); expect(f.parent.firstChild).toBe(native);
  });
  it('外部画像が失敗したら個別identiconへ戻す', () => {
    const f = fixture(); f.surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row] });
    const img = f.parent.querySelector('img'); img.dispatchEvent(new f.doc.defaultView.Event('error'));
    expect(img.src).toMatch(/^data:image\/svg\+xml/);
  });
  it('不正な本文・名前をHTMLとして実行しない', () => {
    const f = fixture(); f.surface.update({ liveId: 'lv123', snapshot: snap(), rows: [{ ...row, nickname: '<img src=x>', text: '<script>evil()</script>' }] });
    expect(f.parent.querySelector('script')).toBeNull(); expect(f.parent.textContent).toContain('<script>');
  });
  it('パネルもライブでDOMを増やさず、終了時だけ既存計器の近くに作る', () => {
    const f = fixture(); const gauge = f.doc.createElement('div'); gauge.id = 'pageCaptureGauge'; f.parent.appendChild(gauge);
    renderNicoTimeshiftPanel({ document: f.doc, liveId: 'lv123', snapshot: {}, rows: [row], readState: 'storage_ok' });
    expect(f.parent.children).toHaveLength(1);
    renderNicoTimeshiftPanel({ document: f.doc, liveId: 'lv123', snapshot: snap(), rows: [row], readState: 'storage_ok' });
    expect(f.parent.querySelector('.nls-ts-surface')).not.toBeNull();
  });
});

it('旧sourceだけが遅れて返っても、切替後は旧番組本文を外す', () => {
  const f = fixture(); f.surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row] });
  f.active('lv999'); f.surface.source({ snapshot: snap() });
  expect(f.parent.textContent).not.toContain('ありがとう！');
  expect(f.parent.querySelector('[data-timeshift-live-id]')).toBeNull();
});

it('終了番組だけ保存済みギフトと広告を一度読み、未読を0にしない', async () => {
  const f = fixture(); const calls = [];
  const surface = createNicoTimeshiftSurface({ document: f.doc, parent: f.parent, storage: { get: async (keys) => {
    calls.push(keys);
    return { nls_gift_events_lv123: [{ userId: '123456', itemName: '応援メガホン', point: 10 }],
      nls_nicoad_api_ranking_lv123: { liveId: 'lv123', lastOk: true, rows: [{ name: 'こん太', userPageUrl: 'https://www.nicovideo.jp/user/234567', contribution: 200 }] } };
  } } });
  surface.update({ liveId: 'lv123', snapshot: {}, rows: [] });
  expect(calls).toHaveLength(0);
  surface.update({ liveId: 'lv123', snapshot: snap(), rows: [] });
  await Promise.resolve(); await Promise.resolve();
  expect(f.parent.textContent).toContain('応援メガホン');
  expect(f.parent.textContent).toContain('10pt');
  expect(f.parent.textContent).toContain('こん太');
  expect(f.parent.textContent).toContain('200pt');
  surface.update({ liveId: 'lv123', snapshot: snap(), rows: [] });
  expect(calls).toHaveLength(1);
  expect(Array.from(f.parent.querySelectorAll('img')).every((img) => img.src.startsWith('data:'))).toBe(true);
});

it('保存キー欠損・取得失敗・別番組の広告は未知のまま', async () => {
  const f = fixture(); const surface = createNicoTimeshiftSurface({ document: f.doc, parent: f.parent,
    storage: { get: async () => ({ nls_nicoad_api_ranking_lv123: { liveId: 'lv999', lastOk: true, rows: [{ name: '他の放送', contribution: 999 }] } }) } });
  surface.update({ liveId: 'lv123', snapshot: snap(), rows: null, readState: 'missing', gifts: null });
  await Promise.resolve(); await Promise.resolve();
  expect(f.parent.textContent).not.toContain('他の放送');
  expect(f.parent.textContent).toContain('本文は未計測');
});

it('遅れた保存読取が番組切替後に混ざらない', async () => {
  const f = fixture(); let resolveRead;
  const surface = createNicoTimeshiftSurface({ document: f.doc, parent: f.parent, getLiveId: () => f.doc.body.dataset.active || 'lv123',
    storage: { get: () => new Promise((r) => { resolveRead = r; }) } });
  surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row] });
  f.doc.body.dataset.active = 'lv999'; surface.source({ snapshot: snap() });
  resolveRead({ nls_gift_events_lv123: [{ userId: '123456', itemName: '旧ギフト', point: 10 }] });
  await Promise.resolve(); await Promise.resolve();
  expect(f.parent.textContent).not.toContain('旧ギフト');
  expect(f.parent.textContent).not.toContain('ありがとう！');
});

it('パネルの専用表示は開発用detailsの外へ置く', () => {
  const f = fixture();
  const dev = f.doc.createElement('details'); dev.id = 'devMonitorDetails';
  dev.innerHTML = '<div id="pageCaptureGauge"></div>'; f.parent.appendChild(dev);
  renderNicoTimeshiftPanel({ document: f.doc, liveId: 'lv123', snapshot: snap(), rows: [row], readState: 'storage_ok' });
  const panel = f.parent.querySelector('.nls-ts-surface');
  expect(panel.parentElement).toBe(f.parent);
  expect(panel.nextElementSibling).toBe(dev);
  expect(dev.open).toBe(false);
});

it('初回読取の遅着で新しいギフト/広告通知を巻き戻さない', async () => {
  const f = fixture(); let resolveRead;
  const surface = createNicoTimeshiftSurface({ document: f.doc, parent: f.parent,
    storage: { get: () => new Promise((r) => { resolveRead = r; }) } });
  surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row] });
  surface.storageChanges({ nls_gift_events_lv123: { newValue: [{ userId: '123456', itemName: '新しいギフト', point: 30 }] },
    nls_nicoad_api_ranking_lv123: { newValue: { liveId: 'lv123', lastOk: true, rows: [{ name: '新しい広告', contribution: 300 }] } } }, 'local');
  resolveRead({ nls_gift_events_lv123: [{ userId: '123456', itemName: '古いギフト', point: 10 }],
    nls_nicoad_api_ranking_lv123: { liveId: 'lv123', lastOk: true, rows: [{ name: '古い広告', contribution: 100 }] } });
  await Promise.resolve(); await Promise.resolve();
  expect(f.parent.textContent).toContain('新しいギフト'); expect(f.parent.textContent).toContain('新しい広告');
  expect(f.parent.textContent).not.toContain('古いギフト'); expect(f.parent.textContent).not.toContain('古い広告');
});

it('会場の折りたたみを閉じた状態も、内容更新の後に保持する', () => {
  const f = fixture(); const surface = createNicoTimeshiftSurface({ document: f.doc, parent: f.parent, venue: true });
  surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row] });
  const wrapper = f.parent.querySelector('details'); wrapper.open = false;
  surface.update({ liveId: 'lv123', snapshot: snap(), rows: [row, { ...row, commentNo: '2', text: '新しい本文' }] });
  expect(f.parent.querySelector('details').open).toBe(false);
  expect(f.parent.textContent).toContain('新しい本文');
});
