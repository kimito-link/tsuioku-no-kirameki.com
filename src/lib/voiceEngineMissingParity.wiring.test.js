import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/*
 * ★配線テスト(2026-12-05): VOICEVOX が無いとき PC の声で読む、を会場とコメビュの両方が持っているか。
 *   読み上げは会場(VoicePlayer)とコメビュ(comeview-entry の独自実装)の2つあり、片方だけ直すと
 *   コメビュで読んでいる人には何も変わらない(comeviewVoiceParity.wiring.test.js と同じ理由)。
 *   判定・一言・1行読む口の正本は1か所ずつ: voiceLightFallback.shouldFallbackToLightWhenEngineMissing /
 *   voiceLagNotice.VOICE_ENGINE_MISSING_LIGHT_TEXT(diag.engineMissingLight) / voiceLightSpeaker.speakLightVoiceLine。
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const cv = readFileSync(join(HERE, '..', 'extension', 'comeview-entry.js'), 'utf8');
const vp = readFileSync(join(HERE, 'voicePlayer.js'), 'utf8');

/** 生存確認に失敗した分岐(PC の声へ切り替える所)だけを切り出す。 */
function probeFailBranch(src, connectName) {
  const at = src.indexOf(connectName);
  const i = src.indexOf('if (!probe.ok) {', at);
  const end = src.indexOf("'notfound'", i);
  expect(at).toBeGreaterThan(-1);
  expect(i).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(i);
  return src.slice(i, end);
}

describe('VOICEVOX が無いときの PC の声(会場 ⇄ コメビュ)', () => {
  const vpFail = probeFailBranch(vp, 'async _connect(serial)');
  const cvFail = probeFailBranch(cv, 'async function connectVoiceReading');

  it('両方とも同じ判定で PC の声に切り替え、ON のまま受け取る', () => {
    expect(vpFail).toContain('shouldFallbackToLightWhenEngineMissing(');
    expect(cvFail).toContain('shouldFallbackToLightWhenEngineMissing(');
    expect(vpFail).toMatch(/this\.enabled = true/);
    expect(cvFail).toMatch(/_voiceReadingEnabled = true/);
    // 起動案内(notfound)ではなく空(idle)にして、一言で知らせる
    expect(vpFail).toContain("onLoadingState('idle')");
    expect(cvFail).toContain("driveCvVoiceLoading('idle')");
    // 戻り道=既存の再接続
    expect(vpFail).toContain('_scheduleEngineRetry(serial)');
    expect(cvFail).toContain('scheduleVoiceEngineRetry(serial)');
  });

  it('両方とも1行読む口は共通の speakLightVoiceLine だけ', () => {
    expect(vp).toContain('speakLightVoiceLine(');
    expect(cv).toContain('speakLightVoiceLine(');
    // 独自に speechSynthesis を直接たたかない(正本を2つにしない)
    expect(cv).not.toMatch(/speechSynthesis\./);
    expect(vp).not.toMatch(/speechSynthesis\./);
  });

  it('両方とも居ない間は VOICEVOX に合成を頼まない', () => {
    const vpPrefetch = vp.slice(vp.indexOf('_startPrefetch(generation) {'), vp.indexOf('_refreshEngineBlock() {'));
    expect(vpPrefetch).toContain('if (this._engineMissing) return;');
    const cvPrefetch = cv.slice(cv.indexOf('function startVoicePrefetch(generation)'), cv.indexOf('async function playComeviewLightVoice'));
    expect(cvPrefetch).toContain('if (_voiceEngineMissing) return;');
  });

  it('両方とも再接続は静かに行い、居ない間も再接続を止めない', () => {
    expect(vp).toMatch(/const quiet = this\._engineMissing && this\.enabled;/);
    expect(cv).toMatch(/const quiet = _voiceEngineMissing && _voiceReadingEnabled;/);
    expect(vp).toContain('(this.enabled && !this._engineMissing)) return;\n      void this._connect(serial);');
    expect(cv).toContain('(_voiceReadingEnabled && !_voiceEngineMissing)) return;\n    void connectVoiceReading(serial);');
  });

  it('両方とも一言の材料は同じ計器 engineMissingLight', () => {
    expect(vp).toContain('this.diag.engineMissingLight = next;');
    expect(cv).toContain('_voiceDiag.engineMissingLight = _voiceEngineMissing;');
  });
});
