// ytStreamStartSpaScript.test.js — ページを読み直さずに別の動画へ移ったあと、最初に開いた動画の <script>(ytInitialPlayerResponse)
//   に残った startTimestamp を、次の配信の開始時刻として読まない(content-chat-entry.js readStartFromScripts)。
//   形は本物の player の応答(fixtures/real-dom/mlfY1WYFpEc.player.json)に、配信の liveBroadcastDetails を足したもの。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startMsFromTimestampBlob } from './ytStreamStart.js';

const realPlayer = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/real-dom/mlfY1WYFpEc.player.json', import.meta.url)), 'utf8'));
const NOW = Date.parse('2026-12-24T09:00:00+00:00');
const ARCHIVE_START = '2026-12-22T05:00:00+00:00';

/** 最初に開いたアーカイブのページの <script>(本物と同じく1行に詰めた JSON) */
const firstPageScript = `var ytInitialPlayerResponse = ${JSON.stringify({
  ...realPlayer,
  videoDetails: { ...realPlayer.videoDetails, isLiveContent: true, isLive: false },
  microformat: { playerMicroformatRenderer: { ...realPlayer.microformat.playerMicroformatRenderer, liveBroadcastDetails: { isLiveNow: false, startTimestamp: ARCHIVE_START, endTimestamp: '2026-12-22T07:00:00+00:00' } } },
})};`;

describe('startMsFromTimestampBlob: 動画を指定したとき', () => {
  it('その動画のプレーヤーの応答なら開始時刻を返す', () => {
    expect(startMsFromTimestampBlob(firstPageScript, NOW, 'mlfY1WYFpEc')).toBe(Date.parse(ARCHIVE_START));
  });

  it('ページ内で別の配信へ移ったあと、前の動画の <script> の開始時刻は返さない', () => {
    expect(startMsFromTimestampBlob(firstPageScript, NOW, 'LIVExxxxxxx')).toBeNull();
  });

  it('どの動画のものか分からない startTimestamp も、動画を指定したときは使わない', () => {
    expect(startMsFromTimestampBlob(`{"startTimestamp":"${ARCHIVE_START}"}`, NOW, 'mlfY1WYFpEc')).toBeNull();
  });
});

describe('content-chat-entry.js の読み方', () => {
  const src = readFileSync(fileURLToPath(new URL('../../../extension-youtube/src/content-chat-entry.js', import.meta.url)), 'utf8');
  it('いまの動画を渡して <script> を読み、覚えた値も動画ごとにする', () => {
    expect(src).toContain('readStartFromScripts(videoId)');
    expect(src).toContain('startMsFromTimestampBlob(text, Date.now(), videoId)');
    expect(src).toContain('scriptStartedAt?.vid === videoId');
  });
});
