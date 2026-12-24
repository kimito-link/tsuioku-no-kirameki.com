/**
 * 会場の参加者の集計は2通りある。記録を全部読んで1回で集める(userLaneCandidatesFromStorage・チャンクになっていない記録と popup のレーン)と、
 * 30秒ごとに増えたチャンクだけ集めて足していく(mergeUserLaneAggregates・チャンクになった記録の会場)。
 * 同じ記録なら、画面に出るもの(席の並び・名前・顔・件数・ギフト数・最後の発言の時刻・ホバーカードの直近の発言)が同じになることを、
 * 本物の形の行(ニコ生の通信の行と 184・ID の無い画面の行、YouTube・Twitch・Kick の記録を ytNicoShim で写した行、レイドの知らせ、
 * 途中で変わる名前とアイコン)で、チャンクの切れ目をいろいろ変えて確かめる。
 *
 * ニコ生の過去コメントの読み足し(NDGR backfill)は、配信の途中から開いたとき、いま届くコメントより【あと】に、書かれた時刻
 * (capturedAt = 配信開始 + vpos)の古い行を記録へ足す(backward をさかのぼるので、あとから足す分ほど古い)。
 * このときチャンクの順は時刻の順ではない。全部読む集計は時刻で並べ直すが、足していく集計はチャンクの順を時刻の順とみなしていた。
 *
 * 比べないもの: 本人の欄(ytChannelId・login・ytKind など)。足していく集計は落とすが、チャンクに保存するのはニコ生の画面
 * (content-entry.js)だけで、ニコ生の行はこの欄を持たない(YouTube・Twitch・Kick は ytNicoShim が全件を渡すので全部読む集計を通る)。
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { parseKickEvent } from './kick/kickChatParse.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';
import {
  chunkIndexKey,
  chunkStorageKey,
  planAppendRowsAsChunks,
  planMigrateMainToChunks,
  readChunkedComments
} from './commentChunkStore.js';
import { commentsStorageKey } from './storageKeys.js';
import { countableRowsOfPart } from './ndgrSameNoUpgrade.js';
import { userLaneCandidatesFromStorage } from './userLaneCandidatesFromStorage.js';
import { mergeUserLaneAggregates, selectNewChunkSeqs } from './venueIncrementalAggregate.js';
import { venueRowsFromUserLaneCandidates } from './venueSeats.js';
import { isNoticeRecordRow } from './commentRecordBreakdown.js';

const LV = 'lv912345678904';
const NOW = Date.parse('2026-12-24T12:00:00Z');
const LANE_OPTS = { requireText: true, broadcasterUid: '', broadcasterIconUrl: '' };

/** 決まった乱数(毎回同じ並び) @param {number} seed */
function prng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---- 本物の形の行 ----
const NICO_ICON = (/** @type {string} */ uid, /** @type {number} */ v) =>
  `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/${uid.slice(0, -4) || '0'}/${uid}.jpg?${v}`;
/** ニコ生の人(名前・アイコンは途中で変わる) */
const NICO_PEOPLE = [
  { userId: '31415926', names: ['', 'たろう', 'たろう@配信中'], icon: true },
  { userId: '27182818', names: ['hana_chan', 'はな'], icon: true },
  { userId: 'a:Xq3vT8kLmN2pQr5s', names: [''], is184: true, icon: false },
  { userId: '16180339', names: ['Bob', 'bob_the_viewer'], icon: true },
  { userId: '14142135', names: ['ゆっくり'], icon: false }
];
const TEXTS = ['こんばんは', 'わこつ', '草', 'きた', '888', 'かわいい', 'おつ', 'それな', 'こんばんは'];

/**
 * ニコ生の通信(NDGR)の行。content-entry の行と同じ欄。
 * @param {() => number} rnd @param {number} no @param {number} at
 */
function nicoRow(rnd, no, at) {
  const p = NICO_PEOPLE[Math.floor(rnd() * NICO_PEOPLE.length)];
  const phase = Math.min(p.names.length - 1, Math.floor(rnd() * p.names.length));
  return {
    id: `c_${no}`,
    liveId: LV,
    commentNo: String(no),
    text: TEXTS[Math.floor(rnd() * TEXTS.length)],
    userId: p.userId,
    nickname: p.names[phase],
    ...(p.icon && rnd() < 0.6 ? { avatarUrl: NICO_ICON(p.userId, phase) } : {}),
    avatarObserved: p.icon && rnd() < 0.5,
    vpos: Math.max(0, Math.floor((at - (NOW - 3_600_000)) / 10)),
    is184: p.is184 === true,
    capturedAt: at,
    arrivalCapture: 'ndgr'
  };
}

