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

describe('manifest の権限は master と同じ', () => {
  it('permissions と host_permissions は、増やす・外すと決めたもののほかは master と一致する', () => {
    const here = JSON.parse(readFileSync(new URL('../../extension/manifest.json', import.meta.url), 'utf8'));
    const master = JSON.parse(masterManifestText());
    for (const key of ['permissions', 'host_permissions', 'optional_permissions', 'optional_host_permissions']) {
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
