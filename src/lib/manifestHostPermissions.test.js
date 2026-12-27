import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** @returns {string} */
function masterManifestText() {
  const show = () => execFileSync('git', ['show', 'origin/master:extension/manifest.json'], { encoding: 'utf8' });
  try {
    return show();
  } catch {
    execFileSync('git', ['fetch', '--depth=1', 'origin', 'master'], { encoding: 'utf8' });
    return show();
  }
}

/** このブランチで増やすと決めたホスト。増やすとストアの審査で理由を書くことになるので、ここに書かずに増えたら落とす。 */
const ADDED_HOSTS = ['https://www.instagram.com/*'];
/** 使わなくなって外すと決めた権限。戻ってきたら落とす。 */
const REMOVED_PERMISSIONS = ['declarativeNetRequestWithHostAccess'];

/** 「シェア」の画像に本人の顔を載せるための画像置き場(2026-12-26 りんくがカードで選択)。利用者がボタンを押したときだけ Chrome が確かめる。 */
const SHARE_FACE_HOSTS = [
  'https://*.nimg.jp/*',
  'https://static-cdn.jtvnw.net/*',
  'https://*.kick.com/*',
  'https://*.twitcasting.tv/*',
  'https://pbs.twimg.com/*',
  'https://*.whowatch.tv/*',
  'https://*.showroom-live.com/*',
  'https://*.showroom-cdn.com/*',
  'https://*.mixch.tv/*',
  'https://d2jtsb989t238a.cloudfront.net/*',
  'https://*.tiktokcdn.com/*',
  'https://*.ibyteimg.com/*',
  'https://*.abema-tv.com/*',
  'https://*.hayabusa.io/*',
  'https://*.cdninstagram.com/*',
  'https://*.fbcdn.net/*',
];

describe('manifest の権限は master と同じ', () => {
  it('permissions と host_permissions は、増やす・外すと決めたもののほかは master と一致する', () => {
    const here = JSON.parse(readFileSync(new URL('../../extension/manifest.json', import.meta.url), 'utf8'));
    const master = JSON.parse(masterManifestText());
    expect(here.optional_host_permissions).toEqual(SHARE_FACE_HOSTS);
    for (const key of ['permissions', 'host_permissions', 'optional_permissions']) {
      const planned = (/** @type {string[]} */ list) => (list ?? []).filter((v) => ![...ADDED_HOSTS, ...REMOVED_PERMISSIONS].includes(v));
      expect(planned(here[key]), key).toEqual(planned(master[key]));
    }
    for (const p of REMOVED_PERMISSIONS) expect(here.permissions).not.toContain(p);
    const hosts = /** @type {string[]} */ (here.host_permissions || []);
    expect(hosts).toContain('https://www.showroom-live.com/*');
    expect(hosts).toContain('https://api.whowatch.tv/*');
    expect(hosts.join('\n')).not.toContain('gql.twitch.tv');
  });
});
