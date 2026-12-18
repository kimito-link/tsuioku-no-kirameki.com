// @vitest-environment happy-dom
import { it, expect, vi } from 'vitest';
import { createVoicePersonSelect } from './voicePersonSelect.js';
import { wireVenueVoicePerson } from './venueVoicePerson.js';
import { resolveVoiceForUser, voiceSpeakerKeyForItem } from '../lib/voiceAssignment.js';
import { KEY_VOICE_ASSIGNMENTS as KEY } from '../lib/voiceKeys.js';
const styles = [{ id: 3, name: '試験話者（通常）' }, { id: 7, name: '試験話者（別の声）' }];
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
function setup(initial = {}) {
  let bag = { [KEY]: initial };
  const deps = { document, listStyles: async () => styles,
    storageGet: vi.fn(async () => structuredClone(bag)),
    storageSet: vi.fn(async (next) => { bag = structuredClone(next); }) };
  return { deps, saved: () => bag[KEY] };
}
function choose(label, value) {
  const select = label.querySelector('select');
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}
it('選択した人物だけを保存し、再表示しても復元し、自動に戻せる', async () => {
  const { deps, saved } = setup({ B: { styleId: 3 } });
  const label = createVoicePersonSelect({ userId: 'A' }, deps);
  await flush();
  expect(label.querySelector('select').disabled).toBe(false);
  choose(label, '7'); await flush();
  expect(saved()).toEqual({ A: { styleId: 7, pitchOffset: 0, speedOffset: 0 }, B: { styleId: 3 } });
  const reopened = createVoicePersonSelect({ userId: 'A' }, deps); await flush();
  expect(reopened.querySelector('select').value).toBe('7');
  choose(reopened, ''); await flush();
  expect(saved()).toEqual({ B: { styleId: 3 } });
});
it('一覧が取れないと理由を出し無効にする', async () => {
  const { deps } = setup();
  deps.listStyles = async () => [];
  const label = createVoicePersonSelect({ userId: 'A' }, deps); await flush();
  expect(label.querySelector('select').disabled).toBe(true);
  expect(label.textContent).toContain('話者一覧を取得できません');
});
it('取得した話者だけをtextContentで表示する', async () => {
  const { deps } = setup();
  deps.listStyles = async () => [{ id: 9, name: '<img src=x>' }, { id: -1, name: '壊れた行' }];
  const label = createVoicePersonSelect({ userId: 'A' }, deps); await flush();
  expect(label.querySelectorAll('option')).toHaveLength(2);
  expect(label.querySelector('img')).toBeNull();
});
it('人物切替前の非同期応答が新しい人物のselectを書き換えない', async () => {
  const { deps, saved } = setup({ B: { styleId: 7 } });
  let release;
  const slow = new Promise((resolve) => { release = resolve; });
  let calls = 0;
  deps.listStyles = () => ++calls === 1 ? slow : Promise.resolve(styles);
  const panel = document.createElement('div');
  const w = wireVenueVoicePerson({ ...deps, voiceSelectDeps: deps, panel, getPlayer: () => null, escapeHtml: (s) => s });
  w.setWho('A', '試験A'); panel.innerHTML = w.html(); await flush();
  w.setWho('B', '試験B'); panel.innerHTML = w.html(); await flush();
  release(styles); await flush();
  expect(panel.querySelector('select').value).toBe('7');
  choose(panel, '3'); await flush();
  expect(saved().A).toBeUndefined();
  expect(saved().B.styleId).toBe(3);
});
it('会場の同期的な連続描画でも最後の人物に保存する', async () => {
  const { deps, saved } = setup();
  const panel = document.createElement('div');
  const w = wireVenueVoicePerson({ ...deps, voiceSelectDeps: deps, panel, getPlayer: () => null, escapeHtml: (s) => s });
  w.setWho('A', '試験A'); panel.innerHTML = w.html();
  w.setWho('B', '試験B'); panel.innerHTML = w.html(); await flush();
  choose(panel, '7'); await flush();
  expect(Object.keys(saved())).toEqual(['B']);
});

it('保存に失敗したときに理由を表示する', async () => {
  const { deps } = setup();
  deps.storageSet = vi.fn(async () => { throw new Error('storage failure'); });
  const label = createVoicePersonSelect({ userId: 'A' }, deps); await flush();
  choose(label, '7'); await flush();
  expect(label.textContent).toContain('声を保存できませんでした');
});

it.each(['niconico', 'youtube', 'twitch', 'kick', 'twitcasting', 'whowatch', 'showroom', 'mixch', 'tiktok', 'abema'].flatMap((platform) => ['live', 'video'].map((kind) => [platform, kind])))('%s %s の人物キーで指定を保存して再生側が解決する', async (platform, _kind) => {
  const { deps, saved } = setup();
  const who = { userId: `${platform}:synthetic-person` };
  const label = createVoicePersonSelect(who, deps); await flush();
  choose(label, '7'); await flush();
  expect(resolveVoiceForUser(voiceSpeakerKeyForItem(who), saved(), [3]).styleId).toBe(7);
  expect(Object.keys(saved())).toEqual([who.userId]);
});
