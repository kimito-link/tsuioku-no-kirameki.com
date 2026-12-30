/** @vitest-environment happy-dom */
import { expect, it } from 'vitest';
import { INFLUENCE_ANNOUNCE_KEY } from '../../lib/influentialViewer.js';
import { KEY_VOICE_CHORUS_ENABLED } from '../../lib/voiceChorus.js';
import { KEY_VOICE_SKIP_SYMBOLS } from '../../lib/voiceKeys.js';
import { KEY_VOICE_NARROW_MODE } from '../../lib/voiceNarrowing.js';
import { KEY_VOICE_QUALITY } from '../../lib/voiceQuality.js';
import { KEY_VOICE_VOLUME_PERCENT } from '../../lib/voiceVolume.js';
import { wireInfluenceAnnounce } from './wireInfluenceAnnounce.js';
import { wireVoiceChorusToggle } from './wireVoiceChorusToggle.js';
import { wireVoiceNarrowSelect } from './wireVoiceNarrowSelect.js';
import { wireVoiceQualitySelect } from './wireVoiceQualitySelect.js';
import { wireVoiceSkipSymbolsToggle } from './wireVoiceSkipSymbolsToggle.js';
import { wireVoiceVolumeSlider } from './wireVoiceVolumeSlider.js';

const check = (id) => `<input type="checkbox" id="${id}">`;
const select = (id, values) => `<select id="${id}">${values.map((v) => `<option value="${v}">${v}</option>`).join('')}</select>`;
const CASES = [
  ['影響力の人数', wireInfluenceAnnounce, INFLUENCE_ANNOUNCE_KEY, check('influenceAnnounceToggle'), true, false, false],
  ['合唱', wireVoiceChorusToggle, KEY_VOICE_CHORUS_ENABLED, check('voiceChorusToggle'), true, false, true],
  ['記号を読まない', wireVoiceSkipSymbolsToggle, KEY_VOICE_SKIP_SYMBOLS, check('voiceSkipSymbolsToggle'), true, false, true],
  ['声の絞り込み', wireVoiceNarrowSelect, KEY_VOICE_NARROW_MODE, select('voiceNarrowSelect', ['off', 'auto', 'on']), 'on', 'off', 'auto'],
  ['音質', wireVoiceQualitySelect, KEY_VOICE_QUALITY, select('voiceQualitySelect', ['standard', 'high']), 'high', 'standard', 'standard'],
  ['音量', wireVoiceVolumeSlider, KEY_VOICE_VOLUME_PERCENT, '<input type="range" min="0" max="200" id="voiceVolumeRange">', 40, 80, 100]
];

/** 読み取りの返事を、呼ばれるまで待たせる保存先 */
function slowStorage(key, saved) {
  const data = { [key]: saved };
  let answer;
  let fail;
  const old = { ...data };
  return {
    data,
    answer: () => answer(old),
    fail: () => fail(new Error('storage')),
    get: () => new Promise((resolve, reject) => { answer = resolve; fail = reject; }),
    set: async (items) => { Object.assign(data, items); }
  };
}
const control = () => document.body.firstElementChild;
const value = (el) => (el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value);
const settle = () => new Promise((resolve) => setTimeout(resolve));

for (const [name, wire, key, html, saved, picked, fallback] of CASES) {
  it(`${name}: 保存値が後から届いても、先に選んだ値を戻さない`, async () => {
    document.body.innerHTML = html;
    const storage = slowStorage(key, saved);
    wire(document, storage);
    const el = control();
    if (el.type === 'checkbox') el.checked = picked;
    else el.value = String(picked);
    el.dispatchEvent(new Event('change'));
    storage.answer();
    await settle();
    expect(value(el)).toBe(picked);
    expect(storage.data[key]).toBe(picked);
  });

  it(`${name}: 触っていなければ保存値を、読めなければ既定を出す`, async () => {
    document.body.innerHTML = html;
    const read = slowStorage(key, saved);
    wire(document, read);
    read.answer();
    await settle();
    expect(value(control())).toBe(saved);

    document.body.innerHTML = html;
    const broken = slowStorage(key, saved);
    wire(document, broken);
    broken.fail();
    await settle();
    expect(value(control())).toBe(fallback);
  });
}

it('音量: つまみを動かしている途中で保存値が届いても戻さない', async () => {
  document.body.innerHTML = CASES[5][3];
  const storage = slowStorage(KEY_VOICE_VOLUME_PERCENT, 40);
  wireVoiceVolumeSlider(document, storage);
  control().value = '130';
  control().dispatchEvent(new Event('input'));
  storage.answer();
  await settle();
  expect(value(control())).toBe(130);
});
