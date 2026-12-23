/** @vitest-environment happy-dom */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UPDATE_READY_KEY, rememberUpdateReady } from './storeUpdateReady.js';
import { UPDATE_READY_DISMISSED_KEY, wireUpdateReadyNotice } from './updateReadyNoticeUi.js';

const MARKUP = /<aside id="updateReadyNotice"[\s\S]*?<\/aside>/.exec(readFileSync('extension/popup.html', 'utf8'))[0];
const NOTES = { extension: [{ version: '0.1.10', note: '一言' }] };
const box = () => document.getElementById('updateReadyNotice');
let bag;
let onChanged;

beforeEach(() => {
  document.body.innerHTML = MARKUP;
  bag = {};
  onChanged = [];
  vi.stubGlobal('chrome', {
    runtime: { getManifest: () => ({ version: '0.1.9' }), reload: vi.fn() },
    storage: {
      local: {
        get: async (keys) => Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]])),
        set: async (o) => {
          Object.assign(bag, o);
          onChanged.forEach((f) => f(o, 'local'));
        }
      },
      onChanged: { addListener: (f) => onChanged.push(f) }
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('拡張の更新の案内', () => {
  it('新しい版が無ければ出ない', async () => {
    await wireUpdateReadyNotice();
    expect(box().hidden).toBe(true);
  });
  it('開いている間に新しい版が届いたら、版と一言つきで出る', async () => {
    await wireUpdateReadyNotice();
    await rememberUpdateReady({ version: '0.1.10' }, async () => ({ ok: true, json: async () => NOTES }));
    await vi.waitFor(() => expect(document.getElementById('updateReadyNote').textContent).toBe('一言'));
    expect(box().hidden).toBe(false);
    expect(document.getElementById('updateReadyVersion').textContent).toBe('v0.1.10');
  });
  it('一言が読めなくても案内は出る', async () => {
    await rememberUpdateReady({ version: '0.1.10' }, async () => { throw new Error('offline'); });
    await wireUpdateReadyNotice();
    expect(box().hidden).toBe(false);
  });
  it('更新したあと(同じ版)は出ない', async () => {
    bag[UPDATE_READY_KEY] = { version: '0.1.9', note: '' };
    await wireUpdateReadyNotice();
    expect(box().hidden).toBe(true);
  });
  it('「あとで」でその版を覚えて閉じ、「更新する」で読み込み直す', async () => {
    bag[UPDATE_READY_KEY] = { version: '0.1.10', note: '' };
    await wireUpdateReadyNotice();
    document.getElementById('updateReadyApply').click();
    expect(chrome.runtime.reload).toHaveBeenCalledOnce();
    document.getElementById('updateReadyLater').click();
    expect(box().hidden).toBe(true);
    expect(bag[UPDATE_READY_DISMISSED_KEY]).toBe('0.1.10');
  });
});
