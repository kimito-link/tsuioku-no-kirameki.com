// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { openPhoneBlockSheet } from '../../app/live-view-block.js';

// iPhone アプリの「🚩 見たくない人を隠す」: 隠した人は一覧で「隠している人(12345678…)」と id の頭しか出ず、
// 誰を「戻す」のか分からなかった(隠した人のコメントは画面から消えるので、名前を引けない)。
describe('隠した人の一覧に、隠したときの名前を出す', () => {
  beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; });

  it('隠す→一覧に名前で出る→戻すと名前も忘れる', () => {
    let rows = [{ userId: 'u123456789012345', name: 'あおい', text: 'こんにちは' }];
    const a = { getRows: () => rows, onChange: () => { rows = []; } };
    openPhoneBlockSheet(a);
    const hide = [...document.querySelectorAll('#lvWebBlockSheet li')].find((li) => li.textContent.includes('あおい'));
    hide.querySelector('button').click();
    const li = [...document.querySelectorAll('#lvWebBlockSheet li')].find((x) => x.textContent.includes('隠している人'));
    expect(li.textContent).toContain('隠している人: あおい');
    li.querySelector('button').click();
    expect(localStorage.getItem('nls_phone_block_names_v1')).toBe('{}');
    expect(document.getElementById('lvWebBlockSheet').textContent).not.toContain('あおい');
  });

  it('名前を覚える前に隠した人は、これまで通り id の頭で出る', () => {
    localStorage.setItem('nls_phone_blocklist_v1', JSON.stringify(['u999999999999999']));
    openPhoneBlockSheet({ getRows: () => [], onChange: () => {} });
    expect(document.getElementById('lvWebBlockSheet').textContent).toContain('隠している人(u99999999999)');
  });
});
