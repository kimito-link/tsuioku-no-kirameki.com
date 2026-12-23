/**
 * コメビュの読み上げは、さかのぼって読み足した過去分(skipVoice)を読まない(2026-12-23)。
 *
 * 行の通り道は本物と同じ: Twitch の入口(twIrcParse.js のライブの行・twGql.js の録画からさかのぼった行)
 *   → 裏方が記録した時刻を付けて IndexedDB へ(background-entry.js の recordedAt)
 *   → ytNicoShim.js がニコ生の行の形へ(番号は初めて見た順)
 *   → コメビュが一覧の形へ(supportActivityTimeline.js)
 *   → 読みに回す前に古い分を外す(comeviewInstantRender.js の splitVoiceBacklogByCommentNo)。
 * 前は一覧の形にするところで skipVoice が落ち、過去分も新しい番号なので、3時間前の発言を読んでいた。
 */
import { describe, it, expect } from 'vitest';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { parseTwVodComments } from './twitch/twGql.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';
import { buildSupportActivityTimeline } from './supportActivityTimeline.js';
import { splitVoiceBacklogByCommentNo } from './comeviewInstantRender.js';

const LV = 'lv912345678901';
const NOW = Date.parse('2026-12-23T12:00:00Z');
const THREE_HOURS = 3 * 60 * 60 * 1000;

/** @param {string} id @param {string} uid @param {string} login @param {string} text @param {number} ts */
const ircLine = (id, uid, login, text, ts) =>
  `@badges=;color=#1E90FF;display-name=${login};emotes=;id=${id};mod=0;room-id=713936733;subscriber=0;tmi-sent-ts=${ts};turbo=0;user-id=${uid};user-type= :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #kimito_link :${text}`;

/** 録画のコメント(VideoCommentsByOffsetOrCursor の応答の形) */
const vodJson = {
  data: {
    video: {
      comments: {
        pageInfo: { hasNextPage: false },
        edges: [
          { node: { id: 'vod-1', contentOffsetSeconds: 12, createdAt: new Date(NOW - THREE_HOURS).toISOString(), commenter: { id: '70000001', login: 'early_fan', displayName: 'early_fan' }, message: { fragments: [{ text: '配信はじまった' }], userBadges: [] } } },
          { node: { id: 'vod-2', contentOffsetSeconds: 40, createdAt: new Date(NOW - THREE_HOURS + 28_000).toISOString(), commenter: { id: '70000002', login: 'old_viewer', displayName: 'old_viewer' }, message: { fragments: [{ text: '最初からいます' }], userBadges: [] } } },
        ],
      },
    },
  },
};

/**
 * 裏方が記録した順(recordedAt)に並べ、ytNicoShim がニコ生の行の形にする。番号は初めて見た順。
 * @param {any[]} records
 */
function toNicoRows(records) {
  return records.map((r, i) => ytRecordToNicoEntry(r, i, LV, r.channelId, i));
}

/** @param {any[]} rows */
const timelineOf = (rows) => buildSupportActivityTimeline(rows, [], { order: 'asc', limit: 200 });

describe('コメビュの読み上げ: さかのぼって読み足した過去分は読まない', () => {
  // 開いた時のライブのコメント2件(もう読んだ)→ そのあと録画から過去分2件が届く → 新しいライブのコメント1件
  const live1 = { ...parseTwChatLine(ircLine('live-1', '58355428', 'rinku_fan', 'こんばんは', NOW - 20_000)), recordedAt: NOW - 20_000 };
  const live2 = { ...parseTwChatLine(ircLine('live-2', '58355429', 'night_owl', 'きたよ', NOW - 10_000)), recordedAt: NOW - 10_000 };
  const vod = parseTwVodComments(vodJson, 'kimito_link').items.map((it, i) => ({ ...it, recordedAt: NOW - 5_000 + i }));
  const live3 = { ...parseTwChatLine(ircLine('live-3', '58355430', 'new_comer', 'いま来ました', NOW)), recordedAt: NOW };
  const rows = toNicoRows([live1, live2, ...vod, live3]);

  it('入口の行の形: 録画の過去分は skipVoice、ライブの行は付かない', () => {
    expect(vod).toHaveLength(2);
    expect(vod.every((r) => r.skipVoice === true)).toBe(true);
    expect(live3.skipVoice).toBeUndefined();
    // 過去分も「初めて見た順」の新しい番号を持つ(番号では古いと分からない)
    expect(rows.map((r) => r.commentNo)).toEqual(['1', '2', '3', '4', '5']);
    expect(rows[2].skipVoice).toBe(true);
  });

  it('一覧の形にしても skipVoice の印が残る', () => {
    const items = timelineOf(rows);
    const byText = Object.fromEntries(items.map((it) => [String(/** @type {any} */ (it).text), it]));
    expect(/** @type {any} */ (byText['配信はじまった']).skipVoice).toBe(true);
    expect(/** @type {any} */ (byText['最初からいます']).skipVoice).toBe(true);
    expect('skipVoice' in /** @type {any} */ (byText['いま来ました'])).toBe(false);
  });

  it('過去分が後から届いても読みに回さず、新しいライブのコメントは読む', () => {
    // 開いた時の2件を読んだあと(最大の番号 2)、記録の更新で増えた3件(過去分2件+新しい1件)が届く
    const added = timelineOf(rows).filter((it) => ['3', '4', '5'].includes(String(/** @type {any} */ (it).commentNo)));
    expect(added).toHaveLength(3);
    const split = splitVoiceBacklogByCommentNo(added, 2);
    expect(split.fresh.map((it) => String(it.text))).toEqual(['いま来ました']);
    expect(split.backlog).toBe(2);
    expect(split.maxNo).toBe(5);
  });
});
