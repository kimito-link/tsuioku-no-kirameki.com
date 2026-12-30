/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { VOICEVOX_GUIDE_CLOSE_LABEL, VOICEVOX_GUIDE_LINK_LABEL, VOICEVOX_GUIDE_TEXT } from '../lib/voiceLagNotice.js';
import { VOICEVOX_GUIDE_SEEN_KEY, VOICEVOX_OFFICIAL_URL } from '../lib/voicevoxGuide.js';
import { attachVoiceLagGuide, mountVoicevoxGuide } from './voicevoxGuideMount.js';

/**
 * @param {boolean} seen
 */
function memoryStorage(seen) {
  /** @type {Record<string, unknown>} */
  const bag = { [VOICEVOX_GUIDE_SEEN_KEY]: seen };
  /** @type {Record<string, unknown>[]} */
  const sets = [];
  return {
    sets,
    get() {
      return Promise.resolve({ ...bag });
    },
    set(patch) {
      sets.push(patch);
      Object.assign(bag, patch);
      return Promise.resolve();
    }
  };
}

async function flush() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

describe('mountVoicevoxGuide', () => {
  it('VOICEVOX が無いあいだだけ出し、消えても閉じていなければ戻す', async () => {
    const host = document.createElement('span');
    document.body.append(host);
    const storage = memoryStorage(false);
    const guide = mountVoicevoxGuide(host, { storage });

    guide.paint({ lightVoiceActive: true });
    await flush();
    expect(host.hidden).toBe(true);

    guide.paint({ engineMissingLight: true, lightVoiceActive: true });
    await flush();
    expect(host.hidden).toBe(true);

    guide.paint({ engineMissingLight: true });
    await flush();
    expect(host.hidden).toBe(false);
    expect(host.querySelector('details')?.open).toBe(false);
    expect(host.querySelector('details')?.textContent).toContain(VOICEVOX_GUIDE_TEXT);
    expect(host.querySelector('a')?.getAttribute('href')).toBe(VOICEVOX_OFFICIAL_URL);
    expect(host.querySelector('a')?.textContent).toBe(VOICEVOX_GUIDE_LINK_LABEL);
    expect(host.querySelector('button')?.textContent).toBe(VOICEVOX_GUIDE_CLOSE_LABEL);

    guide.paint({ engineMissingLight: false });
    expect(host.hidden).toBe(true);
    guide.paint({ engineMissingLight: true });
    expect(host.hidden).toBe(false);

    host.querySelector('button')?.click();
    expect(host.hidden).toBe(true);
    expect(storage.sets).toEqual([{ [VOICEVOX_GUIDE_SEEN_KEY]: true }]);
    guide.paint({ engineMissingLight: true });
    expect(host.hidden).toBe(true);
  });

  it('閉じた印が true なら出さない', async () => {
    const host = document.createElement('span');
    document.body.append(host);
    const guide = mountVoicevoxGuide(host, { storage: memoryStorage(true) });
    guide.paint({ engineMissingLight: true });
    await flush();
    expect(host.hidden).toBe(true);
  });
});

describe('attachVoiceLagGuide', () => {
  it('遅れの一言が空のときは親ごと隠し、一言があるときだけ案内を隣に出す', async () => {
    const voiceLag = document.createElement('span');
    voiceLag.hidden = true;
    document.body.append(voiceLag);
    const guide = attachVoiceLagGuide(voiceLag, { storage: memoryStorage(false) });

    guide.setNotice('', { engineMissingLight: true });
    await flush();
    expect(voiceLag.hidden).toBe(true);

    guide.setNotice('いまは PC の声で読んでいます', { engineMissingLight: true });
    await flush();
    expect(voiceLag.hidden).toBe(false);
    expect(voiceLag.textContent.startsWith('いまは PC の声で読んでいます')).toBe(true);
    expect(voiceLag.querySelector('.nlsb-voicevox-guide')?.hidden).toBe(false);

    guide.setNotice('VOICEVOX が追いつかないので、いまは PC の声で読んでいます', { lightVoiceActive: true });
    expect(voiceLag.querySelector('.nlsb-voicevox-guide')?.hidden).toBe(true);
  });
});
