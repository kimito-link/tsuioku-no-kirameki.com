import { describe, expect, it } from 'vitest';
import {
  ARRIVAL_NOTICE_WINDOW_MS,
  arrivalCaptureKindForSource,
  createArrivalNoticeGate,
  niconicoArrivalSentence,
  stampArrivalCapture
} from './arrivalNoticeRows.js';

const LIKE = '「syn-topic」が好きな1人が来場しました';
const OTHER = '「syn-other」が好きな2人が来場しました';
const DICT = '大百科記事「syn-dict」から1人が来場しました';

describe('arrivalCaptureKindForSource', () => {
  it('公式系と画面系だけを2種に丸め、それ以外は空', () => {
    expect(ARRIVAL_NOTICE_WINDOW_MS).toBe(2000);
    for (const source of ['ndgr', 'ndgr_forward', 'backfill', ' ndgr ']) {
      expect(arrivalCaptureKindForSource(source)).toBe('ndgr');
    }
    for (const source of ['mutation', 'visible', 'deep']) {
      expect(arrivalCaptureKindForSource(source)).toBe('dom');
    }
    for (const source of ['NDGR', 'dom', '', null, 0, 'syn']) {
      expect(arrivalCaptureKindForSource(source)).toBe('');
    }
  });
});

describe('stampArrivalCapture', () => {
  it('来場文にだけ取り込み元を書き、既にある印は上書きしない', () => {
    const kept = { text: LIKE, arrivalCapture: 'dom' };
    const plain = { text: 'syn-line' };
    const fresh = { text: `  ${DICT}  ` };
    const blank = { text: '' };
    const rows = [null, 1, kept, plain, fresh, blank];
    expect(stampArrivalCapture(rows, 'ndgr')).toBe(rows);
    expect(kept.arrivalCapture).toBe('dom');
    expect(plain.arrivalCapture).toBeUndefined();
    expect(fresh.arrivalCapture).toBe('ndgr');
    expect(blank.arrivalCapture).toBeUndefined();
  });

  it('未知の経路と配列でない値はそのまま返す', () => {
    const rows = [{ text: LIKE }];
    expect(stampArrivalCapture(rows, 'syn')).toBe(rows);
    expect(rows[0].arrivalCapture).toBeUndefined();
    expect(stampArrivalCapture(null, 'ndgr')).toBeNull();
    expect(stampArrivalCapture(undefined, 'visible')).toBeUndefined();
  });

  it('画面系の経路は dom を付ける', () => {
    const rows = [{ text: LIKE }];
    stampArrivalCapture(rows, 'visible');
    expect(rows[0].arrivalCapture).toBe('dom');
  });
});

describe('niconicoArrivalSentence', () => {
  it('ニコ生の来場文だけを空白込みで揃える', () => {
    expect(niconicoArrivalSentence(null)).toBe('');
    expect(niconicoArrivalSentence('syn')).toBe('');
    expect(niconicoArrivalSentence({ text: 'syn-line' })).toBe('');
    expect(niconicoArrivalSentence({ text: LIKE, ytPlatform: 'youtube' })).toBe('');
    expect(niconicoArrivalSentence({ text: `  ${LIKE}  `, ytPlatform: ' niconico ' })).toBe(LIKE);
    expect(niconicoArrivalSentence({ text: LIKE })).toBe(LIKE);
  });
});

describe('createArrivalNoticeGate', () => {
  it('来場でない行と、別サービスの行は数えない', () => {
    const gate = createArrivalNoticeGate();
    expect(gate.accept({ text: 'syn-line', capturedAt: 1_000 })).toBe('no');
    expect(gate.accept({ text: LIKE, ytPlatform: 'youtube', capturedAt: 1_000 })).toBe('no');
    expect(gate.accept(null)).toBe('no');
  });

  it('同じ公式メッセージIDは時刻が離れても1回', () => {
    const gate = createArrivalNoticeGate();
    const first = { text: LIKE, capturedAt: 10_000, arrivalCapture: 'ndgr', ndgrMessageId: ' mid-a ' };
    const again = { text: ` ${LIKE} `, capturedAt: 80_000, arrivalCapture: 'ndgr', ndgrMessageId: 'mid-a' };
    expect(gate.accept(first)).toBe('count');
    expect(gate.accept(again)).toBe('dup');
  });

  it('公式と画面が窓の内側なら1回、窓の外は別件数', () => {
    const gate = createArrivalNoticeGate();
    const base = 5_000_000;
    expect(gate.accept({ text: LIKE, capturedAt: base, arrivalCapture: 'ndgr', ndgrMessageId: 'm1' })).toBe('count');
    expect(gate.accept({
      text: LIKE,
      capturedAt: base + ARRIVAL_NOTICE_WINDOW_MS,
      arrivalCapture: 'dom',
      ndgrMessageId: 'm2'
    })).toBe('dup');
    expect(gate.accept({
      text: LIKE,
      capturedAt: base + ARRIVAL_NOTICE_WINDOW_MS + 1,
      arrivalCapture: 'dom',
      ndgrMessageId: 'm3'
    })).toBe('count');
  });

  it('同じ経路の通知は、窓の内側でも別件数', () => {
    const gate = createArrivalNoticeGate();
    const base = 5_000_000;
    expect(gate.accept({ text: LIKE, capturedAt: base, arrivalCapture: 'ndgr', ndgrMessageId: 'm1' })).toBe('count');
    expect(gate.accept({
      text: LIKE,
      capturedAt: base + 100,
      arrivalCapture: 'ndgr',
      ndgrMessageId: 'm4'
    })).toBe('count');
  });

  it('時刻も経路も無い行は、同じ文面でも別件数として残す', () => {
    const gate = createArrivalNoticeGate();
    expect(gate.accept({ text: LIKE })).toBe('count');
    expect(gate.accept({ text: LIKE, capturedAt: 'not-a-time' })).toBe('count');
    expect(gate.accept({ text: OTHER, capturedAt: 1 })).toBe('count');
  });

  it('ISO の時刻でも、経路が違えば窓の内側を1回にする', () => {
    const gate = createArrivalNoticeGate();
    expect(gate.accept({
      text: DICT,
      capturedAt: '2020-01-01T00:00:00.000Z',
      arrivalCapture: 'ndgr',
      ndgrMessageId: 'iso-1'
    })).toBe('count');
    expect(gate.accept({
      text: DICT,
      capturedAt: '2020-01-01T00:00:01.000Z',
      arrivalCapture: 'dom',
      ndgrMessageId: 'iso-2'
    })).toBe('dup');
  });
});
