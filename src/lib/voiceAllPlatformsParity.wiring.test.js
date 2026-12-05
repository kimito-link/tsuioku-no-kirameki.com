import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/*
 * ★配線テスト(2026-12-05「読み上げを全サービスで通しで確かめる」)
 *   全サービスの通し点検で見つかった食い違いを、片方だけ戻されないようソース上で固定する。
 *   ① 声を決める人のキーは会場・コメビュ・スマホで同じ正本(voiceSpeakerKeyForItem)=同じ人は同じ声
 *   ② コメビュも読む役を譲ったら待ちの声を捨てる(会場の onLost: flushPendingQueue と同じ)
 *   ③ コメビュの混雑判定も点数(質問・まだ読まれていない人)を渡す(会場と同じ)
 *   ④ YouTube 等の会場(視聴ページの中・別窓)は「大事」と分かった件を VoicePlayer に伝える(externalImportance)
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, ...p), 'utf8');

describe('読み上げの全サービス・全画面のパリティ', () => {
  const cv = read('..', 'extension', 'comeview-entry.js');
  const vp = read('voicePlayer.js');
  const phone = read('phoneVoiceSender.js');
  const shim = read('..', '..', 'extension-youtube', 'src', 'ytNicoShim.js');

  it('① 会場・コメビュ・スマホの声のキーが同じ正本', () => {
    expect(vp).toMatch(/_voiceUserKeyForItem\(item\) \{\s*return voiceSpeakerKeyForItem\(item\)/);
    expect(cv).toMatch(/function voiceUserKeyForItem\(item\) \{\s*return voiceSpeakerKeyForItem\(/);
    expect(phone).toMatch(/resolveVoiceForUser\(voiceSpeakerKeyForItem\(p\)/);
  });

  it('② コメビュも読む役を譲ったら待ちの声を捨てる', () => {
    expect(cv).toMatch(/startVoiceReaderLease\([\s\S]{0,600}onLost: \(\) => \{ try \{ dropPendingVoiceQueue\(\)/);
  });

  it('③ コメビュの混雑判定も点数を渡す', () => {
    expect(cv).toMatch(/shouldSkipVoiceWhenBusy\(\{ queueLength: _voiceQueue\.length, importance, score: busyScore \}\)/);
    expect(cv).toMatch(/noteVoiceVoiced\(_voiceVoicedState, _liveId, item\.userKey\)/);
  });

  it('④ YouTube 等の会場(中の会場も別窓も)は大事な件を VoicePlayer に伝える', () => {
    expect(shim).toMatch(/globalThis\)\.__ytVoiceImportanceOfKey = ytImportantVoiceReasonOfKey/);
    expect(vp).toMatch(/globalThis\)\.__ytVoiceImportanceOfKey;/);
    expect(vp).toMatch(/this\.externalImportance\(item\) \|\| baseImportance/);
    expect(vp).toMatch(/previewImportant\(item\) \{\s*if \(this\.externalImportance\(item\)\) return true;/);
  });
});
