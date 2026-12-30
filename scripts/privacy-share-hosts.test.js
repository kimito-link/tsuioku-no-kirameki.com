// プライバシーポリシーのシェアの節に、任意のホスト権限が manifest と同じだけ載っているかを見る。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const manifest = JSON.parse(read('extension/manifest.json'));
const privacy = read('tsuioku-no-kirameki/privacy.html');

describe('privacy.html 4-4d の任意のホスト権限', () => {
  it('4-4d に載る任意ホストが manifest と過不足なく一致する', () => {
    const start = privacy.indexOf('<h3>4-4d.');
    const end = privacy.indexOf('<h3>4-5.', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const section = privacy.slice(start, end);
    const item = section.match(/<li id="privacy-share-optional-hosts">([\s\S]*?)<\/ul>\s*<\/li>/);
    expect(item).not.toBeNull();
    const hosts = [...item[1].matchAll(/<li><code>(.*?)<\/code><\/li>/g)].map((x) => x[1]);
    expect([...hosts].sort()).toEqual([...(manifest.optional_host_permissions || [])].sort());
  });
});