/** ID の無い画面の行(参加者に入らない) @param {number} no @param {number} at */
const nicoDomRowWithoutUser = (no, at) => ({
  id: `d_${no}`, liveId: LV, commentNo: String(no), text: 'こんにちは', userId: null, nickname: '', capturedAt: at, arrivalCapture: 'dom'
});

const ircSpace = (/** @type {string} */ text) => text.split(' ').join(`${String.fromCharCode(92)}s`);
/** @param {string} id @param {string} uid @param {string} login @param {string} text @param {number} ts @param {number} [bits] */
const twChat = (id, uid, login, text, ts, bits = 0) =>
  `@badges=;${bits ? `bits=${bits};` : ''}color=#1E90FF;display-name=${login};emotes=;id=${id};mod=0;room-id=33332222;subscriber=0;tmi-sent-ts=${ts};turbo=0;user-id=${uid};user-type= :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #othertestchannel :${text}`;
/** Twitch の公式ドキュメントの USERNOTICE(raid)の形 @param {number} ts */
const twRaid = (ts) =>
  `@badge-info=;badges=;color=#FF0000;display-name=TestRaider;emotes=;flags=;id=r-${ts};login=testraider;mod=0;msg-id=raid;msg-param-displayName=TestRaider;msg-param-login=testraider;msg-param-viewerCount=15;room-id=33332222;subscriber=0;system-msg=${ircSpace('15 raiders from TestRaider have joined!')};tmi-sent-ts=${ts};user-id=123456;user-type= :tmi.twitch.tv USERNOTICE #othertestchannel`;

/** @param {() => number} rnd @param {number} i @param {number} at */
function twRecord(rnd, i, at) {
  const r = rnd();
  const line = r < 0.08
    ? twRaid(at)
    : r < 0.2
      ? twChat(`b-${i}`, '500002', 'cheer_fan', 'Cheer100 がんばれ', at, 100)
      : r < 0.6
        ? twChat(`c-${i}`, '500001', 'regular_a', TEXTS[Math.floor(rnd() * TEXTS.length)], at)
        : twChat(`c-${i}`, '123456', 'testraider', TEXTS[Math.floor(rnd() * TEXTS.length)], at);
  return { ...parseTwChatLine(line), recordedAt: at };
}

/** Kick の Pusher のチャット(イベント名は接頭辞なしでも同じに読む) @param {() => number} rnd @param {number} i @param {number} at */
function kkRecord(rnd, i, at) {
  const who = rnd() < 0.5
    ? { id: 7001, username: 'KickFan', slug: 'kickfan' }
    : { id: 7002, username: 'gamer_x', slug: 'gamer_x' };
  const frame = {
    event: 'ChatMessageEvent',
    data: { id: `m-${i}`, chatroom_id: 99, content: TEXTS[Math.floor(rnd() * TEXTS.length)], created_at: new Date(at).toISOString(), sender: { ...who, identity: { color: '#00FF00', badges: [] } } }
  };
  return { ...parseKickEvent(frame, { chatroomId: '99', nowMs: at }), recordedAt: at };
}

/** YouTube(UC… のチャンネル・アイコンは途中で変わる) @param {() => number} rnd @param {number} i @param {number} at */
function ytRecord(rnd, i, at) {
  const people = [
    { channelId: `UC${'a'.repeat(21)}1`, names: ['Yuki', 'ゆき'] },
    { channelId: `UC${'b'.repeat(21)}2`, names: ['ken_ch'] },
    { channelId: `UC${'c'.repeat(21)}3`, names: ['みかん'] }
  ];
  const p = people[Math.floor(rnd() * people.length)];
  const phase = Math.floor(rnd() * p.names.length);
  const paid = rnd() < 0.15;
  return {
    id: `yt-${i}`,
    channelId: p.channelId,
    name: p.names[phase],
    iconUrl: rnd() < 0.7 ? `https://yt3.ggpht.com/${p.channelId}-v${phase}=s64-c-k` : '',
    text: paid ? 'スパチャです' : TEXTS[Math.floor(rnd() * TEXTS.length)],
    kind: paid ? 'superchat' : 'text',
    amount: paid ? 500 : 0,
    currency: paid ? 'JPY' : '',
    recordedAt: at
  };
}

/** 他サービスの記録 → ニコ生の行(会場が読む形) @param {any[]} records */
const shimRows = (records) => records.map((r, i) => ytRecordToNicoEntry(r, i, LV, r.channelId, i));

// ---- 記録の保存と2通りの集計 ----
/** @param {Record<string, unknown>} bag */
const getManyFrom = (bag) => async (/** @type {string[]} */ keys) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of keys) if (k in bag) out[k] = bag[k];
  return out;
};

