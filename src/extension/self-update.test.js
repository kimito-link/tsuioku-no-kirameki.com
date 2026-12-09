// self-update.test.js — キット(web-ios-android templates/extension-self-update)の試験をそのまま走らせる。
//   試験本体 self-update.kit-test.mjs はキットの写し(import 先も同じ ./self-update.js なので無改変)。
import { it, expect } from 'vitest';

it('キットの self-update 試験(版の比較・待つ・ストア版・読めない時)が通る', async () => {
  await import('./self-update.kit-test.mjs');
});

it('サイトのページに埋め込んだ拡張の iframe だけなら「使っていない」(入れ替わる)', async () => {
  const saved = globalThis.chrome;
  globalThis.chrome = {
    tabs: { query: async () => [{ id: 7 }] },
    runtime: {
      getURL: (p) => 'chrome-extension://x/' + p,
      getContexts: async () => [{ contextType: 'TAB', tabId: 7, frameId: 520, documentUrl: 'chrome-extension://x/popup.html?inline=1' }]
    }
  };
  try {
    const { extensionPageInFront } = await import('./self-update.js');
    expect(await extensionPageInFront()).toBe(false);
    globalThis.chrome.runtime.getContexts = async () => [{ contextType: 'TAB', tabId: 7, frameId: 0 }];
    expect(await extensionPageInFront()).toBe(true);
  } finally {
    globalThis.chrome = saved;
  }
});

it('前面の窓で横の欄を開いている間は最大3回まで待ち、その後は入れ替わる', async () => {
  const saved = globalThis.chrome;
  const session = {};
  let reloaded = 0;
  globalThis.chrome = {
    tabs: { query: async () => [{ id: 7, windowId: 3 }] },
    storage: {
      session: { get: async (k) => ({ [k]: session[k] }), set: async (o) => Object.assign(session, o) },
      local: { set: async () => {} }
    },
    runtime: {
      getManifest: () => ({ version: '0.1.1' }),
      getURL: (p) => 'chrome-extension://x/' + p,
      getContexts: async ({ contextTypes }) =>
        contextTypes.includes('SIDE_PANEL') ? [{ contextType: 'SIDE_PANEL', windowId: 3 }] : []
    }
  };
  try {
    const { checkForNewVersion, sidePanelInFront, SIDE_PANEL_WAIT_MAX } = await import('./self-update.js');
    expect(await sidePanelInFront()).toBe(true);
    const deps = { fetchManifest: async () => ({ version: '0.1.2' }), reload: () => { reloaded += 1; } };
    for (let i = 0; i < SIDE_PANEL_WAIT_MAX; i += 1) {
      expect((await checkForNewVersion(deps)).action).toBe('busy');
    }
    expect((await checkForNewVersion(deps)).action).toBe('reload');
    expect(reloaded).toBe(1);
    expect(session.selfUpdateSidePanelWaits).toBe(0);
    // 別の窓の横の欄は「使っていない」
    globalThis.chrome.tabs.query = async () => [{ id: 9, windowId: 5 }];
    expect(await sidePanelInFront()).toBe(false);
  } finally {
    globalThis.chrome = saved;
  }
});

it('古い版へは、フォルダに同じ版の revert-to.json があるときだけ戻る', async () => {
  const saved = globalThis.chrome;
  const local = {};
  let reloaded = 0;
  globalThis.chrome = {
    tabs: { query: async () => [] },
    storage: { local: { set: async (o) => Object.assign(local, o) }, session: { get: async () => ({}), set: async () => {} } },
    runtime: { getManifest: () => ({ version: '0.1.9' }), getURL: (p) => 'chrome-extension://x/' + p, getContexts: async () => [] }
  };
  try {
    const { checkForNewVersion } = await import('./self-update.js');
    const base = { fetchManifest: async () => ({ version: '0.1.7' }), reload: () => { reloaded += 1; } };
    expect((await checkForNewVersion({ ...base, fetchRevert: async () => { throw new Error('404'); } })).action).toBe('same');
    expect((await checkForNewVersion({ ...base, fetchRevert: async () => ({ version: '0.1.6' }) })).action).toBe('same');
    expect(reloaded).toBe(0);
    expect((await checkForNewVersion({ ...base, fetchRevert: async () => ({ version: '0.1.7' }) })).action).toBe('reload');
    expect(reloaded).toBe(1);
    expect(local.selfUpdateLast).toMatchObject({ from: '0.1.9', to: '0.1.7' });
  } finally {
    globalThis.chrome = saved;
  }
});
