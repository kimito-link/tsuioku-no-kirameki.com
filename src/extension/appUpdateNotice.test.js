/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findAppUpdate, mountAppUpdateNotice } from '../../app/app-update-notice.js';

const notes = (liveVersion) => async () => ({ ok: true, json: async () => ({ app: [{ version: '1.1.0', note: '一言' }], android: { liveVersion } }) });
function shell(platform, info, code = 0) {
  const AppUpdate = info && {
    getAppUpdateInfo: vi.fn(async () => info),
    openAppStore: vi.fn(async () => {}),
    performImmediateUpdate: vi.fn(async () => ({ code }))
  };
  return { isNativePlatform: () => true, getPlatform: () => platform, isPluginAvailable: () => Boolean(AppUpdate), Plugins: { AppUpdate } };
}
const ANDROID_OLD = { updateAvailability: 2, currentVersionName: '1.0.5', availableVersionCode: '9', immediateUpdateAllowed: true };

beforeEach(() => { document.body.innerHTML = '<main></main>'; localStorage.clear(); });
afterEach(() => vi.unstubAllGlobals());

describe('アプリの更新の案内', () => {
  it('ブラウザでは何もしない', async () => {
    expect(await findAppUpdate({ cap: undefined })).toBeNull();
  });
  it('Android: Play のアプリ内更新を使い、使えないときは Play のページを開く', async () => {
    const cap = shell('android', ANDROID_OLD);
    const u = await findAppUpdate({ cap, fetchImpl: notes('1.1.0') });
    expect(u).toMatchObject({ id: '9', note: '一言' });
    await u.apply();
    expect(cap.Plugins.AppUpdate.performImmediateUpdate).toHaveBeenCalledOnce();
    expect(cap.Plugins.AppUpdate.openAppStore).not.toHaveBeenCalled();
    for (const c of [shell('android', { ...ANDROID_OLD, immediateUpdateAllowed: false }), shell('android', ANDROID_OLD, 2)]) {
      await (await findAppUpdate({ cap: c, fetchImpl: notes('1.1.0') })).apply();
      expect(c.Plugins.AppUpdate.openAppStore).toHaveBeenCalledOnce();
    }
  });
  it('iPhone: App Store のページを開く', async () => {
    const cap = shell('ios', { updateAvailability: 2, currentVersionName: '1.0.0', availableVersionName: '1.1.0' });
    const u = await findAppUpdate({ cap, fetchImpl: notes('1.0.0') });
    expect(u).toMatchObject({ id: '1.1.0', note: '一言' });
    await u.apply();
    expect(cap.Plugins.AppUpdate.openAppStore).toHaveBeenCalledWith({ appId: '6826728669' });
  });
  it('最新版では出ない', async () => {
    expect(await findAppUpdate({ cap: shell('android', { ...ANDROID_OLD, updateAvailability: 1 }), fetchImpl: notes('1.1.0') })).toBeNull();
  });
  it('部品の無い 1.0.0(Android)は、Play で公開したと書いてから Play のページへ案内する', async () => {
    const cap = shell('android', null);
    expect(await findAppUpdate({ cap, fetchImpl: notes('1.0.0') })).toBeNull();
    const open = vi.fn();
    await (await findAppUpdate({ cap, fetchImpl: notes('1.1.0'), open })).apply();
    expect(open).toHaveBeenCalledWith(expect.stringContaining('com.kimito.link.tsuioku'));
    expect(await findAppUpdate({ cap: shell('ios', null), fetchImpl: notes('1.1.0') })).toBeNull();
  });
  it('画面: 「あとで」を押した版は出さず、次の版ではまた出す。調べられなければ何も出さない', async () => {
    vi.stubGlobal('fetch', notes('1.1.0'));
    await mountAppUpdateNotice(shell('android', ANDROID_OLD));
    const box = document.getElementById('appUpdateNotice');
    expect([...box.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['更新する', 'あとで']);
    box.querySelectorAll('button')[1].click();
    await mountAppUpdateNotice(shell('android', ANDROID_OLD));
    expect(document.getElementById('appUpdateNotice')).toBeNull();
    const broken = shell('android', ANDROID_OLD);
    broken.Plugins.AppUpdate.getAppUpdateInfo.mockRejectedValue(new Error('offline'));
    await mountAppUpdateNotice(broken);
    expect(document.getElementById('appUpdateNotice')).toBeNull();
    await mountAppUpdateNotice(shell('android', { ...ANDROID_OLD, availableVersionCode: '10' }));
    expect(document.getElementById('appUpdateNotice')).not.toBeNull();
  });
});
