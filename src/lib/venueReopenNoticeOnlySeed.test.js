// 会場を開き直したとき、記録に知らせ(Twitch のレイド等・isNoticeRecordRow)しか無い人を
//   「もうコメントした人」として覚えていた(#2018 の報告の残り)。
//   会場は参加者(記録から集めた人・userLaneCandidatesFromStorage)で覚えるが、参加者には行の種類が無い。
//   レイドだけした人が開き直したあとに書いた本当の1件目が「この配信で初めて」にならず、混雑中は読まれなかった。
//   行は本物の入口から作る: IRC の USERNOTICE(公式の例の形)→ parseTwChatLine → ytNicoShim の行 → チャンクに保存 → 読み直し。
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';
import { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks, readChunkedComments } from './commentChunkStore.js';
import { commentsStorageKey } from './storageKeys.js';
import { countableRowsOfPart } from './ndgrSameNoUpgrade.js';
import { userLaneCandidatesFromStorage } from './userLaneCandidatesFromStorage.js';
import { mergeUserLaneAggregates } from './venueIncrementalAggregate.js';
import { isNoticeRecordRow } from './commentRecordBreakdown.js';
import { pickNewVenueSpeech } from './venueSpeech.js';
import { buildVenueHeadlessVoiceItem } from './venueHeadlessVoiceItem.js';
import { VoicePlayer } from './voicePlayer.js';
import { voiceSpeakerKeysOfParticipants } from './voiceBusyPriority.js';

const LV = 'lv912345678903';
const NOW = Date.parse('2026-12-24T12:00:00Z');
const LANE_OPTS = { requireText: true, broadcasterUid: '', broadcasterIconUrl: '' };

// Twitch の公式ドキュメントの USERNOTICE(raid)の例と同じ形。system-msg の空白は IRC のタグではバックスラッシュと s。
const ircSpace = (/** @type {string} */ text) => text.split(' ').join(`${String.fromCharCode(92)}s`);
const RAID_LINE = `@badge-info=;badges=;color=#FF0000;display-name=TestRaider;emotes=;flags=;id=3d830f12-795c-447d-af3c-ea05e40fbddb;login=testraider;mod=0;msg-id=raid;msg-param-displayName=TestRaider;msg-param-login=testraider;msg-param-viewerCount=15;room-id=33332222;subscriber=0;system-msg=${ircSpace('15 raiders from TestRaider have joined!')};tmi-sent-ts=${NOW};user-id=123456;user-type= :tmi.twitch.tv USERNOTICE #othertestchannel`;
/** @param {string} id @param {string} uid @param {string} login @param {string} text @param {number} ts */
const chatLine = (id, uid, login, text, ts) =>
  `@badges=;color=#1E90FF;display-name=${login};emotes=;id=${id};mod=0;room-id=33332222;subscriber=0;tmi-sent-ts=${ts};turbo=0;user-id=${uid};user-type= :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #othertestchannel :${text}`;

/** 裏方が記録した時刻を付け、ytNicoShim がニコ生の行の形にする(番号は初めて見た順)。 */
function twNicoRows() {
  const records = [
    parseTwChatLine(chatLine('c-1', '500001', 'regular_a', 'こんばんは', NOW - 3000)),
    parseTwChatLine(RAID_LINE),
    parseTwChatLine(chatLine('c-2', '123456', 'testraider', 'レイドから来ました', NOW + 3000)),
  ].map((r, i) => ({ ...r, recordedAt: NOW - 3000 + i * 1500 }));
  return records.map((r, i) => ytRecordToNicoEntry(r, i, LV, r.channelId, i));
}

/** @param {Record<string, unknown>} bag */
const getManyFrom = (bag) => async (/** @type {string[]} */ keys) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of keys) if (k in bag) out[k] = bag[k];
  return out;
};

/** 記録した行をチャンクに保存し、会場を開き直したときのように全部読み直す。 */
async function storeAndReread(/** @type {unknown[]} */ rows) {
  const plan = planAppendRowsAsChunks(LV, planMigrateMainToChunks(LV, []).index, rows);
  const read = await readChunkedComments(LV, commentsStorageKey(LV), getManyFrom({ ...plan.writes, [chunkIndexKey(LV)]: plan.index }));
  expect(read.rows).toHaveLength(rows.length);
  return read.rows;
}

function makePlayer() {
  return new VoicePlayer({
    storage: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue() },
    isObsMode: () => false,
    audioConstructor: function () {
      return { duration: 1, playbackRate: 1, addEventListener: vi.fn(), removeEventListener: vi.fn(), play: vi.fn().mockResolvedValue(), pause: vi.fn() };
    },
    createObjectURL: vi.fn().mockReturnValue('blob:test'),
    revokeObjectURL: vi.fn(),
    fetchVoicevoxAlive: vi.fn().mockResolvedValue(true),
    fetchVoiceStyleIds: vi.fn().mockResolvedValue([1, 2, 3]),
    // 合成を止めて、読みに回した件を列に残す(大事さを読むため)
    fetchSynthesizeVoice: vi.fn(() => new Promise(() => {})),
    resolveVoice: vi.fn().mockReturnValue({ speaker: 1, speedOffset: 0 })
  });
}