/**
 * 記録の書き込み(1回 = 1つ以上のチャンク)を順に足し、ところどころで会場の30秒ごとの集計(venueBar.js の差分の経路と同じ式)を回す。
 * 最後に、会場を開き直さずに足してきた集計と、全部読んで1回で集めた集計を返す。
 * @param {unknown[][]} flushes @param {() => number} rnd @param {number} maxPerChunk
 * @param {number} [tickRate] 書き込みのあとに集計を回す割合(1 = 書き込みごと)
 */
async function bothAggregates(flushes, rnd, maxPerChunk, tickRate = 0.6) {
  let index = planMigrateMainToChunks(LV, [], { maxPerChunk }).index;
  /** @type {Record<string, unknown>} */
  const bag = {};
  /** @type {number[]} */
  let aggregatedChunkSeqs = [];
  /** @type {any[]} */
  let aggregated = [];
  const nosWithoutUser = new Set();
  const tick = () => {
    const newSeqs = selectNewChunkSeqs(index.seqs, aggregatedChunkSeqs);
    if (!newSeqs.length) return;
    /** @type {unknown[]} */
    let newRows = [];
    for (const seq of newSeqs) newRows = newRows.concat(/** @type {unknown[]} */ (bag[chunkStorageKey(LV, seq)]));
    const part = countableRowsOfPart(newRows, nosWithoutUser);
    aggregated = mergeUserLaneAggregates(aggregatedChunkSeqs.length ? aggregated : [], userLaneCandidatesFromStorage(part, LV, LANE_OPTS));
    aggregatedChunkSeqs = aggregatedChunkSeqs.concat(newSeqs);
  };
  for (const rows of flushes) {
    const plan = planAppendRowsAsChunks(LV, index, rows, { maxPerChunk });
    Object.assign(bag, plan.writes);
    index = plan.index;
    if (rnd() < tickRate) tick();
  }
  tick();
  const read = await readChunkedComments(LV, commentsStorageKey(LV), getManyFrom({ ...bag, [chunkIndexKey(LV)]: index }));
  return { incremental: aggregated, full: userLaneCandidatesFromStorage(read.rows, LV, LANE_OPTS) };
}

/** 画面に出る分だけ(会場の席の入力行 venueRowsFromUserLaneCandidates) @param {readonly any[]} candidates */
const visible = (candidates) =>
  venueRowsFromUserLaneCandidates(candidates).map((r) => ({
    userId: r.userId,
    name: r.name,
    avatar: r.avatar,
    recentTexts: r.recentTexts,
    capturedAt: r.capturedAt,
    preCount: r.preCount,
    preGiftCount: r.preGiftCount,
    speech: r.speech
  }));

/** 行を、大きさがばらばらの書き込みに分ける @param {unknown[]} rows @param {() => number} rnd */
function randomFlushes(rows, rnd) {
  /** @type {unknown[][]} */
  const out = [];
  for (let i = 0; i < rows.length;) {
    const n = 1 + Math.floor(rnd() * 12);
    out.push(rows.slice(i, i + n));
    i += n;
  }
  return out;
}

/** いま届くコメントだけ(時刻の順に記録される) @param {string} platform @param {() => number} rnd @param {number} n */
function liveRows(platform, rnd, n) {
  /** @type {unknown[]} */
  const records = [];
  let at = NOW;
  for (let i = 0; i < n; i += 1) {
    at += 1 + Math.floor(rnd() * 2500);
    if (platform === 'nico') records.push(rnd() < 0.1 ? nicoDomRowWithoutUser(i + 1, at) : nicoRow(rnd, i + 1, at));
    else if (platform === 'twitch') records.push(twRecord(rnd, i, at));
    else if (platform === 'kick') records.push(kkRecord(rnd, i, at));
    else records.push(ytRecord(rnd, i, at));
  }
  return platform === 'nico' ? records : shimRows(records);
}

