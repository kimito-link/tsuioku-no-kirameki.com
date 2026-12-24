import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const mobileConfig = JSON.parse(read('mobile/app.config.json'));
const vercel = JSON.parse(read('vercel.json'));

describe('共有 URL でアプリを開く設定', () => {
  it('AASA が JSON で、アプリの ID と一致する', () => {
    const aasa = JSON.parse(read('.well-known/apple-app-site-association'));
    expect(aasa.applinks.details[0].appIDs).toEqual([
      `${mobileConfig.stores.appleTeamId}.${mobileConfig.identity.bundleId}`,
    ]);
  });

  it('assetlinks のパッケージ名がアプリと一致する', () => {
    const links = JSON.parse(read('.well-known/assetlinks.json'));
    expect(links[0].target.package_name).toBe(mobileConfig.stores.playPackageName);
  });

  it('.well-known は JSON で返し、Web の画面への書き換えから外れている', () => {
    const types = vercel.headers
      .filter((h) => h.source.startsWith('/.well-known/'))
      .map((h) => h.headers[0].value);
    expect(types).toEqual(['application/json', 'application/json']);
    const catchAll = vercel.rewrites.find((r) => r.source.startsWith('/:path('));
    expect(catchAll.source).toContain('\\.well-known/');
  });

  it('ライブの各ページの head に app-argument がある', () => {
    for (const p of ['live', 'live/event', 'live/event/u', 'live/kouhaku', 'live/kouhaku/u', 'live/total']) {
      const html = read(`tsuioku-no-kirameki/${p}/index.html`);
      expect(html).toContain('name="apple-itunes-app" content="app-id=6826728669, app-argument=https://');
      expect(html).toContain('al:android:package" content="com.kimito.link.tsuioku"');
    }
  });
});