describe('会場を開き直したとき、知らせだけの人は「もうコメントした人」として覚えない', () => {
  const [regular, raid, raiderTalk] = twNicoRows();

  it('レイドだけした人も会場の参加者には入る(席の並びは今までどおり)', async () => {
    const stored = await storeAndReread([regular, raid]);
    expect(isNoticeRecordRow(stored[1])).toBe(true);
    const participants = userLaneCandidatesFromStorage(countableRowsOfPart(stored, new Set()), LV, LANE_OPTS);
    expect(participants.map((p) => p.userId).sort()).toEqual([String(raid.userId), String(regular.userId)].sort());
  });

  it('開き直したあと: レイドした人の本当の1件目は「この配信で初めて」(前から居る人は今までどおり初めてではない)', async () => {
    const stored = await storeAndReread([regular, raid]);
    const rows = countableRowsOfPart(stored, new Set());
    // 開き直した会場はチャンクを全部「新しい分」として集め、空の集計へ足す(venueBar.js の差分の集計と同じ)
    const participants = mergeUserLaneAggregates([], userLaneCandidatesFromStorage(rows, LV, LANE_OPTS));
    expect(participants.map((p) => p.userId)).toContain(String(raid.userId));
    const player = makePlayer();
    await player.enable({ persist: false });
    // 会場の開き直し: 参加者を集めたあとに覚える(venueBar.js と同じ式)
    expect(player.noteSpeakersInLive(LV, voiceSpeakerKeysOfParticipants(participants, rows))).toBe(1);
    // 開き直したあとに届いた本当のコメント(レイドした人)と、前から居る人の次の1件
    const regularAgain = { ...regular, commentNo: '9', text: 'おかえり', capturedAt: NOW + 6000 };
    const primed = pickNewVenueSpeech(stored, {});
    const { speeches } = pickNewVenueSpeech([...stored, raiderTalk, regularAgain], primed);
    expect(speeches.map((s) => s.text)).toEqual(['レイドから来ました', 'おかえり']);
    player.enqueue(speeches.map((s) => buildVenueHeadlessVoiceItem(s, { liveId: LV, receivedAt: NOW + 6000 })));
    const importanceOf = (/** @type {string} */ body) => player.queue.find((q) => q.body === body)?.importance;
    expect(importanceOf('レイドから来ました')).toBe('first');
    expect(importanceOf('おかえり')).toBe('');
  });

  it('レイドのあとに本当のコメントもした人は覚える(参加者に写る最初の行の種類では決めない)', async () => {
    const stored = await storeAndReread([regular, raid, raiderTalk]);
    const rows = countableRowsOfPart(stored, new Set());
    // 全件の集計: 参加者には最初の行の種類(レイド)が写り、件数はレイドを除いた1件。差分の集計(マージ)では種類が消える。
    const participants = userLaneCandidatesFromStorage(rows, LV, LANE_OPTS);
    expect(participants.find((p) => p.userId === String(raid.userId))).toMatchObject({ ytKind: 'tw_raid', commentCount: 1 });
    expect(voiceSpeakerKeysOfParticipants(participants, rows).sort()).toEqual([String(raid.userId), String(regular.userId)].sort());
    const merged = mergeUserLaneAggregates([], participants);
    expect(voiceSpeakerKeysOfParticipants(merged, rows).sort()).toEqual([String(raid.userId), String(regular.userId)].sort());
  });

  it('配信中に少しずつ読む(チャンクの差分): レイドの回は覚えず、本当のコメントが届いた回に覚える', async () => {
    const plan1 = planAppendRowsAsChunks(LV, planMigrateMainToChunks(LV, []).index, [regular, raid]);
    const plan2 = planAppendRowsAsChunks(LV, plan1.index, [raiderTalk]);
    // 1回目はレイドまでのチャンク、2回目は新しく足されたチャンクだけを読む(venueBar.js の差分の集計と同じ)
    const part1 = countableRowsOfPart(Object.values(plan1.writes).flat(), new Set());
    const part2 = countableRowsOfPart(Object.values(plan2.writes).flat(), new Set());
    expect(part2).toHaveLength(1);
    let all = mergeUserLaneAggregates([], userLaneCandidatesFromStorage(part1, LV, LANE_OPTS));
    expect(voiceSpeakerKeysOfParticipants(all, part1)).toEqual([String(regular.userId)]);
    all = mergeUserLaneAggregates(all, userLaneCandidatesFromStorage(part2, LV, LANE_OPTS));
    expect(voiceSpeakerKeysOfParticipants(all, part2)).toEqual([String(raid.userId)]);
  });

  it('参加者でない人(本文の無い行・配信者)は今までどおり覚えない', () => {
    const textless = { ...regular, userId: '700001', text: '' };
    const participants = userLaneCandidatesFromStorage([regular], LV, LANE_OPTS);
    expect(voiceSpeakerKeysOfParticipants(participants, [regular, textless])).toEqual([String(regular.userId)]);
  });

  it('配線: 会場は参加者を集めたあと、今回読んだ行で知らせだけの人を外して覚える', () => {
    const venue = readFileSync(join(__dirname, '..', 'extension', 'venueBar.js'), 'utf8');
    expect(venue).toContain('voicePlayer.noteSpeakersInLive(liveId, voiceSpeakerKeysOfParticipants(aggregatedCandidates, seedRows));');
    expect(venue).not.toContain('voiceSpeakerKeysOfRows(aggregatedCandidates)');
  });
});
