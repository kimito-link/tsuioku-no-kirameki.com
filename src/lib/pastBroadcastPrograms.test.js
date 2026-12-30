// 「過去の配信と比べる」で、ch…(チャンネル放送)の保存キーを番組ごとに分けて、日付の付いた名前で出す。
//   ch… の保存キー(例 ch2525)には毎週の番組が積まれる。旧: 今の配信が ch… だと前の週が 1 つも出ず、
//   今の配信が lv… だと ch… の何週分もが「1 回の配信」として混ざって出ていた(12 コメントが数番組の合計)。
//   記録は書き換えない。見せる側で番組ごとに分け、「ch2525 12/15」(同じ日に 2 つなら時刻も)と名付ける。
import { describe, expect, it } from 'vitest';
import {
  broadcastProgramLabel,
  compactBroadcastLabel,
  splitPastBroadcastPrograms
} from './broadcastSessionRows.js';
import { readEarlierBroadcasts } from './pastSameBroadcasterLiveIds.js';

const MIN = 60_000;
/** JST の日時 → epoch ms */
const jst = (/** @type {string} */ s) => new Date(`${s}+09:00`).getTime();

/**
 * 保存されているコメントと同じ形(nls_comments_<key> の 1 行)。1 番組 10 分おきに n 件。
 * @param {string} key
 * @param {string} startJst
 * @param {number} n
 * @param {string} tag
 */
function program(key, startJst, n, tag) {
  const start = jst(startJst);
  return Array.from({ length: n }, (_, i) => ({
    id: `${tag}-${i}`,
    liveId: key,
    commentNo: String(i + 1),
    text: `${tag} こんばんは${i}`,
    userId: `9100${i % 3}`,
    nickname: `応援${i % 3}`,
    capturedAt: start + i * 10 * MIN
  }));
}

// ch2525: 毎週月曜 21:00 の番組 3 回分(12/8・12/15・12/22)。12/22 が今週(今の配信)
const CH = 'ch2525';
const chWeeks = [
  ...program(CH, '2026-12-08T21:00:00', 4, 'w1'),
  ...program(CH, '2026-12-15T21:00:00', 5, 'w2'),
  ...program(CH, '2026-12-22T21:00:00', 3, 'w3')
];

describe('broadcastProgramLabel(番組の名前は 1 か所で作る)', () => {
  it('保存キー + 始まった日(日本時間の M/D)', () => {
    expect(broadcastProgramLabel(CH, jst('2026-12-15T21:00:00'))).toBe('ch2525 12/15');
  });
  it('同じ日に 2 つあるときは始まった時刻も付ける', () => {
    expect(broadcastProgramLabel(CH, jst('2026-12-15T21:00:00'), true)).toBe('ch2525 12/15 21:00');
  });
  it('日付は日本時間で数える(UTC では前の日の 00:30 JST)', () => {
    expect(broadcastProgramLabel(CH, jst('2026-12-15T00:30:00'), true)).toBe('ch2525 12/15 00:30');
  });
  it('年を付けるときは「年/月/日」', () => {
    expect(broadcastProgramLabel(CH, jst('2025-12-22T21:00:00'), false, true)).toBe('ch2525 2025/12/22');
    expect(broadcastProgramLabel(CH, jst('2025-12-22T21:00:00'), true, true)).toBe('ch2525 2025/12/22 21:00');
  });
  it('始まりが分からなければ保存キーのまま', () => {
    expect(broadcastProgramLabel(CH, 0)).toBe('ch2525');
  });
});

