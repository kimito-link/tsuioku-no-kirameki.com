import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  KEY_VOICEVOX_GUIDE_SEEN,
  VOICEVOX_GUIDE_LINK_TEXT,
  VOICEVOX_GUIDE_MIN_LIGHT_READS,
  VOICEVOX_GUIDE_TEXT,
  VOICEVOX_GUIDE_URL,
  shouldShowVoicevoxGuide
} from './voicevoxGuide.js';

describe('voicevoxGuide: VOICEVOX への案内を出す条件', () => {
  it('VOICEVOX が見つからず、PC の声で3件以上読んだら出す', () => {
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 3 })).toBe(true);
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 10 })).toBe(true);
  });

  it('PC の声で読んだのが2件以下なら、まだ出さない', () => {
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 2 })).toBe(false);
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true })).toBe(false);
  });

  it('VOICEVOX が見つかっている(engineMissingLight=false)なら出さない', () => {
    expect(shouldShowVoicevoxGuide({ engineMissingLight: false, lightReadCount: 10 })).toBe(false);
  });

  it('一度閉じたら(seen=true)二度と出さない', () => {
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 10, seen: true })).toBe(false);
  });

  it('混雑で PC の声に切り替わっただけ(lightVoiceActive)では出さない', () => {
    expect(shouldShowVoicevoxGuide({ engineMissingLight: false, lightVoiceActive: true, lightReadCount: 10 })).toBe(false);
    expect(shouldShowVoicevoxGuide({ lightVoiceActive: true, lightReadCount: 10 })).toBe(false);
  });

  it('VOICEVOX に戻ったら消す(engineMissingLight=false)', () => {
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 10 })).toBe(true);
    expect(shouldShowVoicevoxGuide({ engineMissingLight: false, lightReadCount: 10 })).toBe(false);
  });

  it('エンジン不在に切り替わった時点を基準にし、混雑で読んだ分は数えない', () => {
    // 不在に切り替わる前に混雑で5件読んでいた → そこから3件で出す(合計ではなく差分)。
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 7, lightReadBaseline: 5 })).toBe(false);
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 8, lightReadBaseline: 5 })).toBe(true);
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 5, lightReadBaseline: 5 })).toBe(false);
    // 基準が無い(0)なら、不在になってから3件で出す。
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightReadCount: 3 })).toBe(true);
  });

  it('保存鍵・文言・URL は決めた通り', () => {
    expect(KEY_VOICEVOX_GUIDE_SEEN).toBe('nls_voicevox_guide_seen_v1');
    expect(VOICEVOX_GUIDE_TEXT).toBe('いまは PC の声で読んでいます。VOICEVOX を起動すると自動で切り替わります。');
    expect(VOICEVOX_GUIDE_LINK_TEXT).toBe('VOICEVOX を入れる(無料)');
    expect(VOICEVOX_GUIDE_URL).toBe('https://voicevox.hiroshiba.jp/');
    expect(VOICEVOX_GUIDE_MIN_LIGHT_READS).toBe(3);
  });
});

