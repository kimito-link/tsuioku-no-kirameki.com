import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { isBroadcastId } from '../lib/broadcastUrl.js';

// コメビュの実際の切替・停止・再生ループを、画面やブラウザを開かずに動かす。
const source = readFileSync(new URL('./comeview-entry.js', import.meta.url), 'utf8');
const functions = ['switchToLiveId', 'abortVoiceSynths', 'stopVoicePlayback', 'drainVoiceQueue']
  .map((name) => source.match(new RegExp(`^(?:async )?function ${name}\\([^]*?^}`, 'm'))[0]).join('\n');

async function playing() {
  vi.useFakeTimers();
  const pause = vi.fn();
  const play = vi.fn();
  const noop = () => {};
  const item = { enqueuedAt: Date.now(), userKey: 'a' };
  const state = {
    Date, setTimeout, clearTimeout, isBroadcastId, resolveComeviewReadId: async (id) => id,
    _liveId: 'lv1', _livePush: { ensure: noop }, paintCvLiveMeta: noop, updateCommentCount: noop,
    _renderedKeys: new Set(), _seenCommentNos: new Set(), _voiceBatchSeenNos: new Set(),
    _voiceReadNos: new Set(), _seenGiftAtBySig: new Map(), requestFullRefresh: noop,
    _voiceQueue: [item], _voiceGeneration: 0, _voiceReadingEnabled: true, _voicePlaying: false,
    _voiceEngineMissing: false, _voiceDrainStuckTimer: null, VOICE_DRAIN_STUCK_MS: 60000,
    _voiceSynthAborts: new Set(), _voicePrefetches: new Map([[item, { promise: Promise.resolve(new ArrayBuffer(44)) }]]),
    _voiceDiag: { playbackTimeoutTotal: 0, spokenTotal: 0 }, _voicePaceState: {}, _voiceVolumePercent: 100,
    _voiceAssignments: {}, _voiceStyleIds: [], resetVoiceDiagForNewLive: noop, resetVoicePaceArrival: noop,
    isObsMode: () => false, isVoiceItemStale: () => ({ stale: false }), isStreamedVoice: () => false,
    isNegativeHidden: () => false, markVoicePhase: noop, startVoicePrefetch: noop, foldVoiceStageEma: noop,
    measureVoiceGapMs: () => -1, computeVoiceCongestion: () => ({}), resolveVoiceForUser: noop,
    comeviewSpeedBoost: noop, computeVoicePlaybackRate: () => 1, observeVoicePlayback: noop,
    updateVoiceLagNotice: noop, publishVoiceDiag: noop, noteVoicePacePlayed: noop,
    applyVoiceVolumeToWav: (wav) => wav, measureVoiceWavLevel: noop, voiceTargetPeak: noop,
    Blob, URL: { createObjectURL: () => 'blob:voice', revokeObjectURL: noop },
    Audio: class extends EventTarget { play = play; pause = pause; },
  };
  const api = runInNewContext(`${functions}\n({ switchToLiveId, drainVoiceQueue })`, state);
  const done = api.drainVoiceQueue();
  await vi.advanceTimersByTimeAsync(1);
  expect(play).toHaveBeenCalledOnce();
  return { state, pause, done, switchToLiveId: api.switchToLiveId };
}

afterEach(() => vi.useRealTimers());

it('コメビュは同じ配信では読み続け、別の配信に移ったら再生中の声も先読みも止める', async () => {
  const { state, pause, done, switchToLiveId } = await playing();
  const abort = vi.fn();
  state._voiceSynthAborts.add({ abort });
  await switchToLiveId('lv1');
  expect(pause).not.toHaveBeenCalled();
  await switchToLiveId('lv2');
  expect(state._liveId).toBe('lv2');
  expect(pause).toHaveBeenCalledOnce();
  expect(abort).toHaveBeenCalledOnce();
  await done;
  expect(state._voiceDiag.spokenTotal).toBe(0);
});

it('コメビュの再生が時間切れになったら音も止める', async () => {
  const { state, pause, done } = await playing();
  await vi.advanceTimersByTimeAsync(20000);
  await done;
  expect(state._voiceDiag.playbackTimeoutTotal).toBe(1);
  expect(pause).toHaveBeenCalledOnce();
});
