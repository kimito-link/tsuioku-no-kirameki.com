import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createVenueLiveCommentHandler } from './venueLiveCommentRoute.js';

const NOW = 1700000000123;
const CUR = 'live-synthetic-001';

function makeDeps(opts = {}) {
  const cur = 'cur' in opts ? opts.cur : CUR;
  const speech = 'speech' in opts ? opts.speech : CUR;
  const open = 'open' in opts ? opts.open : true;
  const driven = 'driven' in opts ? opts.driven : true;
  const nowValue = 'nowValue' in opts ? opts.nowValue : NOW;
  const hasFeed = 'feedRows' in opts;
  const deps = {
    currentLiveId: vi.fn(() => cur),
    speechLiveId: vi.fn(() => speech),
    resetSpeechTracking: vi.fn(),
    liveFeedRows: vi.fn((rows) => (hasFeed ? opts.feedRows : rows)),
    processSpeechRows: vi.fn(),
    isOpen: vi.fn(() => open),
    rosterDriven: vi.fn(() => driven),
    now: vi.fn(() => nowValue),
    touchRoster: vi.fn(),
    scheduleRosterCommit: vi.fn(),
  };
  return deps;
}

function expectNoDownstream(deps) {
  expect(deps.speechLiveId).not.toHaveBeenCalled();
  expect(deps.resetSpeechTracking).not.toHaveBeenCalled();
  expect(deps.liveFeedRows).not.toHaveBeenCalled();
  expect(deps.processSpeechRows).not.toHaveBeenCalled();
  expect(deps.isOpen).not.toHaveBeenCalled();
  expect(deps.rosterDriven).not.toHaveBeenCalled();
  expect(deps.now).not.toHaveBeenCalled();
  expect(deps.touchRoster).not.toHaveBeenCalled();
  expect(deps.scheduleRosterCommit).not.toHaveBeenCalled();
}

function expectNoRoster(deps) {
  expect(deps.now).not.toHaveBeenCalled();
  expect(deps.touchRoster).not.toHaveBeenCalled();
  expect(deps.scheduleRosterCommit).not.toHaveBeenCalled();
}