describe('splitPastBroadcastPrograms(ch… を番組ごとに分ける・表示用)', () => {
  it('今の配信が lv… のとき、ch… の何週分もを 1 つに混ぜず、番組ごとに新しい順で出す', () => {
    const lv = program('lv349000001', '2026-12-20T20:00:00', 2, 'lv');
    const out = splitPastBroadcastPrograms([{ liveId: CH, comments: chWeeks }, { liveId: 'lv349000001', comments: lv }], 'lv350000001');
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 12/22', 'ch2525 12/15', 'ch2525 12/8', 'lv349000001']);
    expect(out.map((b) => b.comments.length)).toEqual([3, 5, 4, 2]);
    // lv… は受け取ったものをそのまま
    expect(out[3].comments).toBe(lv);
  });
  it('今の配信が同じ ch… のとき、今の番組(最新)は過去に入れない', () => {
    const out = splitPastBroadcastPrograms([{ liveId: CH, comments: chWeeks }], 'CH2525');
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 12/15', 'ch2525 12/8']);
  });
  it('ch2525 と ch25250 は別のキー(前の文字が同じでも今の番組を外さない)', () => {
    const other = program('ch25250', '2026-12-21T19:00:00', 2, 'x');
    const out = splitPastBroadcastPrograms([{ liveId: 'ch25250', comments: other }], CH);
    expect(out.map((b) => b.liveId)).toEqual(['ch25250 12/21']);
  });
  it('同じ日に 2 つの番組があれば、どちらにも始まった時刻を付ける', () => {
    const sameDay = [...program(CH, '2026-12-15T10:00:00', 2, 'am'), ...program(CH, '2026-12-15T21:00:00', 2, 'pm'), ...program(CH, '2026-12-08T21:00:00', 1, 'w')];
    const out = splitPastBroadcastPrograms([{ liveId: CH, comments: sameDay }], 'lv1');
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 12/15 21:00', 'ch2525 12/15 10:00', 'ch2525 12/8']);
  });
  it('1 年前の同じ日付の番組と同じ名前にしない(年の違う 12/22 は年を付けて分ける・今年だけの名前は今までどおり)', () => {
    // ch… の保存コメントは消さずに積まれる(commentDb は通常運用で消さない)ので、1 年以上前の週も同じキーに残る
    const twoYears = [
      ...program(CH, '2025-12-22T21:00:00', 2, 'lastyear'),
      ...program(CH, '2026-12-15T21:00:00', 2, 'w2'),
      ...program(CH, '2026-12-22T21:00:00', 3, 'thisyear')
    ];
    const out = splitPastBroadcastPrograms([{ liveId: CH, comments: twoYears }], 'lv1');
    // 直す前は ['ch2525 12/22 21:00', 'ch2525 12/15', 'ch2525 12/22 21:00'](月/日だけで「同じ日」とみなし、名前が同じ)
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 2026/12/22', 'ch2525 12/15', 'ch2525 2025/12/22']);
    expect(out.map((b) => b.comments.length)).toEqual([3, 2, 2]);
  });
  it('年の違う同じ日付と、同じ年の同じ日の 2 番組が重なっても、名前が全部ちがう', () => {
    const rows = [
      ...program(CH, '2025-12-22T21:00:00', 1, 'ly'),
      ...program(CH, '2026-12-22T10:00:00', 1, 'am'),
      ...program(CH, '2026-12-22T21:00:00', 1, 'pm')
    ];
    const out = splitPastBroadcastPrograms([{ liveId: CH, comments: rows }], 'lv1');
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 2026/12/22 21:00', 'ch2525 2026/12/22 10:00', 'ch2525 2025/12/22']);
  });
  it('受け取った記録の配列は書き換えない', () => {
    const copy = JSON.stringify(chWeeks);
    splitPastBroadcastPrograms([{ liveId: CH, comments: chWeeks }], CH);
    expect(JSON.stringify(chWeeks)).toBe(copy);
  });
});

