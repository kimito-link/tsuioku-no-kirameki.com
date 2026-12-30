import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('シェアのカード: 読み込みを待つ間に配信が替わって読み直しても止まらない', () => {
  const src = readFileSync(new URL('./wireShareCard.js', import.meta.url), 'utf8');

  it('窓を開くのは、まだ開いていないときだけ(開いている窓に showModal すると例外になる)', () => {
    const calls = src.match(/dialog\.showModal\(\)/g) || [];
    expect(calls.length).toBe(1);
    expect(src).toMatch(/if \(!dialog\.open\) dialog\.showModal\(\);/);
  });

  it('読み直す経路は残っている', () => {
    expect(src).toMatch(/return open\((true)?\);/);
  });
});
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wireShareCard } from './wireShareCard.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond, label) {
  for (let i = 0; i < 200; i++) {
    if (cond()) return;
    await tick();
  }
  throw new Error('timed out: ' + label);
}

describe('シェアのカード: 読み直しの途中で閉じた窓は開き直さない', () => {
  let page;
  let heldReads;
  let heldCaptures;
  let holdReads = false;

  beforeEach(() => {
    const html = readFileSync('extension/popup.html', 'utf8');
    document.documentElement.innerHTML = html.replace(/^[\s\S]*?<html[^>]*>/i, '').replace(/<\/html>[\s\S]*$/i, '');
    document.getElementById('watchTitle').textContent = 'はじめの配信';
    document.getElementById('watchBroadcaster').textContent = '配信者';
    page = { url: 'https://live.nicovideo.jp/watch/lv1' };
    heldReads = [];
    heldCaptures = [];
    holdReads = false;
    vi.stubGlobal('chrome', {
      storage: { local: { get: async () => ({}), set: async () => {} } },
      permissions: { contains: async () => false, request: async () => false },
      runtime: { getManifest: () => ({ optional_host_permissions: [] }) }
    });
    const dialog = document.getElementById('shareCardDialog');
    if (!dialog.showModal) dialog.showModal = function () { this.setAttribute('open', ''); };
    if (!dialog.close) dialog.close = function () { this.removeAttribute('open'); };
    document.getElementById('shareCardCanvas').getContext = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ width: 0 })), set: (t, k, v) => { t[k] = v; return true; } });
    wireShareCard(document, {
      livePageUrl: () => (holdReads ? new Promise((resolve) => heldReads.push(() => resolve(page.url))) : Promise.resolve(page.url)),
      liveSupporters: () => [],
      video: () => null,
      captureFrame: () => new Promise((resolve) => heldCaptures.push(() => resolve({ ok: false })))
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const dialog = () => document.getElementById('shareCardDialog');

  async function openThenSwitchWhileReloading() {
    document.getElementById('shareCardBtn').click();
    await until(() => dialog().open && heldCaptures.length === 1, 'first open');
    page.url = 'https://live.nicovideo.jp/watch/lv2';
    document.getElementById('watchTitle').textContent = 'つぎの配信';
    holdReads = true;
    heldCaptures.shift()();
    await until(() => heldReads.length === 1, 'reload check');
    heldReads.shift()();
    await until(() => heldReads.length === 1, 'reload read');
  }

  it('読み直しの読み込み中に閉じたら、閉じたままにする', async () => {
    await openThenSwitchWhileReloading();
    dialog().close();
    heldReads.shift()();
    for (let i = 0; i < 20; i++) await tick();
    expect(dialog().open).toBe(false);
  });

  it('読み直しの途中で閉じていなければ、窓は開いたまま読み直す', async () => {
    await openThenSwitchWhileReloading();
    heldReads.shift()();
    await until(() => heldCaptures.length === 1, 'reload capture');
    expect(dialog().open).toBe(true);
    holdReads = false;
    heldCaptures.shift()();
    await until(() => !document.getElementById('shareCardCanvas').hidden, 'drawn');
    expect(dialog().open).toBe(true);
    expect(document.getElementById('shareCardLink').textContent).toContain('lv2');
  });
});
