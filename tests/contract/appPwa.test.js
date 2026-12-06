import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';

const file = p => readFileSync(new URL('../../' + p, import.meta.url));
const manifest = JSON.parse(file('app/app.webmanifest').toString());

describe('スマホWEBのホーム画面設定', () => {
  it('5つの入口から同じmanifestとApple用アイコンを使う', () => {
    for (const name of ['index', 'live-view', 'live', 'phone', 'supporter']) {
      const html = file(`app/${name}.html`).toString();
      expect(html).toContain('rel="manifest" href="/app/app.webmanifest"');
      expect(html).toContain('rel="apple-touch-icon"');
      expect(html).toContain('name="apple-mobile-web-app-title"');
    }
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.display).toBe('standalone');
  });
  it('既存拡張のアイコンを改変せず、実際のPNGサイズを正しく宣言する', () => {
    for (const icon of manifest.icons) {
      const web = file(icon.src.slice(1));
      const extension = file('extension/images/logo/' + basename(icon.src));
      expect(createHash('sha256').update(web).digest('hex')).toBe(createHash('sha256').update(extension).digest('hex'));
      expect(web.subarray(1, 4).toString()).toBe('PNG');
      expect(`${web.readUInt32BE(16)}x${web.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  });
});
