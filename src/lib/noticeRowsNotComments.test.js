/** @vitest-environment happy-dom */
// 人の発言ではない知らせの行(isNoticeRecordRow: ニコ生の来場のお知らせ・Twitch のレイド/連続視聴の記念 等)を、
//   コメントとして扱っていた残り3か所(#2016 の報告の残り)。
//   1. 読み上げ(会場・コメビュ): レイドの行を「この配信で初めてのコメント」とみなして大事扱いにし、
//      レイドした人が次に書いた本当のコメントは「2回目」になっていた。
//   2. 会場の熱量の色温度(venueHeat): 来場のお知らせもコメントの速さに数えていた。
//   3. マーケの「増えた時間」(フォロワーの章): 来場のお知らせをそのあいだの「コメント N件」に数えていた。
//   行は本物の入口から作る: Twitch は IRC の USERNOTICE(公式の例の形)→ parseTwChatLine → ytNicoShim の行、
//   ニコ生の来場は通信(NDGR)→ ndgrDecode → 保存行、画面(DOM)→ nicoliveDom → 保存行。
import { describe, expect, it, vi } from 'vitest';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';
import { pickNewVenueSpeech } from './venueSpeech.js';
import { buildVenueHeadlessVoiceItem } from './venueHeadlessVoiceItem.js';
import { VoicePlayer } from './voicePlayer.js';
import { buildSupportActivityTimeline } from './supportActivityTimeline.js';
import { isNoticeRecordRow } from './commentRecordBreakdown.js';
import { createVoiceFirstSpeakerState, isVoiceNoticeItem, seedVoiceSpeakersInLive, noteVoiceSpeakerInLive, voiceSpeakerKeysOfRows } from './voiceBusyPriority.js';
import { voiceSpeakerKeyForItem } from './voiceAssignment.js';
import { decodeChunkedMessage } from './ndgrDecode.js';
import { ndgrChatsToMergeRows } from './ndgrChatRows.js';
import { cleanNdgrChatRows } from './cleanNdgrChatRows.js';
import { parseNicoLiveTableRow } from './nicoliveDom.js';
import { mergeNewComments } from './commentRecord.js';
import { resolveVenueHeatLevel } from './venueHeat.js';
import { sectionSupportArrivalHtml } from './platform/marketingPlatformChapters.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const LV = 'lv912345678902';
const NOW = Date.parse('2026-12-24T12:00:00Z');

// Twitch の公式ドキュメントの USERNOTICE の例(raid・viewermilestone)と同じ形。
// system-msg の空白は IRC のタグではバックスラッシュと s(パスの検査に掛からないよう組み立てる)。
const ircSpace = (/** @type {string} */ text) => text.split(' ').join(`${String.fromCharCode(92)}s`);
const RAID_LINE = `@badge-info=;badges=;color=#FF0000;display-name=TestRaider;emotes=;flags=;id=3d830f12-795c-447d-af3c-ea05e40fbddb;login=testraider;mod=0;msg-id=raid;msg-param-displayName=TestRaider;msg-param-login=testraider;msg-param-viewerCount=15;room-id=33332222;subscriber=0;system-msg=${ircSpace('15 raiders from TestRaider have joined!')};tmi-sent-ts=${NOW};user-id=123456;user-type= :tmi.twitch.tv USERNOTICE #othertestchannel`;
const MILESTONE_LINE = `@badge-info=subscriber/9;badges=subscriber/9;color=#1E90FF;display-name=StreakFan;emotes=;flags=;id=1a2b3c4d-0000-4000-8000-000000000001;login=streakfan;mod=0;msg-id=viewermilestone;msg-param-category=watch-streak;msg-param-copoReward=350;msg-param-id=7c2b0000-0000-4000-8000-000000000002;msg-param-value=10;room-id=33332222;subscriber=1;system-msg=${ircSpace('StreakFan watched 10 consecutive streams this month and sparked a watch streak!')};tmi-sent-ts=${NOW + 1000};user-id=654321;user-type= :tmi.twitch.tv USERNOTICE #othertestchannel`;
const SUB_LINE = `@badge-info=subscriber/6;badges=subscriber/6;color=#008000;display-name=SubFan;emotes=;flags=;id=db25007f-7a18-43eb-9379-80131e44d633;login=subfan;mod=0;msg-id=resub;msg-param-cumulative-months=6;msg-param-should-share-streak=0;msg-param-sub-plan=1000;msg-param-sub-plan-name=${ircSpace('Channel Subscription')};room-id=33332222;subscriber=1;system-msg=${ircSpace('SubFan subscribed at Tier 1.')};tmi-sent-ts=${NOW + 2000};user-id=777001;user-type= :tmi.twitch.tv USERNOTICE #othertestchannel :いつも見てます`;
/** @param {string} id @param {string} uid @param {string} login @param {string} text @param {number} ts */
const chatLine = (id, uid, login, text, ts) =>
  `@badges=;color=#1E90FF;display-name=${login};emotes=;id=${id};mod=0;room-id=33332222;subscriber=0;tmi-sent-ts=${ts};turbo=0;user-id=${uid};user-type= :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #othertestchannel :${text}`;