describe('voicevoxGuide: 2画面の配線(会場・コメビュ)', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const venue = read('../extension/venueBar.js');
  const comeview = read('../extension/comeview-entry.js');
  const hint = read('../extension/voicevoxGuideHint.js');

  it('会場とコメビュの両方が同じ部品を呼ぶ(片方だけ直したら赤)', () => {
    expect(venue).toContain("from './voicevoxGuideHint.js'");
    expect(comeview).toContain("from './voicevoxGuideHint.js'");
    expect(venue).toContain('mountVoicevoxGuideHint');
    expect(comeview).toContain('mountVoicevoxGuideHint');
  });

  it('部品は文言・URL・条件を voicevoxGuide.js から取る(直書きしない)', () => {
    expect(hint).toContain('VOICEVOX_GUIDE_TEXT');
    expect(hint).toContain('VOICEVOX_GUIDE_URL');
    expect(hint).toContain('shouldShowVoicevoxGuide');
    expect(hint).not.toContain('VOICEVOX を入れる');
    expect(hint).not.toContain('VOICEVOX を起動すると自動で切り替わります');
    expect(venue).not.toContain('VOICEVOX を入れる');
    expect(comeview).not.toContain('VOICEVOX を入れる');
  });

  it('ローカル計器(出した/押した/閉じた/戻った)を同じ部品が数える', () => {
    for (const key of [
      'voicevoxGuideShownTotal',
      'voicevoxGuideLinkClickTotal',
      'voicevoxGuideDismissTotal',
      'voicevoxGuideRecoverTotal'
    ]) {
      expect(hint).toContain(key);
      expect(read('./voiceDiag.js')).toContain(key);
    }
  });

  it('会場を開いている間は出さない(html.nlsb-venue-open)・閉じたら再判定する', () => {
    expect(hint).toContain('nlsb-venue-open');
    const setOpen = venue.slice(venue.indexOf('const setOpen = (nextOpen, persist) => {'));
    expect(setOpen).toContain('venueVoicevoxGuide?.update(voicePlayer.diag)');
    // 固定オフセットの退避(#nlsb-first-hint の高さ決め打ち)は捨てた。
    expect(hint).not.toContain('--stacked');
    expect(hint).not.toContain('bottom:164px');
    // 初回の吹き出しがある間は待つ(消えたら出す)。
    expect(hint).toContain('avoidSelector');
  });

  it('読み上げ OFF・動画切替でも案内を消し、戻った回数が増えたときだけ recover を数える', () => {
    const player = read('./voicePlayer.js');
    const disable = player.slice(player.indexOf('  disable({ persist = true } = {}) {'), player.indexOf('  _scheduleEngineRetry(serial) {'));
    expect(disable).toContain('this._emitDiag()');
    const pageGate = player.slice(player.indexOf('  setPageAllowed(allowed) {'), player.indexOf('   * エンジンへつなぐ。'));
    expect(pageGate).toContain('this._emitDiag()');
    const cvDisable = comeview.slice(comeview.indexOf('function disableVoiceReading({ persist = true } = {}) {'));
    expect(cvDisable.slice(0, 700)).toContain('_cvVoicevoxGuide?.update(_voiceDiag)');
    expect(hint).toContain('lastRecoverTotal');
    expect(hint).toContain('recoverTotal > lastRecoverTotal');
  });

  it('コメビュは二重に出さない(<span>・#cvVoiceLag を隠す・flex-wrap)・再入を切る', () => {
    expect(comeview).toContain("duplicateSelector: '#cvVoiceLag'");
    expect(comeview).toContain('onDiag: () => _voiceDiagPublisher.request()');
    expect(hint).toContain("inline ? 'span' : 'div'");
    const html = readFileSync(new URL('../../extension/comeview.html', import.meta.url), 'utf8');
    expect(html).toMatch(/\.cv-voice-controls \{[^}]*flex-wrap: wrap;/);
  });

  it('コメビュの inline は既存の色の変数を使う(NO-AI-SLOP §1)', () => {
    expect(hint).toContain('var(--cv-row,');
    expect(hint).toContain('var(--cv-text,');
    expect(hint).toContain('var(--cv-border,');
    expect(hint).toContain('var(--cv-accent,');
  });

  it('storage 読み込み前の state を取りこぼさない・lightSpokenTotal も見る', () => {
    expect(hint).toContain('pendingState');
    expect(hint).toContain('update(pendingState)');
    expect(hint).toContain('s?.lightReadCount ?? s?.lightSpokenTotal');
  });

  it('会場は案内の update を publish より先に呼ぶ(初回の書き込みに回数を載せる)', () => {
    const onDiag = venue.slice(venue.indexOf('onDiag: (/** @type {import(\'../lib/voiceDiag.js\').VoiceDiagState} */ diag) => {'));
    const updateAt = onDiag.indexOf('venueVoicevoxGuide?.update(diag)');
    const publishAt = onDiag.indexOf('publishVenueVoiceDiag(diag)');
    expect(updateAt).toBeGreaterThan(-1);
    expect(publishAt).toBeGreaterThan(-1);
    expect(updateAt).toBeLessThan(publishAt);
  });
});
