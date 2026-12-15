// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { wireModerationActions } from './wireModerationActions.js';
import { setModerationTargetResolver } from '../../lib/moderationTarget.js';

const html = `
<button data-nl-mod="ban" data-uid="tw:1" data-name="foo">BAN</button>
<dialog id="nlModDialog"><form method="dialog">
  <p class="nl-mod-dialog__q"></p><p class="nl-mod-dialog__note"></p><p class="nl-mod-dialog__result" hidden></p>
  <button value="cancel">やめる</button><button value="close">閉じる</button>
  <button type="button" data-mod-undo>取り消す</button><button type="button" data-mod-run></button>
</form></dialog>`;

function setup() {
  document.body.innerHTML = html;
  const dlg = /** @type {any} */ (document.getElementById('nlModDialog'));
  dlg.showModal = () => { dlg.open = true; };
  setModerationTargetResolver((uid, name) => (uid === 'tw:1' ? { platform: 'twitch', login: 'foo', name } : null));
  /** @type {Array<() => void>} */
  const waiting = [];
  const sent = [];
  wireModerationActions(document, {
    sendToWatchTab: (msg) => {
      sent.push(msg.action);
      return new Promise((resolve) => waiting.push(() => resolve({ ok: true })));
    },
    openUrl: () => {},
  });
  return { sent, waiting };
}

afterEach(() => setModerationTargetResolver(null));

describe('BAN・タイムアウトの確かめの窓', () => {
  it('送っている途中にもう一度押しても、コマンドは1回しか送らない', async () => {
    const { sent, waiting } = setup();
    /** @type {HTMLElement} */ (document.querySelector('[data-nl-mod]')).click();
    const run = /** @type {HTMLButtonElement} */ (document.querySelector('[data-mod-run]'));
    run.click();
    run.click();
    run.click();
    await Promise.resolve();
    expect(sent).toEqual(['ban']);
    waiting.forEach((f) => f());
  });

  it('送っている間は、押したボタンを押せなくする', async () => {
    const { waiting } = setup();
    /** @type {HTMLElement} */ (document.querySelector('[data-nl-mod]')).click();
    const run = /** @type {HTMLButtonElement} */ (document.querySelector('[data-mod-run]'));
    run.click();
    expect(run.disabled).toBe(true);
    waiting.forEach((f) => f());
    await new Promise((r) => setTimeout(r, 0));
    expect(run.disabled).toBe(false);
  });

  it('取り消すも、送っている途中は1回だけ', async () => {
    const { sent, waiting } = setup();
    /** @type {HTMLElement} */ (document.querySelector('[data-nl-mod]')).click();
    /** @type {HTMLButtonElement} */ (document.querySelector('[data-mod-run]')).click();
    waiting.splice(0).forEach((f) => f());
    await new Promise((r) => setTimeout(r, 0));
    const undo = /** @type {HTMLButtonElement} */ (document.querySelector('[data-mod-undo]'));
    expect(undo.hidden).toBe(false);
    undo.click();
    undo.click();
    await Promise.resolve();
    expect(sent).toEqual(['ban', 'unban']);
    waiting.forEach((f) => f());
  });
});
