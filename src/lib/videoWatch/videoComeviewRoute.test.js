import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  comeviewPathForPanelIdentity,
  explicitVideoKeyFromComeviewSearch,
} from './videoComeviewRoute.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

describe('動画・録画のコメビュ経路', () => {
  it.each([
    ['ニコニコ動画', 'sm9'],
    ['YouTube', 'jNQXAC9IVRw'],
    ['Twitch 録画', 'twvod:2940252213'],
    ['Kick 録画', 'kkvod:sirgime/01a20e11-4ea8-7eba-b3ef-a132654bb4bf'],
    ['ツイキャス録画', 'tcmov:c:yuucho311/843232645'],
    ['ABEMA 見逃し', 'abep:90-2069_s1_p2'],
    ['TikTok', 'ttvid:musubisu.jp/7703545605435575570'],
    ['SHOWROOM', 'srpl:nil_room/m90251'],
    ['ミクチャ', 'mxarc:17526391/987654321'],
    ['ふわっち', 'wwarc:12345'],
  ])('%s は保存済み動画のキーを明示して yt-comeview を開く', (_label, key) => {
    const path = comeviewPathForPanelIdentity({ key });
    expect(path).toBe(`yt-comeview.html?video=${encodeURIComponent(key)}`);
    expect(explicitVideoKeyFromComeviewSearch(new URL(path, 'chrome-extension://x/').search)).toBe(key);
  });

  it('ライブは従来の追従するコメビュを開く', () => {
    expect(comeviewPathForPanelIdentity(null)).toBe('comeview.html');
    expect(comeviewPathForPanelIdentity({ key: '   ' })).toBe('comeview.html');
    expect(comeviewPathForPanelIdentity({})).toBe('comeview.html');
  });

  it('読み上げを足しても動画のキーは残る', () => {
    const path = comeviewPathForPanelIdentity({ key: 'sm9' });
    const url = path + (path.includes('?') ? '&voice=1' : '?voice=1');
    expect(explicitVideoKeyFromComeviewSearch(new URL(url, 'chrome-extension://x/').search)).toBe('sm9');
  });

  it('横の欄の開くボタンと、コメビュ起動の差し替えがこの関数を使う', () => {
    const popup = readFileSync(join(ROOT, 'src/extension/popup-entry.js'), 'utf8');
    expect(popup).toContain('comeviewPathForPanelIdentity(videoPageIdentityForSidePanel())');
    const shim = readFileSync(join(ROOT, 'extension-youtube/src/ytNicoShim.js'), 'utf8');
    expect(shim).toContain('explicitVideoKeyFromComeviewSearch(location.search)');
    expect(shim).toContain("u.searchParams.delete('video')");
  });
});
