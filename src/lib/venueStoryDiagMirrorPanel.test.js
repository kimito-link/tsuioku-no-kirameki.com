/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { captureStoryDiagBreakdown } from './storyAvatarDiagLine.js';
import { renderVenueStoryDiagMirrorPanel } from './venueStoryDiagMirrorPanel.js';

const SNAP = {
  liveId: 'lv123',
  capturedAt: 10_000,
  total: 12,
  withUid: 10,
  withAvatar: 9,
  uniqueAvatar: 8,
  resolvedAvatar: 7,
  resolvedUniqueAvatar: 6,
  selfShown: 0,
  selfSaved: 0,
  selfPending: 0,
  selfPendingMatched: 0,
  interceptItems: 2,
  interceptWithUid: 2,
  interceptWithAvatar: 1,
  mergedPatched: 1,
  mergedUidReplaced: 0,
  stripped: 0,
  interceptMapOnPage: 4,
  interceptExportRows: 3,
  interceptExportCode: 'ok',
  interceptExportDetail: '',
  userLaneDeduped: 9,
  userLaneTier3: 3,
  userLaneTier2: 4,
  userLaneTier1: 2,
  userLaneStrongNick: 5,
  userLanePersonalThumb: 6
};

SNAP.breakdown = captureStoryDiagBreakdown(SNAP.total, SNAP);

describe('renderVenueStoryDiagMirrorPanel', () => {
  it('同一 snap の再描画は innerHTML を触らない(diff-skip)', () => {
    const host = document.createElement('div');
    const first = renderVenueStoryDiagMirrorPanel(host, SNAP, {
      liveId: 'lv123',
      nowMs: 14_000,
      lastSig: ''
    });
    const html = host.innerHTML;
    const second = renderVenueStoryDiagMirrorPanel(host, SNAP, {
      liveId: 'lv123',
      nowMs: 14_000,
      lastSig: first.sig
    });

    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    expect(host.hidden).toBe(false);
    expect(host.innerHTML).toBe(html);
    expect(host.textContent).toContain('記録の状態 (4秒前)');
    expect(host.innerHTML).toContain('nl-story-diag--compact');
    expect(host.innerHTML).not.toContain('nl-story-diag--verbose');
    expect(host.textContent).not.toContain('ユーザーレーンの候補');
    expect(host.textContent).not.toContain('ユーザーID');
  });

  it('YouTube の会場でも記録件数だけを表示する', () => {
    const host = document.createElement('div');
    const youtube = { ...SNAP, liveId: 'yt:video123', platform: 'youtube' };
    renderVenueStoryDiagMirrorPanel(host, youtube, {
      liveId: 'yt:video123',
      nowMs: 14_000,
      lastSig: ''
    });
    expect(host.textContent).toContain('12');
    expect(host.textContent).not.toContain('内訳');
    expect(host.textContent).not.toContain('ユーザーレーンの候補');
  });

  it('liveId が会場対象配信と不一致なら非表示(panelSummary 未指定=挙動不変)', () => {
    const host = document.createElement('div');
    host.innerHTML = '<p>old</p>';
    host.hidden = false;
    const result = renderVenueStoryDiagMirrorPanel(host, SNAP, {
      liveId: 'lv999',
      nowMs: 14_000,
      lastSig: 'old'
    });

    expect(result.sig).toBe('__hidden__');
    expect(result.changed).toBe(true);
    expect(host.hidden).toBe(true);
    expect(host.innerHTML).toBe('');
  });

  it('鏡が無くても panelSummary(件数の正本)があれば件数行だけ描画する(story-diag-realtime-sync §C-3)', () => {
    const host = document.createElement('div');
    const result = renderVenueStoryDiagMirrorPanel(host, null, {
      liveId: 'lv123',
      nowMs: 14_000,
      lastSig: '',
      panelSummary: { liveId: 'lv123', recordedCount: 400, updatedAt: 12_000 }
    });

    expect(result.changed).toBe(true);
    expect(host.hidden).toBe(false);
    expect(host.innerHTML).toContain('記録している応援コメント <strong>400</strong> 件です');
    expect(host.innerHTML).not.toContain('nl-story-diag--verbose');
    expect(host.textContent).not.toContain('内訳');
  });

  it('鏡が別配信でも panelSummary が現配信一致なら件数行だけ描画する', () => {
    const host = document.createElement('div');
    const result = renderVenueStoryDiagMirrorPanel(host, SNAP, {
      liveId: 'lv999',
      nowMs: 14_000,
      lastSig: '',
      panelSummary: { liveId: 'lv999', recordedCount: 55, updatedAt: 13_000 }
    });

    expect(result.changed).toBe(true);
    expect(host.hidden).toBe(false);
    expect(host.innerHTML).toContain('記録している応援コメント <strong>55</strong> 件です');
  });

  it('panelSummary も鏡も無ければ従来通り非表示', () => {
    const host = document.createElement('div');
    host.innerHTML = '<p>old</p>';
    host.hidden = false;
    const result = renderVenueStoryDiagMirrorPanel(host, null, {
      liveId: 'lv123',
      nowMs: 14_000,
      lastSig: 'old',
      panelSummary: null
    });

    expect(result.sig).toBe('__hidden__');
    expect(host.hidden).toBe(true);
    expect(host.innerHTML).toBe('');
  });

  it('鏡の total が小さい数でも、同じ配信の件数の正本(panel summary)があれば件数はそちらを出す(会場の数字が 25,302→1 と跳ねた件)', () => {
    const host = document.createElement('div');
    const panelSummary = { liveId: 'lv123', recordedCount: 25302, updatedAt: 13_000 };
    renderVenueStoryDiagMirrorPanel(host, { ...SNAP, total: 25302 }, { liveId: 'lv123', nowMs: 14_000, lastSig: '', panelSummary });
    const big = host.querySelector('.nl-story-diag--compact .nl-story-diag__lead')?.textContent || '';
    for (const small of [1, 7, 79]) {
      renderVenueStoryDiagMirrorPanel(host, { ...SNAP, total: small }, { liveId: 'lv123', nowMs: 14_000, lastSig: '', panelSummary });
      expect(host.querySelector('.nl-story-diag--compact .nl-story-diag__lead')?.textContent).toBe(big);
    }
    expect(big).toMatch(/25,?302/);
    // 正本が別配信なら鏡のまま
    renderVenueStoryDiagMirrorPanel(host, { ...SNAP, total: 7 }, { liveId: 'lv123', nowMs: 14_000, lastSig: '', panelSummary: { ...panelSummary, liveId: 'lv999' } });
    expect(host.querySelector('.nl-story-diag--compact .nl-story-diag__lead')?.textContent).toMatch(/ 7 /);
  });
});

it('正本の件数だけを表示し、確認対象やユーザー情報の内訳を出さない', () => {
  const host = document.createElement('div');
  const breakdown = { total: 1, withUid: 1, withAvatar: 0, uniqueAvatar: 0, resolvedAvatar: 0, resolvedUniqueAvatar: 0 };
  renderVenueStoryDiagMirrorPanel(host, { ...SNAP, total: 1, withUid: 99, breakdown }, {
    liveId: 'lv123', nowMs: 14000, panelSummary: { liveId: 'lv123', recordedCount: 12894, updatedAt: 13000 },
  });
  expect(host.textContent).toContain('12894');
  expect(host.textContent).not.toContain('今回確認した');
  expect(host.textContent).not.toContain('ユーザーID');
  expect(host.textContent).not.toContain('ユーザーレーンの候補');
});