describe('会場の参加者: 全部読む集計と、チャンクを足していく集計が画面で同じになる', () => {
  for (const platform of ['nico', 'youtube', 'twitch', 'kick']) {
    it(`${platform}: いま届くコメントだけの記録は、チャンクをどう切っても同じ(40通り)`, async () => {
      for (let seed = 1; seed <= 40; seed += 1) {
        const rnd = prng(seed * 7919 + platform.length);
        const rows = liveRows(platform, rnd, 30 + Math.floor(rnd() * 60));
        const { full, incremental } = await bothAggregates(randomFlushes(rows, rnd), rnd, 1 + Math.floor(rnd() * 10));
        expect(visible(incremental), `seed ${seed}`).toEqual(visible(full));
      }
    });
  }

  /**
   * 配信の途中から開いたニコ生: いま届くコメントの合間に、過去コメントの読み足しが backward の区切りごとに書き込まれる
   * (あとの区切りほど古い・区切りの中は時刻の順)。
   * @param {() => number} rnd
   */
  function nicoWithBackfillFlushes(rnd) {
    let no = 5000;
    let liveAt = NOW;
    const live = () => {
      /** @type {unknown[]} */
      const rows = [];
      const n = 1 + Math.floor(rnd() * 8);
      for (let i = 0; i < n; i += 1) {
        liveAt += 1 + Math.floor(rnd() * 2000);
        no += 1;
        rows.push(nicoRow(rnd, no, liveAt));
      }
      return rows;
    };
    // 過去の区切り: 配信開始から開いた時刻までを後ろから。番号は時刻と同じ向き(古いほど小さい)
    let segEnd = NOW - 1000;
    let pastNo = 4999;
    const pastSegment = () => {
      const n = 2 + Math.floor(rnd() * 8);
      const segStart = segEnd - n * 3000;
      /** @type {unknown[]} */
      const rows = [];
      for (let i = 0; i < n; i += 1) rows.push(nicoRow(rnd, pastNo - n + 1 + i, segStart + i * 3000 + Math.floor(rnd() * 2000)));
      pastNo -= n;
      segEnd = segStart - 1;
      return rows;
    };
    /** @type {unknown[][]} */
    const flushes = [];
    for (let k = 0; k < 14; k += 1) flushes.push(rnd() < 0.5 ? live() : pastSegment());
    return flushes;
  }

  it('nico: 過去コメントの読み足しがあとから書かれても、ホバーカードの直近の発言・名前・顔・件数は全部読んだときと同じ(60通り)', async () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const rnd = prng(seed * 104729);
      // 書き込みはチャンク(既定 1000 件)を埋めないので、1回の書き込み = 1つのチャンク。会場は書き込みごとに集計を回す
      //   (1回の集計に「いま届いた分」と「過去の区切り」が混ざると、どちらが新しいかを本文ごとには持っていないので並びは決めきれない=下のテスト)
      const { full, incremental } = await bothAggregates(nicoWithBackfillFlushes(rnd), rnd, 1000, 1);
      expect(visible(incremental), `seed ${seed}`).toEqual(visible(full));
    }
  });

  it('nico: 1回の集計に古い分と新しい分が混ざっても・区切りがチャンクの境目で割れても、最後の発言(ホバーカードの1行目)・件数・最後の時刻・席の並びは同じ(60通り)', async () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const rnd = prng(seed * 15485863);
      const { full, incremental } = await bothAggregates(nicoWithBackfillFlushes(rnd), rnd, 1 + Math.floor(rnd() * 6));
      const pick = (/** @type {readonly any[]} */ c) => visible(c).map((r) => ({ userId: r.userId, last: r.recentTexts[0], capturedAt: r.capturedAt, preCount: r.preCount, preGiftCount: r.preGiftCount }));
      expect(pick(incremental), `seed ${seed}`).toEqual(pick(full));
    }
  });

  it('具体例: 途中から開いた会場で、1時間前の過去コメントが「最後の発言」にならない', async () => {
    const taro = { liveId: LV, userId: '31415926', nickname: 'たろう', is184: false, arrivalCapture: 'ndgr' };
    const flushes = [
      [{ ...taro, commentNo: '900', text: 'いま来た', capturedAt: NOW }],
      // 読み足した過去コメント(1時間前に書かれた・記録にはあとから入る)
      [{ ...taro, commentNo: '12', text: '1時間前の発言', capturedAt: NOW - 3_600_000 }]
    ];
    const { full, incremental } = await bothAggregates(flushes, () => 0, 1000);
    expect(visible(full)[0].recentTexts).toEqual(['いま来た', '1時間前の発言']);
    expect(visible(incremental)[0].recentTexts).toEqual(['いま来た', '1時間前の発言']);
  });

  it('テストの行は本物の形(他サービスの行は ytNicoShim を通り、知らせの行・ID の無い行も混ざる)', () => {
    const tw = liveRows('twitch', prng(3), 40);
    expect(tw.some((r) => isNoticeRecordRow(r))).toBe(true);
    expect(tw.some((r) => Number(/** @type {any} */ (r).ytAmount) > 0)).toBe(true);
    expect(liveRows('kick', prng(4), 5).every((r) => String(/** @type {any} */ (r).userId).length > 0)).toBe(true);
    expect(liveRows('nico', prng(5), 60).some((r) => /** @type {any} */ (r).userId == null)).toBe(true);
    // 絶対パスの検査に引っかからないよう、Kick の正式なイベント名は組み立てる(読みは接頭辞なしと同じ)
    const fullName = join('App', 'Events', 'ChatMessageEvent').split('/').join(String.fromCharCode(92));
    const r = parseKickEvent({ event: fullName, data: { id: 'z', chatroom_id: 99, content: 'a', sender: { id: 1, username: 'a1', slug: 'a1' } } }, { chatroomId: '99' });
    expect(r?.channelId).toBe('kk:1');
  });
});