/** 裏方が記録した時刻を付け、ytNicoShim がニコ生の行の形にする(番号は初めて見た順)。 */
function twNicoRows() {
  const records = [
    parseTwChatLine(chatLine('c-1', '500001', 'regular_a', 'こんばんは', NOW - 3000)),
    parseTwChatLine(RAID_LINE),
    parseTwChatLine(MILESTONE_LINE),
    parseTwChatLine(SUB_LINE),
    parseTwChatLine(chatLine('c-2', '123456', 'testraider', 'レイドから来ました', NOW + 3000)),
  ].map((r, i) => ({ ...r, recordedAt: NOW - 3000 + i * 1500 }));
  return records.map((r, i) => ytRecordToNicoEntry(r, i, LV, r.channelId, i));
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

const VISIT = '「猫」が好きな1人が来場しました';
function encodeVarint(value) {
  const bytes = [];
  let v = value;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  bytes.push(v & 0x7f);
  return bytes;
}
const tag = (fieldNum, wireType) => encodeVarint((fieldNum << 3) | wireType);
const lenDelimited = (fieldNum, payload) => [...tag(fieldNum, 2), ...encodeVarint(payload.length), ...payload];
const varintField = (fieldNum, value) => [...tag(fieldNum, 0), ...encodeVarint(value)];
const strField = (fieldNum, str) => lenDelimited(fieldNum, [...new TextEncoder().encode(str)]);

/** 通信の来場(SimpleNotificationV2 VISITED)を本物の通り道で保存行にする。 */
function storedNdgrVisit(capturedAt) {
  const v2 = [...varintField(1, 6), ...strField(2, VISIT)];
  const decoded = decodeChunkedMessage(new Uint8Array(lenDelimited(1, lenDelimited(23, v2))));
  const rows = cleanNdgrChatRows(ndgrChatsToMergeRows(decoded.chats)).map((r) => ({ ...r, capturedAt }));
  return mergeNewComments(LV, [], rows).next;
}
/** 画面の来場(generalSystemMessage の行・番号つき)を本物の通り道で保存行にする。 */
function storedDomVisit(no, capturedAt) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="table-row" role="row" data-comment-type="generalSystemMessage">
      <span class="comment-number">${no}</span>
      <span class="comment-text">${VISIT}</span>
    </div>`;
  const parsed = parseNicoLiveTableRow(wrap.querySelector('.table-row'));
  return mergeNewComments(LV, [], [{ ...parsed, capturedAt, arrivalCapture: 'dom' }]).next;
}
/** ふつうのコメント(番号・人つき)。 */
function storedComment(no, capturedAt) {
  return mergeNewComments(LV, [], [{ commentNo: String(no), text: `コメント${no}`, userId: `u${no}`, nickname: `N${no}`, capturedAt }]).next;
}

describe('1. 知らせの行は「この配信で初めてのコメント」にしない(会場・コメビュの読み上げ)', () => {
  const rows = twNicoRows();
  const [, raid, milestone, sub, raiderTalk] = rows;

  it('本物の入口の形: レイド・連続視聴の記念は知らせ、一言つきの再サブは有料(知らせではない)', () => {
    expect(raid).toMatchObject({ ytKind: 'tw_raid', text: '15人でレイドしてきました', nickname: 'TestRaider' });
    expect(milestone).toMatchObject({ ytKind: 'tw_milestone', text: '10回連続で見に来ました' });
    expect(sub).toMatchObject({ ytKind: 'membership', text: 'いつも見てます' });
    expect(isNoticeRecordRow(raid)).toBe(true);
    expect(isNoticeRecordRow(milestone)).toBe(true);
    expect(isNoticeRecordRow(sub)).toBe(false);
    expect(raiderTalk.userId).toBe(raid.userId);
  });

  it('会場: レイドの件は初めて扱いにならず、レイドした人の次のコメントが初めてになる(声には今までどおり回す)', async () => {
    const primed = pickNewVenueSpeech(rows.slice(0, 1), {});
    const { speeches } = pickNewVenueSpeech(rows, primed);
    expect(speeches.map((s) => s.text)).toEqual(['15人でレイドしてきました', '10回連続で見に来ました', 'いつも見てます', 'レイドから来ました']);
    const player = makePlayer();
    await player.enable({ persist: false });
    const items = speeches.map((s) => buildVenueHeadlessVoiceItem(s, { liveId: LV, receivedAt: NOW }));
    expect(items.map((it) => isVoiceNoticeItem(it))).toEqual([true, true, false, false]);
    expect(player.previewImportant(items[0])).toBe(false);
    player.enqueue(items);
    const importanceOf = (/** @type {string} */ body) => player.queue.find((q) => q.body === body)?.importance;
    expect(importanceOf('15人でレイドしてきました')).toBe('');
    expect(importanceOf('10回連続で見に来ました')).toBe('');
    // 有料の応援(一言つきの再サブ)は今までどおり(この人の初めて)
    expect(importanceOf('いつも見てます')).toBe('first');
    expect(importanceOf('レイドから来ました')).toBe('first');
  });

  it('コメビュ: 一覧の件に知らせの印が付き、記録から覚える人にも知らせだけの人を入れない', () => {
    const items = buildSupportActivityTimeline(rows, [], { order: 'asc', limit: 50 });
    const byText = Object.fromEntries(items.map((it) => [String(/** @type {any} */ (it).text), it]));
    expect(isVoiceNoticeItem(byText['15人でレイドしてきました'])).toBe(true);
    expect(isVoiceNoticeItem(byText['10回連続で見に来ました'])).toBe(true);
    expect(isVoiceNoticeItem(byText['いつも見てます'])).toBe(false);
    expect(isVoiceNoticeItem(byText['こんばんは'])).toBe(false);
    // 開き直したあと: 記録にレイドだけ居る人は「もうコメントした人」として覚えない
    const st = createVoiceFirstSpeakerState();
    seedVoiceSpeakersInLive(st, LV, voiceSpeakerKeysOfRows(rows.slice(0, 3)));
    expect(noteVoiceSpeakerInLive(st, LV, voiceSpeakerKeyForItem({ userId: raid.userId, nickname: 'TestRaider' }))).toBe(true);
    expect(noteVoiceSpeakerInLive(st, LV, voiceSpeakerKeyForItem({ userId: rows[0].userId, nickname: 'regular_a' }))).toBe(false);
  });

  it('コメビュの読み上げは知らせの件を初めてと数えない(配線)', () => {
    const src = readFileSync(join(__dirname, '..', 'extension', 'comeview-entry.js'), 'utf8');
    expect(src).toMatch(/firstInLive:\s*!isVoiceNoticeItem\(item\)\s*&&\s*noteVoiceFirstInLiveAfterSeed\(/);
  });
});

describe('2. 会場の熱量の色温度は来場のお知らせを数えない', () => {
  it('通信・画面の来場を足しても熱量は変わらない', () => {
    const talk = [...storedComment(1, NOW - 5000), ...storedComment(2, NOW - 4000)];
    const visits = [...storedNdgrVisit(NOW - 3000), ...storedDomVisit('3', NOW - 2000), ...storedNdgrVisit(NOW - 1000)];
    expect(visits.every((r) => isNoticeRecordRow(r))).toBe(true);
    const base = resolveVenueHeatLevel(talk, { now: NOW });
    expect(base).toBeGreaterThan(0);
    expect(resolveVenueHeatLevel([...talk, ...visits], { now: NOW })).toBe(base);
    // 来場だけなら静か
    expect(resolveVenueHeatLevel(visits, { now: NOW })).toBe(0);
  });

  it('Twitch のレイド・連続視聴の記念も数えない・有料の応援は今までどおり数える', () => {
    const tw = twNicoRows();
    const talkOnly = [tw[0], tw[4]];
    const withPaid = [tw[0], tw[3], tw[4]];
    expect(resolveVenueHeatLevel(tw, { now: NOW + 5000 })).toBe(resolveVenueHeatLevel(withPaid, { now: NOW + 5000 }));
    expect(resolveVenueHeatLevel(withPaid, { now: NOW + 5000 })).toBeGreaterThan(resolveVenueHeatLevel(talkOnly, { now: NOW + 5000 }));
  });
});

describe('3. マーケの「増えた時間」のコメント数に来場のお知らせを入れない', () => {
  it('ニコ生: そのあいだのコメントは人のコメントだけ', () => {
    const T0 = NOW;
    const comments = [
      ...storedComment(1, T0 + 10_000),
      ...storedNdgrVisit(T0 + 20_000),
      ...storedDomVisit('2', T0 + 30_000),
      ...storedNdgrVisit(T0 + 40_000),
      ...storedComment(3, T0 + 50_000),
    ];
    const html = sectionSupportArrivalHtml({
      platformId: 'niconico',
      comments,
      giftEvents: [],
      followerSamples: [
        { at: T0, count: 1000, rounded: false, source: 'page-count' },
        { at: T0 + 60_000, count: 1005, rounded: false, source: 'page-count' },
      ],
    });
    expect(html).toContain('＋5人');
    expect(html).toContain('コメント 2件');
    expect(html).not.toContain('コメント 5件');
  });
});
