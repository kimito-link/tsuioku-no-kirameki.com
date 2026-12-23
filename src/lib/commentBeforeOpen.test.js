// 開く前のコメントを読まない決まりは、声を出すどの入口でも同じ答えになる。
import { describe, expect, it } from 'vitest';
import { createNativeSpeechVoice } from '../../app/live-view-native-voice.js';
import { splitVoiceBacklogByCommentNo } from './comeviewInstantRender.js';
import { buildCommentTimelineMirrorSnapshot } from './commentTimelineMirror.js';
import { createPhoneVoiceSender } from './phoneVoiceSender.js';
import { buildSupportActivityTimeline } from './supportActivityTimeline.js';
import { pickNewVenueSpeech } from './venueSpeech.js';

const LV = 'lv912345678901';
const OPENED = Date.parse('2026-12-23T12:00:00Z');
const row = (no, text, at, more = {}) => ({ id: `r${no}`, liveId: LV, commentNo: String(no), text, userId: `1000${no}`, nickname: `N${no}`, name: `N${no}`, capturedAt: at, ...more });

/** 開いたときにあった行 first → 開いてから after ミリ秒後に second も届く。声にした文を返す。 */
const ENTRIES = {
  '会場(吹き出しと声)': async (first, second, now) => {
    const opts = (at) => ({ maxEmit: 24, primeEmit: 0, oldNoGap: 300, now: at });
    const opened = pickNewVenueSpeech(first, {}, opts(OPENED));
    return pickNewVenueSpeech([...first, ...second], opened, opts(now)).speeches.map((s) => s.text);
  },
  'スマホへ送る声': async (first, second, now) => {
    let clock = OPENED;
    const read = [];
    const sender = createPhoneVoiceSender({
      listStyleIds: async () => [3],
      loadSettings: async () => ({}),
      synth: async (text) => { read.push(text); return new ArrayBuffer(8); },
      encode: async () => new Uint8Array([1]),
      post: async () => true,
      now: () => clock,
    });
    const tick = (comments) => sender.tick({ wanted: true, liveId: LV, rows: buildCommentTimelineMirrorSnapshot({ liveId: LV, comments, capturedAt: clock })?.rows });
    await tick(first);
    clock = now;
    await tick([...first, ...second]);
    return read;
  },
};
/** 書かれた時刻では見分けない入口(コメビュは読む直前に古いものを捨てる。スマホの時計は PC とずれる)。 */
const NO_CLOCK_ENTRIES = {
  'コメビュの声': async (first, second) => {
    const items = (rows) => buildSupportActivityTimeline(rows, [], { order: 'asc', limit: 200 });
    const opened = splitVoiceBacklogByCommentNo(items(first), 0);
    return splitVoiceBacklogByCommentNo(items(second), opened.maxNo).fresh.map((x) => x.text);
  },
  'スマホ本体の声': async (first, second) => {
    const read = [];
    const voice = createNativeSpeechVoice({
      cap: { isNativePlatform: () => true, isPluginAvailable: () => true, Plugins: { TextToSpeech: { speak: async ({ text }) => { read.push(text); }, stop: async () => {} } } },
      Audio: class { play() {} pause() {} },
    });
    const rows = (comments) => buildCommentTimelineMirrorSnapshot({ liveId: LV, comments, capturedAt: OPENED })?.rows;
    voice.toggle();
    voice.onRows(rows(first));
    voice.onRows(rows([...first, ...second]));
    await new Promise((r) => { setTimeout(r, 0); });
    voice.toggle();
    return read;
  },
};

describe.each(Object.entries({ ...ENTRIES, ...NO_CLOCK_ENTRIES }))('%s', (_name, readAfterOpen) => {
  const first = [row(500, 'さっき', OPENED - 20_000)];

  it('開いたあとに書かれたコメントは読む', async () => {
    expect(await readAfterOpen(first, [row(501, 'いま来た', OPENED + 10_000)], OPENED + 11_000)).toEqual(['いま来た']);
  });
  it('さかのぼって読み足した過去分は、番号が新しくても読まない', async () => {
    const late = [row(501, '3時間前', OPENED - 10_800_000, { skipVoice: true }), row(502, 'いま来た', OPENED + 10_000)];
    expect(await readAfterOpen(first, late, OPENED + 11_000)).toEqual(['いま来た']);
  });
  it('番号がずっと小さい過去分は読まない', async () => {
    const late = [row(100, '最初の方', OPENED - 3_600_000), row(501, 'いま来た', OPENED + 10_000)];
    expect(await readAfterOpen(first, late, OPENED + 11_000)).toEqual(['いま来た']);
  });
});

describe.each(Object.entries(ENTRIES))('%s: 書かれた時刻で見分ける', (_name, readAfterOpen) => {
  it('番号の近い過去分が遅れて届いても読まない', async () => {
    const first = [row(500, 'さっき', OPENED - 20_000)];
    const late = [row(490, '2分前', OPENED - 120_000), row(501, 'いま来た', OPENED + 10_000)];
    expect(await readAfterOpen(first, late, OPENED + 11_000)).toEqual(['いま来た']);
  });
});
