// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addToPhoneDock, mountPhoneBackLink } from '../../app/live-view-dock.js';

describe('スマホの応援画面から開始画面へ戻る (#1847)', () => {
  it('棚の左端に、前の配信を開き直さない行き先のリンクを1つだけ置く', () => {
    addToPhoneDock(document.createElement('button'), 10);
    mountPhoneBackLink();
    mountPhoneBackLink();
    const links = document.querySelectorAll('#lvWebDock a[href="/phone?change=1"]');
    expect(links.length).toBe(1);
    expect(document.getElementById('lvWebDock')?.firstElementChild).toBe(links[0]);
    expect(links[0].textContent).toContain('戻る');
  });

  it('取り込みの前に置く(取れないリンクでも戻れる)', () => {
    const src = readFileSync('app/live-view.js', 'utf8');
    const boot = src.slice(src.indexOf('function bootstrap()'));
    const mount = boot.indexOf('mountPhoneBackLink();');
    expect(mount).toBeGreaterThan(0);
    expect(mount).toBeLessThan(boot.indexOf('bootWithSnapshot(token)'));
  });
});
