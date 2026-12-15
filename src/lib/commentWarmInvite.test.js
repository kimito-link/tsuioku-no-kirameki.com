/** @vitest-environment happy-dom */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { computeAtmosphereBalance } from './atmosphereBalance.js';
import { paintAtmosphereHost } from './atmosphereBalanceRender.js';
import { moodTemperatureLabel } from './commentEmotionHeatmap.js';
import { deriveCommentPostUiState } from './commentPostUi.js';
import { createVenueComposeBox, paintVenueComposeWarmInvite } from './venueComposeBox.js';
import {
  COMMENT_WARM_INVITE_HOLD_MS,
  COMMENT_WARM_INVITE_TEXT,
  commentPlaceholderWithWarmInvite,
  moodIsStrongPositive,
  stepCommentWarmInvite,
} from './commentWarmInvite.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const HOLD = COMMENT_WARM_INVITE_HOLD_MS;

describe('場が赤のときだけ送信欄へ一言(ちらつかない)', () => {
  it('赤は既存の「ポジティブ」だけ。ややポジティブや青は出さない', () => {
    expect(moodIsStrongPositive(0.6)).toBe(true);
    expect(moodTemperatureLabel(0.6)).toBe('ポジティブ');
    expect(moodIsStrongPositive(0.2)).toBe(false);
    expect(moodTemperatureLabel(0.2)).toBe('ややポジティブ');
    expect(moodIsStrongPositive(0)).toBe(false);
    expect(moodIsStrongPositive(-0.6)).toBe(false);
    expect(moodIsStrongPositive(Number.NaN)).toBe(false);
  });

  it('赤が短いあいだは出さず、続ききってから出す', () => {
    let state = stepCommentWarmInvite(null, { temp: 0.8, now: 0, live: true });
    expect(state.text).toBe('');
    state = stepCommentWarmInvite(state, { temp: 0.8, now: 500, live: true });
    expect(state.text).toBe('');
    state = stepCommentWarmInvite(state, { temp: 0, now: 800, live: true });
    expect(state.text).toBe('');
    state = stepCommentWarmInvite(null, { temp: 0.8, now: 0, live: true });
    state = stepCommentWarmInvite(state, { temp: 0.8, now: HOLD, live: true });
    expect(state.shown).toBe(true);
    expect(state.text).toBe(COMMENT_WARM_INVITE_TEXT);
  });

  it('出たあとの短い往復では消さず、赤でなくなったままなら消す', () => {
    let state = stepCommentWarmInvite(null, { temp: 0.8, now: 0, live: true });
    state = stepCommentWarmInvite(state, { temp: 0.8, now: HOLD, live: true });
    expect(state.text).toBe(COMMENT_WARM_INVITE_TEXT);
    state = stepCommentWarmInvite(state, { temp: 0.1, now: HOLD + 400, live: true });
    expect(state.text).toBe(COMMENT_WARM_INVITE_TEXT);
    state = stepCommentWarmInvite(state, { temp: 0.8, now: HOLD + 800, live: true });
    expect(state.text).toBe(COMMENT_WARM_INVITE_TEXT);
    state = stepCommentWarmInvite(state, { temp: -0.5, now: HOLD + 900, live: true });
    state = stepCommentWarmInvite(state, { temp: -0.5, now: HOLD + 900 + HOLD, live: true });
    expect(state.shown).toBe(false);
    expect(state.text).toBe('');
  });

  it('ライブでない画面では赤でも出さない', () => {
    let state = stepCommentWarmInvite(null, { temp: 0.9, now: 0, live: false });
    state = stepCommentWarmInvite(state, { temp: 0.9, now: HOLD * 2, live: false });
    expect(state.text).toBe('');
  });

  it('空欄の案内だけ差し替え、接続できないときの案内は残す', () => {
    const idle = deriveCommentPostUiState({ hasWatchUrl: true, hasLiveId: true, hasText: false }).placeholder;
    const blocked = deriveCommentPostUiState({ hasWatchUrl: false, hasLiveId: false }).placeholder;
    expect(commentPlaceholderWithWarmInvite(idle, COMMENT_WARM_INVITE_TEXT)).toBe(COMMENT_WARM_INVITE_TEXT);
    expect(commentPlaceholderWithWarmInvite(blocked, COMMENT_WARM_INVITE_TEXT)).toBe(blocked);
    expect(commentPlaceholderWithWarmInvite(idle, '')).toBe(idle);
  });

  it('描いた場の温度を、計算し直さず同じ値で読む', () => {
    const source = Array.from({ length: 24 }, (_, i) => ({ text: 'ありがとう', userId: `u${i}`, name: '花' }));
    const bal = computeAtmosphereBalance(source);
    expect(moodTemperatureLabel(bal.temp)).toBe('ポジティブ');
    const host = document.createElement('div');
    document.body.append(host);
    paintAtmosphereHost(host, source);
    expect(host.getAttribute('data-mood-temp')).toBe(String(bal.temp));
    paintAtmosphereHost(host, source);
    expect(host.getAttribute('data-mood-temp')).toBe(String(bal.temp));
  });

  it('会場の送信欄は赤が続いたときだけ一言になり、それ以外は元の案内', () => {
    const form = createVenueComposeBox(async () => ({ ok: true }));
    const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    expect(input.placeholder).toBe('ここから発言');
    paintVenueComposeWarmInvite(form, 0.8, 0, true);
    expect(input.placeholder).toBe('ここから発言');
    paintVenueComposeWarmInvite(form, 0.2, HOLD, true);
    expect(input.placeholder).toBe('ここから発言');
    paintVenueComposeWarmInvite(form, 0.8, HOLD, true);
    paintVenueComposeWarmInvite(form, 0.8, HOLD * 2, true);
    expect(input.placeholder).toBe(COMMENT_WARM_INVITE_TEXT);
    paintVenueComposeWarmInvite(form, 0, HOLD * 2 + 200, true);
    expect(input.placeholder).toBe(COMMENT_WARM_INVITE_TEXT);
    paintVenueComposeWarmInvite(form, 0, HOLD * 3 + 200, true);
    expect(input.placeholder).toBe('ここから発言');
    const video = createVenueComposeBox(async () => ({ ok: true }));
    paintVenueComposeWarmInvite(video, 0.9, 0, false);
    paintVenueComposeWarmInvite(video, 0.9, HOLD * 3, false);
    expect(/** @type {HTMLInputElement} */ (video.querySelector('input')).placeholder).toBe('ここから発言');
  });
});

describe('一言は送信欄のあるライブの画面へ配線する', () => {
  it('横の欄は描いた温度を読み、動画の印があるときはライブ扱いにしない', () => {
    const popup = read('src/extension/popup-entry.js');
    expect(popup).toContain('commentPlaceholderWithWarmInvite');
    expect(popup).toContain("getAttribute('data-nl-video-watch') !== '1'");
    expect(popup).toContain("getAttribute('data-mood-temp')");
  });

  it('会場は描いた温度を読み、ライブでないページでは出さない口を持つ', () => {
    const bar = read('src/extension/venueBar.js');
    expect(bar).toContain('paintVenueComposeWarmInvite');
    expect(bar).toContain('readPaintedMoodTemp');
    expect(bar).toContain('options.isLivePage');
    const inline = read('extension-youtube/src/venue-inline-entry.js');
    expect(inline).toContain('isLivePage: isCurrentWatchLiveNow');
  });
});
