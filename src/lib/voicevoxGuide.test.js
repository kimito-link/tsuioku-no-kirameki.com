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
});