describe('readEarlierBroadcasts(過去の配信と比べる・番組で数える)', () => {
  /** @type {Record<string, unknown[]>} */
  const store = {
    [CH]: chWeeks,
    ch25250: program('ch25250', '2026-12-21T19:00:00', 2, 'x'),
    lv349000001: program('lv349000001', '2026-12-20T20:00:00', 2, 'lv')
  };
  const readComments = async (/** @type {string} */ id) => /** @type {any[]} */ (store[id] || []);

  it('今の配信が ch… なら、同じ ch… の前の週が日付付きで出る(今週は出ない)', async () => {
    const out = await readEarlierBroadcasts([], {
      beforeAtMs: jst('2026-12-22T21:00:00'), limit: 8, readComments, currentLiveId: CH
    });
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 12/15', 'ch2525 12/8']);
  });
  it('始まりが分からないとき(HTML レポート)も、今の ch… の今の番組は外す', async () => {
    const out = await readEarlierBroadcasts([], { beforeAtMs: 0, limit: 12, readComments, currentLiveId: CH });
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 12/15', 'ch2525 12/8']);
  });
  it('今の配信が lv… なら、ch… の履歴は番組ごとに分かれ、新しい順に並ぶ', async () => {
    const out = await readEarlierBroadcasts([CH, 'lv349000001'], {
      beforeAtMs: jst('2026-12-23T20:00:00'), limit: 8, readComments, currentLiveId: 'lv350000001'
    });
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 12/22', 'lv349000001', 'ch2525 12/15', 'ch2525 12/8']);
    expect(out.map((b) => b.comments.length)).toEqual([3, 2, 5, 4]);
  });
  it('数の上限は番組の数で数える', async () => {
    const out = await readEarlierBroadcasts([CH, 'lv349000001'], {
      beforeAtMs: jst('2026-12-23T20:00:00'), limit: 2, readComments, currentLiveId: 'lv350000001'
    });
    expect(out.map((b) => b.liveId)).toEqual(['ch2525 12/22', 'lv349000001']);
  });
  it('ch2525 の配信のとき、ch25250 の番組は今の番組として外さず、ch2525 の前の週も足す', async () => {
    const out = await readEarlierBroadcasts(['ch25250'], {
      beforeAtMs: jst('2026-12-22T21:00:00'), limit: 8, readComments, currentLiveId: CH
    });
    expect(out.map((b) => b.liveId)).toEqual(['ch25250 12/21', 'ch2525 12/15', 'ch2525 12/8']);
  });
});

describe('readEarlierBroadcasts(ch… の古い週で枠を埋めない)', () => {
  it('今の配信が ch… でも、後ろにある新しい配信を読む', async () => {
    const watched = {
      [CH]: [...program(CH, '2026-11-01T21:00:00', 1, 'oldweek'), ...program(CH, '2026-12-22T21:00:00', 1, 'thisweek')],
      lv349000001: program('lv349000001', '2026-12-01T20:00:00', 1, 'filler'),
      lv349000099: program('lv349000099', '2026-12-20T20:00:00', 1, 'newer')
    };
    const out = await readEarlierBroadcasts(['lv349000001', 'lv349000099'], {
      beforeAtMs: jst('2026-12-22T21:00:00'),
      limit: 2,
      readComments: async (id) => watched[id] || [],
      currentLiveId: CH
    });
    expect(out.map((b) => b.liveId)).toEqual(['lv349000099', 'lv349000001']);
  });

  it('記録の始まりが古い ch… が並びの後ろにあっても、その新しい週を比べに入れる', async () => {
    const watched = {
      [CH]: [...program(CH, '2026-11-01T21:00:00', 1, 'oldweek'), ...program(CH, '2026-12-22T21:00:00', 1, 'newweek')],
      lv349000001: program('lv349000001', '2026-12-01T20:00:00', 1, 'a'),
      lv349000002: program('lv349000002', '2026-12-08T20:00:00', 1, 'b')
    };
    const out = await readEarlierBroadcasts(['lv349000002', 'lv349000001', CH], {
      beforeAtMs: jst('2026-12-25T21:00:00'),
      limit: 2,
      readComments: async (id) => watched[id] || [],
      currentLiveId: 'lv349000777'
    });
    expect(out.map((b) => b.liveId)).toEqual([`${CH} 12/22`, 'lv349000002']);
  });
});

describe('compactBroadcastLabel(グラフの軸の短い名前)', () => {
  it('日付付きの名前は日付を残す(キーの側を切る)', () => {
    expect(compactBroadcastLabel('ch2525 12/15')).toBe('ch2525 12/15');
    expect(compactBroadcastLabel('ch2525 12/15 21:00')).toBe('12/15 21:00');
    expect(compactBroadcastLabel('ch2649010 12/15')).toBe('12/15');
  });
  it('年の付いた名前も日付を残す', () => {
    expect(compactBroadcastLabel('ch2525 2025/12/22')).toBe('2025/12/22');
    expect(compactBroadcastLabel('ch2525 2025/12/22 21:00')).toBe('2025/12/22 21:00');
  });
  it('lv… は今までどおり 12 文字を超えたら 11 文字 + …', () => {
    expect(compactBroadcastLabel('lv349000001')).toBe('lv349000001');
    expect(compactBroadcastLabel('lv3490000012345')).toBe('lv349000001…');
  });
});
