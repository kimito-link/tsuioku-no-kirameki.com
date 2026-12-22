import { describe, expect, it } from 'vitest';
import {
  isServerCommentRow,
  mergeNdgrIntoDomRow,
  preferNdgrTextForSameNo
} from './commentRecord.js';

const DOM = {
  id: 'row-syn-1',
  commentNo: '11',
  text: 'syn-dom-line',
  userId: 'u-dom',
  nickname: 'handle-dom',
  avatarUrl: 'https://cdn.example.test/dom.png',
  arrivalCapture: 'dom',
  ndgrUpgrade: true
};

describe('isServerCommentRow', () => {
  it('公式の印・vpos・画面の印で通信の行かを分ける', () => {
    expect(isServerCommentRow(null)).toBe(false);
    expect(isServerCommentRow(undefined)).toBe(false);
    expect(isServerCommentRow({})).toBe(false);
    expect(isServerCommentRow({ arrivalCapture: 'ndgr' })).toBe(true);
    expect(isServerCommentRow({ ndgrUpgrade: true })).toBe(true);
    expect(isServerCommentRow({ arrivalCapture: 'dom', vpos: 10 })).toBe(false);
    expect(isServerCommentRow({ vpos: 0 })).toBe(true);
    expect(isServerCommentRow({ vpos: '4' })).toBe(true);
    expect(isServerCommentRow({ vpos: 1.5 })).toBe(false);
    expect(isServerCommentRow({ vpos: -1 })).toBe(false);
    expect(isServerCommentRow({ vpos: '' })).toBe(false);
    expect(isServerCommentRow({ arrivalCapture: 'syn', vpos: 3 })).toBe(true);
  });
});

describe('mergeNdgrIntoDomRow', () => {
  it('通信にある本文・人・時刻を重ね、画面の id は残す', () => {
    const ndgr = {
      text: '  syn-ndgr-line  ',
      userId: ' u-ndgr ',
      nickname: ' handle-ndgr ',
      avatarUrl: ' https://cdn.example.test/ndgr.png ',
      vpos: 0,
      is184: 1,
      accountStatus: 0,
      capturedAt: '1700000000000',
      ndgrMessageId: ' mid-syn ',
      avatarObserved: 1,
      selfPosted: 1
    };
    const out = mergeNdgrIntoDomRow(DOM, ndgr);
    expect(out).toMatchObject({
      id: 'row-syn-1',
      commentNo: '11',
      text: 'syn-ndgr-line',
      userId: 'u-ndgr',
      nickname: ' handle-ndgr ',
      avatarUrl: 'https://cdn.example.test/ndgr.png',
      vpos: 0,
      is184: true,
      accountStatus: 0,
      capturedAt: 1700000000000,
      ndgrMessageId: 'mid-syn',
      avatarObserved: true,
      selfPosted: true,
      arrivalCapture: 'ndgr'
    });
    expect(out.ndgrUpgrade).toBeUndefined();
    expect(DOM.arrivalCapture).toBe('dom');
    expect(DOM.ndgrUpgrade).toBe(true);
    expect(DOM.text).toBe('syn-dom-line');
  });

  it('通信に無い欄は画面の値のまま、使えない顔と時刻は捨てる', () => {
    const out = mergeNdgrIntoDomRow(DOM, {
      text: '   ',
      userId: '  ',
      nickname: '  ',
      avatarUrl: 'javascript:syn',
      vpos: null,
      is184: 0,
      accountStatus: null,
      capturedAt: 0,
      ndgrMessageId: '  ',
      avatarObserved: 0,
      selfPosted: 0
    });
    expect(out.text).toBe('syn-dom-line');
    expect(out.userId).toBe('u-dom');
    expect(out.nickname).toBe('handle-dom');
    expect(out.avatarUrl).toBe('https://cdn.example.test/dom.png');
    expect(out.vpos).toBeUndefined();
    expect(out.is184).toBeUndefined();
    expect(out.accountStatus).toBeUndefined();
    expect(out.capturedAt).toBeUndefined();
    expect(out.ndgrMessageId).toBeUndefined();
    expect(out.avatarObserved).toBeUndefined();
    expect(out.selfPosted).toBeUndefined();
    expect(out.arrivalCapture).toBe('ndgr');
  });

  it('通信の行が無いときは画面の写しに公式の印だけ付ける', () => {
    const out = mergeNdgrIntoDomRow(DOM, null);
    expect(out.text).toBe('syn-dom-line');
    expect(out.arrivalCapture).toBe('ndgr');
    expect(out.ndgrUpgrade).toBeUndefined();
    expect(mergeNdgrIntoDomRow(null, { text: 'syn-only', vpos: 2 }).text).toBe('syn-only');
  });
});

describe('preferNdgrTextForSameNo', () => {
  it('画面の行に、本文のある通信の行が来たときだけ重ねる', () => {
    const existing = { ...DOM, ndgrUpgrade: undefined };
    delete existing.ndgrUpgrade;
    const merged = preferNdgrTextForSameNo(existing, { text: 'syn-server', vpos: 8, userId: 'u-server' });
    expect(merged).toMatchObject({
      id: 'row-syn-1',
      text: 'syn-server',
      userId: 'u-server',
      vpos: 8,
      arrivalCapture: 'ndgr'
    });
    expect(existing.text).toBe('syn-dom-line');
    expect(existing.arrivalCapture).toBe('dom');
  });

  it('通信でない行・既に通信の行・空の本文は重ねない', () => {
    const dom = { text: 'syn-dom-line', arrivalCapture: 'dom' };
    expect(preferNdgrTextForSameNo(dom, { text: 'syn-dom-2', arrivalCapture: 'dom' })).toBeNull();
    expect(preferNdgrTextForSameNo(dom, null)).toBeNull();
    expect(preferNdgrTextForSameNo({ text: 'syn-server', vpos: 1 }, { text: 'syn-next', vpos: 2 })).toBeNull();
    expect(preferNdgrTextForSameNo(dom, { text: '   ', vpos: 4, ndgrUpgrade: true })).toBeNull();
    expect(preferNdgrTextForSameNo(null, { text: 'syn-server', arrivalCapture: 'ndgr' }).text).toBe('syn-server');
  });
});
