import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  VENUE_DRAG_THRESHOLD_PX,
  VENUE_TOUCH_DRAG_THRESHOLD_PX,
  initVenueDragState,
  beginVenueDrag,
  updateVenueDrag,
  endVenueDrag,
  resolveVenueTapTarget,
  canOpenVenueSpeechPanel
} from './venueDragScroll.js';

describe('venueDragScroll', () => {
  it('初期状態は非アクティブ', () => {
    const s = initVenueDragState();
    expect(s.active).toBe(false);
    expect(s.moved).toBe(false);
  });

  it('beginVenueDrag で基準を記録する', () => {
    const s = beginVenueDrag(300, 50);
    expect(s.active).toBe(true);
    expect(s.startY).toBe(300);
    expect(s.startScrollTop).toBe(50);
    expect(s.moved).toBe(false);
  });

  it('下にドラッグすると scrollTop が減る(上のコンテンツが見える=指追従)', () => {
    const s = beginVenueDrag(300, 100);
    const { scrollTop } = updateVenueDrag(s, 340, 500); // 40px 下へ
    expect(scrollTop).toBe(60); // 100 - 40
  });

  it('上にドラッグすると scrollTop が増える', () => {
    const s = beginVenueDrag(300, 100);
    const { scrollTop } = updateVenueDrag(s, 260, 500); // 40px 上へ
    expect(scrollTop).toBe(140); // 100 + 40
  });

  it('scrollTop は 0..max にクランプされる', () => {
    const s = beginVenueDrag(300, 10);
    // 大きく下へ → 0 未満にならない
    expect(updateVenueDrag(s, 600, 500).scrollTop).toBe(0);
    const s2 = beginVenueDrag(300, 480);
    // 大きく上へ → max(500) を超えない
    expect(updateVenueDrag(s2, 0, 500).scrollTop).toBe(500);
  });

  it('閾値未満の移動は moved=false(クリック扱い・リンクを潰さない)', () => {
    const s = beginVenueDrag(300, 100);
    const r = updateVenueDrag(s, 303, 500); // 3px だけ
    expect(r.state.moved).toBe(false);
    expect(VENUE_DRAG_THRESHOLD_PX).toBe(6);
  });

  it('閾値以上の移動で moved=true(以後リンククリック抑止)', () => {
    const s = beginVenueDrag(300, 100);
    const r = updateVenueDrag(s, 310, 500); // 10px
    expect(r.state.moved).toBe(true);
  });

  it('moved は一度立つと維持される(戻しても)', () => {
    let s = beginVenueDrag(300, 100);
    s = updateVenueDrag(s, 320, 500).state; // moved=true
    const r = updateVenueDrag(s, 301, 500); // 1px に戻る
    expect(r.state.moved).toBe(true);
  });

  it('endVenueDrag: ドラッグした後は wasDrag=true・状態リセット', () => {
    let s = beginVenueDrag(300, 100);
    s = updateVenueDrag(s, 320, 500).state;
    const { state, wasDrag } = endVenueDrag(s);
    expect(wasDrag).toBe(true);
    expect(state.active).toBe(false);
  });

  it('endVenueDrag: ほぼ動かさず離した(クリック)は wasDrag=false', () => {
    let s = beginVenueDrag(300, 100);
    s = updateVenueDrag(s, 302, 500).state; // 2px
    const { wasDrag } = endVenueDrag(s);
    expect(wasDrag).toBe(false);
  });

  it('非アクティブ state への update は安全', () => {
    const r = updateVenueDrag(initVenueDragState(), 300, 500);
    expect(r.scrollTop).toBe(0);
  });

  it('タッチ操作は短い指ブレ(10px)ではドラッグ扱いせずタップを通し、しきい値以上(16px)でドラッグ判定する', () => {
    expect(VENUE_TOUCH_DRAG_THRESHOLD_PX).toBeGreaterThan(VENUE_DRAG_THRESHOLD_PX);
    let s = beginVenueDrag(300, 100, 'touch');
    s = updateVenueDrag(s, 310, 500).state; // 10px 指ブレ
    expect(s.moved).toBe(false);
    expect(endVenueDrag(s).wasDrag).toBe(false);

    let s2 = beginVenueDrag(300, 100, 'touch');
    s2 = updateVenueDrag(s2, 316, 500).state; // 16px スクロール
    expect(s2.moved).toBe(true);
    expect(endVenueDrag(s2).wasDrag).toBe(true);
  });

  it('resolveVenueTapTarget: uid が空でも名前やコメントがあれば解決し、すべて空なら null', () => {
    const tap = resolveVenueTapTarget(null, { uid: '', displayName: '匿名ゲスト', lastText: 'こんにちは' }, { uid: '', name: '' });
    expect(tap).toEqual({
      uid: '',
      displayName: '匿名ゲスト',
      fallbackTexts: ['こんにちは'],
      fallbackMetas: undefined
    });
    expect(canOpenVenueSpeechPanel(tap)).toBe(true);
    expect(resolveVenueTapTarget(null, null, { uid: '', name: '' })).toBeNull();
    expect(canOpenVenueSpeechPanel({ uid: '', displayName: '', fallbackTexts: [] })).toBe(false);
  });

  it('venueBar.js がタッチ判定と空 uid フォールバックを配線し 7555 行以内に収まっている', () => {
    const src = readFileSync(new URL('../extension/venueBar.js', import.meta.url), 'utf8');
    const drag = readFileSync(new URL('../extension/venueSeatDrag.js', import.meta.url), 'utf8');
    expect(src.split('\n').length).toBeLessThanOrEqual(7555);
    expect(drag).toContain('beginVenueDrag(e.clientY, seatsHost.scrollTop, e.pointerType)');
    expect(drag).toContain("addEventListener('dragstart'");
    expect(drag).toContain('setPointerCapture(e.pointerId)');
    expect(src).toContain('resolveVenueTapTarget(anchorEl, data,');
    expect(src).toContain('canOpenVenueSpeechPanel(who)');
  });
});

describe('venueKeyScrollDelta(マウスなしで会場を動かす)', () => {
  it('矢印は1段ぶん・PageUp/Down は見えている高さの9割・Home/End は端まで', async () => {
    const { venueKeyScrollDelta, VENUE_KEY_STEP_PX } = await import('./venueDragScroll.js');
    expect(venueKeyScrollDelta('ArrowDown', 300)).toBe(VENUE_KEY_STEP_PX);
    expect(venueKeyScrollDelta('ArrowUp', 300)).toBe(-VENUE_KEY_STEP_PX);
    expect(venueKeyScrollDelta('PageDown', 300)).toBe(270);
    expect(venueKeyScrollDelta('PageUp', 50)).toBe(-VENUE_KEY_STEP_PX);
    expect(venueKeyScrollDelta('End', 300)).toBe(Infinity);
    expect(venueKeyScrollDelta('Home', 300)).toBe(-Infinity);
  });
  it('会場を動かさないキーは null(ページ側に任せる)', async () => {
    const { venueKeyScrollDelta } = await import('./venueDragScroll.js');
    expect(venueKeyScrollDelta('ArrowLeft', 300)).toBeNull();
    expect(venueKeyScrollDelta('a', 300)).toBeNull();
    expect(venueKeyScrollDelta(' ', 300)).toBeNull();
  });
});