describe('createVenueLiveCommentHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('currentLiveId guard: empty / mismatch returns early', () => {
    it('currentLiveId が空文字のとき他の deps は一切呼ばれない', () => {
      const deps = makeDeps({ cur: '' });
      const handler = createVenueLiveCommentHandler(deps);
      expect(handler('', [{ id: 'row-synthetic-1' }], 'ndgr')).toBeUndefined();
      expect(deps.currentLiveId).toHaveBeenCalledTimes(1);
      expectNoDownstream(deps);
    });

    it('currentLiveId が空文字で incoming が非空でも他の deps は呼ばれない', () => {
      const deps = makeDeps({ cur: '' });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.currentLiveId).toHaveBeenCalledTimes(1);
      expectNoDownstream(deps);
    });

    it('incomingLiveId が current と違うとき他の deps は呼ばれない', () => {
      const deps = makeDeps({ cur: CUR });
      createVenueLiveCommentHandler(deps)('live-synthetic-999', [{ id: 'r1' }], 'ndgr');
      expect(deps.currentLiveId).toHaveBeenCalledTimes(1);
      expectNoDownstream(deps);
    });

    it('incomingLiveId が空文字で current が非空なら不一致として戻る', () => {
      const deps = makeDeps({ cur: CUR });
      createVenueLiveCommentHandler(deps)('', [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });

    it('incomingLiveId が undefined のとき不一致として戻る', () => {
      const deps = makeDeps({ cur: CUR });
      createVenueLiveCommentHandler(deps)(undefined, [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });

    it('incomingLiveId が null のとき不一致として戻る', () => {
      const deps = makeDeps({ cur: CUR });
      createVenueLiveCommentHandler(deps)(null, [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });

    it('大文字小文字だけ違う id は不一致として戻る', () => {
      const deps = makeDeps({ cur: 'Live-Synthetic-001' });
      createVenueLiveCommentHandler(deps)('live-synthetic-001', [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });

    it('末尾スペース付き id は不一致として戻る（trim しない）', () => {
      const deps = makeDeps({ cur: CUR });
      createVenueLiveCommentHandler(deps)(`${CUR} `, [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });

    it('全角 id と半角 id は不一致として戻る', () => {
      const deps = makeDeps({ cur: 'ｌｉｖｅ－００１' });
      createVenueLiveCommentHandler(deps)('live-001', [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });

    it('全角 id 同士が完全一致すれば通る', () => {
      const id = 'ｌｉｖｅ－００１';
      const rows = [{ id: 'r1', text: '合成コメント全角' }];
      const deps = makeDeps({ cur: id, speech: id });
      createVenueLiveCommentHandler(deps)(id, rows);
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(1);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('絵文字入り id が完全一致すれば通る', () => {
      const id = '🎤✨live-synthetic-001';
      const rows = [{ id: 'r1', text: '合成コメント🎤' }];
      const deps = makeDeps({ cur: id, speech: id });
      createVenueLiveCommentHandler(deps)(id, rows);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
      expect(deps.touchRoster).toHaveBeenCalledWith(rows[0], NOW);
    });

    it('絵文字が1つ違う id は不一致として戻る', () => {
      const deps = makeDeps({ cur: '🎤live-001' });
      createVenueLiveCommentHandler(deps)('🎧live-001', [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });

    it('空白のみの id は truthy なので完全一致すれば通る', () => {
      const deps = makeDeps({ cur: '   ', speech: '   ' });
      const rows = [{ id: 'r1' }];
      createVenueLiveCommentHandler(deps)('   ', rows);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('巨大な id（10000文字）が完全一致すれば通る', () => {
      const id = `live-${'x'.repeat(10000)}`;
      const deps = makeDeps({ cur: id, speech: id });
      const rows = [{ id: 'r1' }];
      createVenueLiveCommentHandler(deps)(id, rows);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('巨大な id が1文字違えば戻る', () => {
      const id = `live-${'x'.repeat(10000)}`;
      const deps = makeDeps({ cur: id, speech: id });
      createVenueLiveCommentHandler(deps)(`${id}y`, [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });

    it('数値の incomingLiveId は文字列 current と不一致として戻る', () => {
      const deps = makeDeps({ cur: '123' });
      createVenueLiveCommentHandler(deps)(123, [{ id: 'r1' }]);
      expectNoDownstream(deps);
    });
  });

  describe('speech tracking reset', () => {
    it('speechLiveId が current と同じなら resetSpeechTracking は呼ばれない', () => {
      const deps = makeDeps({ cur: CUR, speech: CUR });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.speechLiveId).toHaveBeenCalledTimes(1);
      expect(deps.resetSpeechTracking).not.toHaveBeenCalled();
    });

    it('speechLiveId が current と違うときだけ resetSpeechTracking(current) を1回呼ぶ', () => {
      const deps = makeDeps({ cur: CUR, speech: 'live-synthetic-old' });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.resetSpeechTracking).toHaveBeenCalledTimes(1);
      expect(deps.resetSpeechTracking).toHaveBeenCalledWith(CUR);
    });

    it('speechLiveId が空文字なら resetSpeechTracking(current) を呼ぶ', () => {
      const deps = makeDeps({ cur: CUR, speech: '' });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.resetSpeechTracking).toHaveBeenCalledTimes(1);
      expect(deps.resetSpeechTracking).toHaveBeenCalledWith(CUR);
    });

    it('speechLiveId が undefined 相当（空文字）でも current で reset する', () => {
      const deps = makeDeps({ cur: CUR, speech: undefined });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.resetSpeechTracking).toHaveBeenCalledWith(CUR);
    });

    it('reset は liveFeedRows より前に呼ばれる', () => {
      const deps = makeDeps({ cur: CUR, speech: 'old-id' });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.resetSpeechTracking.mock.invocationCallOrder[0])
        .toBeLessThan(deps.liveFeedRows.mock.invocationCallOrder[0]);
    });

    it('feedRows が空でも speech が違えば reset は先に1回呼ばれる', () => {
      const deps = makeDeps({ cur: CUR, speech: 'old-id', feedRows: [] });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.resetSpeechTracking).toHaveBeenCalledTimes(1);
      expect(deps.resetSpeechTracking).toHaveBeenCalledWith(CUR);
      expect(deps.processSpeechRows).not.toHaveBeenCalled();
    });
  });

  describe('liveFeedRows / empty feed', () => {
    it('rows をそのまま liveFeedRows に渡す（同一参照）', () => {
      const rows = [{ id: 'r1', text: '合成コメント１' }, { id: 'r2', text: '合成コメント２🎵' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows);
      expect(deps.liveFeedRows).toHaveBeenCalledTimes(1);
      expect(deps.liveFeedRows.mock.calls[0][0]).toBe(rows);
    });

    it('rows が空配列でも liveFeedRows は呼ばれ、その結果が空なら以降は呼ばれない', () => {
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, []);
      expect(deps.liveFeedRows).toHaveBeenCalledTimes(1);
      expect(deps.liveFeedRows).toHaveBeenCalledWith([]);
      expect(deps.processSpeechRows).not.toHaveBeenCalled();
      expect(deps.isOpen).not.toHaveBeenCalled();
      expect(deps.rosterDriven).not.toHaveBeenCalled();
      expectNoRoster(deps);
    });

    it('liveFeedRows が空配列を返したら processSpeechRows も roster 系も呼ばれない', () => {
      const deps = makeDeps({ feedRows: [] });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }, { id: 'r2' }]);
      expect(deps.liveFeedRows).toHaveBeenCalledTimes(1);
      expect(deps.processSpeechRows).not.toHaveBeenCalled();
      expect(deps.isOpen).not.toHaveBeenCalled();
      expect(deps.rosterDriven).not.toHaveBeenCalled();
      expectNoRoster(deps);
    });

    it('liveFeedRows の返り値が processSpeechRows と touchRoster の対象になる（元の rows ではない）', () => {
      const feedRows = [{ id: 'feed-1' }, { id: 'feed-2' }];
      const deps = makeDeps({ feedRows });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'raw-1' }], 'ndgr');
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(1);
      expect(deps.processSpeechRows.mock.calls[0][0]).toBe(feedRows);
      expect(deps.touchRoster).toHaveBeenCalledTimes(2);
      expect(deps.touchRoster.mock.calls[0][0]).toBe(feedRows[0]);
      expect(deps.touchRoster.mock.calls[1][0]).toBe(feedRows[1]);
    });

    it('rows が undefined でも liveFeedRows にそのまま渡される', () => {
      const deps = makeDeps({ feedRows: [] });
      createVenueLiveCommentHandler(deps)(CUR, undefined);
      expect(deps.liveFeedRows).toHaveBeenCalledWith(undefined);
      expect(deps.processSpeechRows).not.toHaveBeenCalled();
    });

    it('rows が null でも liveFeedRows にそのまま渡される', () => {
      const deps = makeDeps({ feedRows: [] });
      createVenueLiveCommentHandler(deps)(CUR, null);
      expect(deps.liveFeedRows).toHaveBeenCalledWith(null);
      expect(deps.processSpeechRows).not.toHaveBeenCalled();
    });
  });

  describe('processSpeechRows and source normalisation', () => {
    it('行があれば processSpeechRows(feedRows, "live", source) を1回呼ぶ', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, 'ndgr');
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(1);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', 'ndgr');
    });

    it('source を省くと "" が渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('source が undefined のとき "" が渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, undefined);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('source が null のとき "" が渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, null);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('source が 0 のとき "" が渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, 0);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('source が false のとき "" が渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, false);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('source が空文字のとき "" が渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, '');
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '');
    });

    it('source が "ndgr" のときそのまま渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, 'ndgr');
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', 'ndgr');
    });

    it('source が数値 123 のとき文字列 "123" が渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, 123);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '123');
    });

    it('source が true のとき文字列 "true" が渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, true);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', 'true');
    });

    it('全角 source はそのまま渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, 'ｎｄｇｒ全角');
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', 'ｎｄｇｒ全角');
    });

    it('絵文字 source はそのまま渡る', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, '🎤✨');
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', '🎤✨');
    });

    it('巨大な source（10000文字）はそのまま渡る', () => {
      const source = 's'.repeat(10000);
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows, source);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', source);
    });

    it('閉会場（isOpen false）でも processSpeechRows までは必ず呼ばれる', () => {
      const rows = [{ id: 'r1' }];
      const deps = makeDeps({ open: false });
      createVenueLiveCommentHandler(deps)(CUR, rows, 'ndgr');
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(1);
      expect(deps.processSpeechRows).toHaveBeenCalledWith(rows, 'live', 'ndgr');
    });
  });

  describe('roster gating and ordering', () => {
    it('isOpen が false なら processSpeechRows のあと roster 系は呼ばれない', () => {
      const deps = makeDeps({ open: false, driven: true });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(1);
      expect(deps.isOpen).toHaveBeenCalledTimes(1);
      expectNoRoster(deps);
    });

    it('isOpen が false なら短絡で rosterDriven は呼ばれない', () => {
      const deps = makeDeps({ open: false, driven: true });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.rosterDriven).not.toHaveBeenCalled();
    });

    it('rosterDriven が false なら processSpeechRows のあと roster 系は呼ばれない', () => {
      const deps = makeDeps({ open: true, driven: false });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(1);
      expect(deps.isOpen).toHaveBeenCalledTimes(1);
      expect(deps.rosterDriven).toHaveBeenCalledTimes(1);
      expectNoRoster(deps);
    });

    it('isOpen と rosterDriven の両方が false でも roster 系は呼ばれない', () => {
      const deps = makeDeps({ open: false, driven: false });
      createVenueLiveCommentHandler(deps)(CUR, [{ id: 'r1' }]);
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(1);
      expectNoRoster(deps);
    });

    it('両方 true なら now を1回だけ呼び、各行に同じ時刻で touchRoster し、最後に scheduleRosterCommit を1回呼ぶ', () => {
      const rows = [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }];
      const deps = makeDeps({ open: true, driven: true, nowValue: NOW });
      createVenueLiveCommentHandler(deps)(CUR, rows);
      expect(deps.now).toHaveBeenCalledTimes(1);
      expect(deps.now).toHaveBeenCalledWith();
      expect(deps.touchRoster).toHaveBeenCalledTimes(3);
      expect(deps.touchRoster).toHaveBeenNthCalledWith(1, rows[0], NOW);
      expect(deps.touchRoster).toHaveBeenNthCalledWith(2, rows[1], NOW);
      expect(deps.touchRoster).toHaveBeenNthCalledWith(3, rows[2], NOW);
      expect(deps.scheduleRosterCommit).toHaveBeenCalledTimes(1);
      expect(deps.scheduleRosterCommit).toHaveBeenCalledWith();
    });

    it('呼び出し順: processSpeechRows < now < touchRoster(各行) < scheduleRosterCommit', () => {
      const rows = [{ id: 'r1' }, { id: 'r2' }];
      const deps = makeDeps({ open: true, driven: true });
      createVenueLiveCommentHandler(deps)(CUR, rows, 'ndgr');
      const oProcess = deps.processSpeechRows.mock.invocationCallOrder[0];
      const oNow = deps.now.mock.invocationCallOrder[0];
      const oTouch1 = deps.touchRoster.mock.invocationCallOrder[0];
      const oTouch2 = deps.touchRoster.mock.invocationCallOrder[1];
      const oCommit = deps.scheduleRosterCommit.mock.invocationCallOrder[0];
      expect(oProcess).toBeLessThan(oNow);
      expect(oNow).toBeLessThan(oTouch1);
      expect(oTouch1).toBeLessThan(oTouch2);
      expect(oTouch2).toBeLessThan(oCommit);
    });

    it('1行だけでも now 1回・touchRoster 1回・scheduleRosterCommit 1回', () => {
      const rows = [{ id: 'only-1', text: '合成のみ１件🎵' }];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows);
      expect(deps.now).toHaveBeenCalledTimes(1);
      expect(deps.touchRoster).toHaveBeenCalledTimes(1);
      expect(deps.touchRoster).toHaveBeenCalledWith(rows[0], NOW);
      expect(deps.scheduleRosterCommit).toHaveBeenCalledTimes(1);
    });

    it('now が 0 を返してもその 0 が全行に渡る', () => {
      const rows = [{ id: 'r1' }, { id: 'r2' }];
      const deps = makeDeps({ nowValue: 0 });
      createVenueLiveCommentHandler(deps)(CUR, rows);
      expect(deps.touchRoster).toHaveBeenNthCalledWith(1, rows[0], 0);
      expect(deps.touchRoster).toHaveBeenNthCalledWith(2, rows[1], 0);
      expect(deps.scheduleRosterCommit).toHaveBeenCalledTimes(1);
    });

    it('now が巨大な値を返してもその値が全行に渡る', () => {
      const big = Number.MAX_SAFE_INTEGER;
      const rows = [{ id: 'r1' }, { id: 'r2' }];
      const deps = makeDeps({ nowValue: big });
      createVenueLiveCommentHandler(deps)(CUR, rows);
      expect(deps.touchRoster).toHaveBeenNthCalledWith(1, rows[0], big);
      expect(deps.touchRoster).toHaveBeenNthCalledWith(2, rows[1], big);
    });

    it('巨大な行数（1000行）でも now は1回、touchRoster は1000回、commit は1回', () => {
      const rows = Array.from({ length: 1000 }, (_, i) => ({ id: `r-${i}`, text: `合成コメント${i}` }));
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows);
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(1);
      expect(deps.now).toHaveBeenCalledTimes(1);
      expect(deps.touchRoster).toHaveBeenCalledTimes(1000);
      expect(deps.touchRoster.mock.calls[0]).toEqual([rows[0], NOW]);
      expect(deps.touchRoster.mock.calls[999]).toEqual([rows[999], NOW]);
      expect(deps.scheduleRosterCommit).toHaveBeenCalledTimes(1);
      const oLastTouch = deps.touchRoster.mock.invocationCallOrder[999];
      const oCommit = deps.scheduleRosterCommit.mock.invocationCallOrder[0];
      expect(oLastTouch).toBeLessThan(oCommit);
    });

    it('全角・絵文字を含む行もそのまま touchRoster に渡る', () => {
      const rows = [
        { id: 'r-zen', text: '合成コメント全角テスト' },
        { id: 'r-emoji', text: '合成コメント🎤✨🎵' },
        { id: 'r-empty', text: '' },
      ];
      const deps = makeDeps({});
      createVenueLiveCommentHandler(deps)(CUR, rows);
      expect(deps.touchRoster).toHaveBeenCalledTimes(3);
      expect(deps.touchRoster.mock.calls[0][0]).toBe(rows[0]);
      expect(deps.touchRoster.mock.calls[1][0]).toBe(rows[1]);
      expect(deps.touchRoster.mock.calls[2][0]).toBe(rows[2]);
    });

    it('ハンドラを2回呼ぶと各回で独立に処理され commit も2回になる', () => {
      const deps = makeDeps({});
      const handler = createVenueLiveCommentHandler(deps);
      handler(CUR, [{ id: 'r1' }]);
      handler(CUR, [{ id: 'r2' }]);
      expect(deps.currentLiveId).toHaveBeenCalledTimes(2);
      expect(deps.processSpeechRows).toHaveBeenCalledTimes(2);
      expect(deps.now).toHaveBeenCalledTimes(2);
      expect(deps.touchRoster).toHaveBeenCalledTimes(2);
      expect(deps.scheduleRosterCommit).toHaveBeenCalledTimes(2);
    });
  });
});