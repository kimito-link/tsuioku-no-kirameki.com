import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICE_ENGINE_RETRY_MS } from './voicePlayer.js';
import {
  VOICEVOX_GUIDE_CLOSE_LABEL,
  VOICEVOX_GUIDE_LINK_LABEL,
  VOICEVOX_GUIDE_TEXT,
  VOICE_ENGINE_MISSING_LIGHT_TEXT
} from './voiceLagNotice.js';
import {
  VOICEVOX_GUIDE_SEEN_KEY,
  VOICEVOX_OFFICIAL_URL,
  isVoicevoxGuideSeen,
  readVoicevoxGuideSeen,
  shouldShowVoicevoxGuide,
  voicevoxGuideSeenPatch
} from './voicevoxGuide.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');

describe('shouldShowVoicevoxGuide', () => {
  it('VOICEVOX が無く PC の声のときだけ出す', () => {
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true }, false)).toBe(true);
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true }, undefined)).toBe(true);
  });

  it('混雑で PC の声になっているあいだは出さない', () => {
    expect(shouldShowVoicevoxGuide({ lightVoiceActive: true }, false)).toBe(false);
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true, lightVoiceActive: true }, false)).toBe(false);
    expect(shouldShowVoicevoxGuide({ engineMissingLight: false, lightVoiceActive: false }, false)).toBe(false);
    expect(shouldShowVoicevoxGuide(null, false)).toBe(false);
  });

  it('閉じたあとは出さない', () => {
    expect(shouldShowVoicevoxGuide({ engineMissingLight: true }, true)).toBe(false);
    expect(isVoicevoxGuideSeen(true)).toBe(true);
    expect(isVoicevoxGuideSeen('true')).toBe(false);
    expect(readVoicevoxGuideSeen({ [VOICEVOX_GUIDE_SEEN_KEY]: true })).toBe(true);
    expect(readVoicevoxGuideSeen({ [VOICEVOX_GUIDE_SEEN_KEY]: false })).toBe(false);
    expect(readVoicevoxGuideSeen(null)).toBe(false);
    expect(voicevoxGuideSeenPatch()).toEqual({ [VOICEVOX_GUIDE_SEEN_KEY]: true });
    expect(VOICEVOX_GUIDE_SEEN_KEY).toBe('nls_voicevox_guide_seen_v1');
  });
});

describe('文言と自動の戻り', () => {
  it('PC の声の一言は VOICEVOX を求めず、違いと切り替わりは案内だけが言う', () => {
    expect(VOICEVOX_OFFICIAL_URL).toBe('https://voicevox.hiroshiba.jp/');
    expect(VOICE_ENGINE_RETRY_MS).toBe(8000);
    expect(VOICE_ENGINE_MISSING_LIGHT_TEXT).not.toContain('VOICEVOX');
    expect(VOICEVOX_GUIDE_TEXT).toContain('起動すると自動で切り替わり');
    expect(VOICEVOX_GUIDE_TEXT).toContain('無料');
    expect(VOICEVOX_GUIDE_LINK_LABEL).toBe('公式サイトから入手');
    expect(VOICEVOX_GUIDE_CLOSE_LABEL).toBe('閉じる');
    const player = readFileSync(join(HERE, 'voicePlayer.js'), 'utf8');
    expect(player).toContain('export const VOICE_ENGINE_RETRY_MS = 8000');
    expect(player).toContain('void this._connect(serial);');
    expect(player).toContain('this._setEngineMissing(false)');
    const comeview = readFileSync(join(SRC, 'extension', 'comeview-entry.js'), 'utf8');
    expect(comeview).toContain('}, VOICE_ENGINE_RETRY_MS)');
    expect(comeview).toContain('setVoiceEngineMissing(false)');
  });
});

describe('配線', () => {
  const mount = readFileSync(join(SRC, 'extension', 'voicevoxGuideMount.js'), 'utf8');
  const venue = readFileSync(join(SRC, 'extension', 'venueBar.js'), 'utf8');
  const comeview = readFileSync(join(SRC, 'extension', 'comeview-entry.js'), 'utf8');
  const html = readFileSync(join(SRC, '..', 'extension', 'comeview.html'), 'utf8');

  it('会場とコメビュが同じ案内を、今の読み上げの一言の隣に置く', () => {
    expect(venue).toContain('attachVoiceLagGuide');
    expect(mount).toContain("className = 'nlsb-voicevox-guide'");
    expect(comeview).toContain('mountVoicevoxGuide');
    expect(comeview).toContain('paintVoicevoxGuide');
    expect(html).toContain('id="cvVoicevoxGuide"');
    expect(mount).toContain('VOICEVOX_OFFICIAL_URL');
    expect(mount).toContain('VOICEVOX_GUIDE_CLOSE_LABEL');
    expect(mount).not.toMatch(/起動する|voicevox\.exe/);
  });

  it('公式サイトの URL を案内の正本以外に書かない', () => {
    /** @type {string[]} */
    const hits = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!name.endsWith('.js') || name.includes('.test.')) continue;
        const src = readFileSync(full, 'utf8');
        if (src.includes('https://voicevox.hiroshiba.jp/')) {
          hits.push(relative(SRC, full).split(sep).join('/'));
        }
      }
    };
    walk(SRC);
    expect(hits).toEqual(['lib/voicevoxGuide.js']);
  });
});
