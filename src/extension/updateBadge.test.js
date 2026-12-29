/** @vitest-environment happy-dom */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPLY_UPDATE_MSG, KEY_UPDATE_READY, KEY_UPDATE_READY_DISMISSED } from '../lib/updateReadyKeys.js';
import { ytMergedStorageKey } from '../lib/youtube/ytMergedIsolation.js';
import { listenForStoreUpdate, rememberUpdateReady } from './storeUpdateReady.js';
import { createUpdateBadge } from './updateBadge.js';

const NOTES = { extension: [{ version: '0.1.10', note: '一言' }] };
let bag;
let onChanged;
let onMessage;

const mount = () => {
  const badge = createUpdateBadge(document);
  document.body.append(badge.button, badge.panel);
  return badge;
};
const press = (panel, name) => panel.querySelector(`.nl-update-panel__${name}`).click();

beforeEach(() => {
  document.body.innerHTML = '';
  bag = {};
  onChanged = [];
  onMessage = [];
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'self',
      getManifest: () => ({ name: 'アプリ名', version: '0.1.9' }),
      reload: vi.fn(),
      onUpdateAvailable: { addListener: () => {} },
      onMessage: { addListener: (f) => onMessage.push(f) },
      sendMessage: async (msg) => onMessage.forEach((f) => f(msg, { id: 'self' }))
    },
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

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('更新の案内(右上の赤い数字つきのアイコン)', () => {
  it('新しい版が無ければ出ない', async () => {
    const { button } = mount();
    await settle();
    expect(button.hidden).toBe(true);
  });
  it('開いている間に新しい版が届いたら、アプリ名の案内と版と一言が入って出る', async () => {
    const { button, panel } = mount();
    await rememberUpdateReady({ version: '0.1.10' }, async () => ({ ok: true, json: async () => NOTES }));
    await settle();
    expect(button.hidden).toBe(false);
    expect(panel.querySelector('.nl-update-panel__title').textContent).toBe('アプリ名のバージョンアップしてください');
    expect(panel.querySelector('.nl-update-panel__note').textContent).toBe('v0.1.10 一言');
  });
  it('一言が読めなくても出る', async () => {
    await rememberUpdateReady({ version: '0.1.10' }, async () => { throw new Error('offline'); });
    const { button } = mount();
    await settle();
    expect(button.hidden).toBe(false);
  });
  it('更新したあと(同じ版)は出ない', async () => {
    bag[KEY_UPDATE_READY] = { version: '0.1.9', note: '' };
    const { button } = mount();
    await settle();
    expect(button.hidden).toBe(true);
  });
  it('「あとで」で開いている全部の画面から消え、次の版ではまた出る', async () => {
    bag[KEY_UPDATE_READY] = { version: '0.1.10', note: '' };
    const a = mount();
    const b = mount();
    await settle();
    press(a.panel, 'later');
    await settle();
    expect([a.button.hidden, b.button.hidden, bag[KEY_UPDATE_READY_DISMISSED]]).toEqual([true, true, '0.1.10']);
    await rememberUpdateReady({ version: '0.1.11' }, async () => ({ ok: false }));
    await settle();
    expect(a.button.hidden).toBe(false);
  });
  it('「あとで」の保存が失敗しても、案内は閉じて次に開いても出ない', async () => {
    bag[KEY_UPDATE_READY] = { version: '0.1.10', note: '' };
    bag[KEY_UPDATE_READY_DISMISSED] = '0.1.9'; // 前の版の「あとで」が残っている
    const session = {};
    chrome.storage.local.set = async () => { throw new Error('quota'); };
    chrome.storage.session = {
      get: async (keys) => {
        const list = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(list.filter((k) => k in session).map((k) => [k, session[k]]));
      },
      set: async (o) => Object.assign(session, o)
    };
    const { button, panel } = mount();
    await settle();
    expect(button.hidden).toBe(false);
    press(panel, 'later');
    await settle();
    expect(button.hidden).toBe(true);
    expect(session[KEY_UPDATE_READY_DISMISSED]).toBe('0.1.10');
    document.body.innerHTML = '';
    const again = mount();
    await settle();
    expect(again.button.hidden).toBe(true);
  });
  it('「更新する」で裏方が読み込み直す', async () => {
    listenForStoreUpdate();
    press(mount().panel, 'apply');
    expect(chrome.runtime.reload).toHaveBeenCalledOnce();
  });
  it('ニコ生以外の画面でも、裏方が書いた同じキーを読む', () => {
    expect([KEY_UPDATE_READY, KEY_UPDATE_READY_DISMISSED].map(ytMergedStorageKey)).toEqual([KEY_UPDATE_READY, KEY_UPDATE_READY_DISMISSED]);
    expect(APPLY_UPDATE_MSG).toBeTruthy();
    expect(readFileSync('src/lib/youtube/ytMergedIsolation.js', 'utf8')).toMatch(/^ {2}APPLY_UPDATE_MSG,/m);
  });
  it('横の欄・会場・コメント一覧が同じ部品を使う', () => {
    for (const file of ['popup-entry.js', 'venueBar.js', 'comeview-entry.js']) {
      expect(readFileSync(`src/extension/${file}`, 'utf8'), file).toContain('createUpdateBadge(document)');
    }
  });
});
