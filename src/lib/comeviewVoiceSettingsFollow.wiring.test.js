import { invalidateVoiceAssignmentPrefetches } from './voiceAssignmentPrefetch.js';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * コメビュが「別の窓で変えた読み上げ設定」に追従する(2026-12-14 QA)。
 *   名前読みの ON/OFF は起動時に1回読むだけで onChanged に無かった。会場や2つ目のコメビュで切り替えても、
 *   開いたままのコメビュは開き直すまで前の設定で読み続け、ボタンの表示も古いままだった。
 *   直し方: 設定キーの一覧を1つ(COMEVIEW_VOICE_SETTING_KEYS)にし、起動時も onChanged も applyVoiceSettings を通す。
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = readFileSync(path.join(repoRoot, 'src/extension/comeview-entry.js'), 'utf8').replace(/\r\n/g, '\n');

const listMatch = src.match(/const COMEVIEW_VOICE_SETTING_KEYS = \[([^\]]*)\];/);
const listedKeys = listMatch ? listMatch[1].split(',').map((k) => k.trim()).filter(Boolean) : [];
const iApply = src.indexOf('function applyVoiceSettings(values) {');
const applySrc = iApply >= 0 ? src.slice(iApply, src.indexOf('\n}\n', iApply) + 2) : '';
const iInit = src.indexOf('async function initializeVoiceReading() {');
const initSrc = src.slice(iInit, src.indexOf('\n}\n', iInit));
const iWire = src.indexOf('function wireStorageChanges() {');
const wireSrc = src.slice(iWire, src.indexOf('\nfunction wireButtons()', iWire));

describe('コメビュの読み上げ設定キーは1つの一覧', () => {
  it('★名前読み・人ごとの声・音量・人ごとの読み方・記号がすべて入っている', () => {
    expect(listedKeys).toEqual(expect.arrayContaining([
      'VOICE_READ_NAME_KEY', 'VOICE_ASSIGNMENTS_KEY', 'KEY_VOICE_VOLUME_PERCENT', 'KEY_VOICE_PERSON_MODES', 'KEY_VOICE_SKIP_SYMBOLS'
    ]));
  });
  it('★一覧のキーはすべて applyVoiceSettings が当てる(起動時だけ読んで追従しない設定を作らない)', () => {
    expect(applySrc).not.toBe('');
    for (const k of listedKeys) expect(applySrc).toContain(`has(${k})`);
  });
});

describe('起動時と onChanged が同じ入口を通る', () => {
  it('起動時は一覧のキーを読み、applyVoiceSettings で当てる', () => {
    expect(initSrc).toContain('...COMEVIEW_VOICE_SETTING_KEYS');
    expect(initSrc).toContain('applyVoiceSettings(');
  });
  it('★別の窓での変更(onChanged)も、変わったキーだけ applyVoiceSettings へ渡す', () => {
    expect(wireSrc).toMatch(/applyVoiceSettings\(Object\.fromEntries\(\s*COMEVIEW_VOICE_SETTING_KEYS\.filter\(\(k\) => changes\[k\]\)/);
  });
  it('読み上げの ON/OFF も onChanged で追従する(今までどおり)', () => {
    expect(wireSrc).toContain('changes[VOICE_READING_ENABLED_KEY]');
  });
});

describe('applyVoiceSettings の動き', () => {
  /** comeview-entry の関数本体を、周りの状態だけ差し替えて動かす。 */
  function run(/** @type {Record<string, unknown>} */ values, initial = {}) {
    const state = { _voiceAssignments: 'old-a', _voiceVolumePercent: 'old-v', _voicePersonModes: 'old-p', _voiceReadNameEnabled: false, symbols: 'old-s', toggles: 0, ...initial };
    const body = `${applySrc}\napplyVoiceSettings(values);\nreturn { _voiceAssignments, _voiceVolumePercent, _voicePersonModes, _voiceReadNameEnabled };`;
    const fn = new Function(
      'values', 'state', 'VOICE_ASSIGNMENTS_KEY', 'VOICE_READ_NAME_KEY', 'KEY_VOICE_VOLUME_PERCENT', 'KEY_VOICE_PERSON_MODES', 'KEY_VOICE_SKIP_SYMBOLS',
      'normalizeVoiceAssignments', 'normalizeVoiceVolumePercent', 'voicePersonModeMap', 'setVoiceSymbolSkip', 'updateVoiceToggle', 'invalidateVoiceAssignmentPrefetches', '_voicePrefetches',
      `let { _voiceAssignments, _voiceVolumePercent, _voicePersonModes, _voiceReadNameEnabled } = state;\n${body}`
    );
    const out = fn(
      values, state, 'assign', 'readName', 'volume', 'person', 'symbols',
      (/** @type {unknown} */ v) => `A:${String(v)}`, (/** @type {unknown} */ v) => `V:${String(v)}`, (/** @type {unknown} */ v) => `P:${String(v)}`,
      (/** @type {unknown} */ v) => { state.symbols = `S:${String(v)}`; }, () => { state.toggles += 1; }, invalidateVoiceAssignmentPrefetches, new Map()
    );
    return { ...out, symbols: state.symbols, toggles: state.toggles };
  }
  it('★名前読みが別の窓で ON になったら、次の声から名前も読み、ボタンも ON に描き直す', () => {
    const r = run({ readName: true });
    expect(r._voiceReadNameEnabled).toBe(true);
    expect(r.toggles).toBe(1);
  });
  it('名前読みのキーが消えたら既定(OFF)へ戻す', () => {
    expect(run({ readName: undefined }, { _voiceReadNameEnabled: true })._voiceReadNameEnabled).toBe(false);
  });
  it('変わっていないキーには触らない', () => {
    const r = run({ volume: 150 });
    expect(r).toMatchObject({ _voiceVolumePercent: 'V:150', _voiceAssignments: 'old-a', _voicePersonModes: 'old-p', symbols: 'old-s', toggles: 0 });
  });
  it('人ごとの声・人ごとの読み方・記号も当てる', () => {
    const r = run({ assign: 'x', person: 'y', symbols: 'z' });
    expect(r).toMatchObject({ _voiceAssignments: 'A:x', _voicePersonModes: 'P:y', symbols: 'S:z' });
  });
});
