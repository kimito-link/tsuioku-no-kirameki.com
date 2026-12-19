import { test, expect } from '@playwright/test';
import { COMMENT_COMPOSE_LAYOUT_CSS } from '../../src/lib/commentComposeLayout.js';

test('comment composers, send buttons, and more controls stay inside narrow and wide layouts', async ({ page }) => {
  await page.setContent(`
    <style>
      ${COMMENT_COMPOSE_LAYOUT_CSS}
      body { margin: 0; font: 14px sans-serif; }
      .nl-comment-compose { padding: 8px; }
      #commentInput { min-height: 58px; border: 1px solid #999; }
      .nl-cheer-palette-wrapper { flex: 0 0 36px; }
      .nl-cheer-toggle { width: 36px; min-height: 36px; }
      #postCommentBtn, .nl-compose-quick-toolbar button { min-height: 40px; }
      .nl-compose-quick-toolbar { display: flex; flex-wrap: wrap; gap: 6px; }
      .venue-shell { padding: 8px; }
      .venue-shell + .venue-shell { margin-top: 12px; }
    </style>
    <section class="nl-comment-compose">
      <div class="nl-comment-compose__field">
        <textarea id="commentInput" maxlength="75"></textarea>
        <output class="nl-comment-compose__counter">残り 75</output>
      </div>
      <div class="nl-compose-send-row">
        <div class="nl-compose-send-actions">
          <div class="nl-cheer-palette-wrapper"><button class="nl-cheer-toggle">✨</button></div>
          <button id="postCommentBtn">コメント送信</button>
          <div class="nl-compose-quick-toolbar"><button>📊 マーケHTML</button><button>💬 コメビュ</button></div>
        </div>
      </div>
      <details class="nl-compose-primary-more"><summary>ほかの操作</summary></details>
    </section>
    <div class="venue-shell" style="width: min(100%, 240px)">
      <form class="nlsb-compose">
        <div class="nlsb-compose-field"><input class="nlsb-compose-input"><output class="nlsb-compose-counter">残り 75</output></div>
        <button class="nlsb-compose-send">送信</button>
      </form>
    </div>
    <div class="venue-shell" style="width: 100%">
      <form class="nlsb-compose">
        <div class="nlsb-compose-field"><input class="nlsb-compose-input"><output class="nlsb-compose-counter">残り 75</output></div>
        <button class="nlsb-compose-send">送信</button>
      </form>
    </div>
  `);

  for (const width of [280, 320, 420, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const measured = await page.evaluate(() => {
      const noOverflow = (el) => el.scrollWidth <= el.clientWidth + 1;
      const withinParent = (el) => {
        const bounds = el.getBoundingClientRect();
        const parent = el.parentElement.getBoundingClientRect();
        return bounds.left >= parent.left - 1 && bounds.right <= parent.right + 1;
      };
      return {
        popup: noOverflow(document.querySelector('.nl-comment-compose')),
        send: withinParent(document.querySelector('#postCommentBtn')),
        more: withinParent(document.querySelector('.nl-compose-primary-more')),
        venue: Array.from(document.querySelectorAll('.nlsb-compose')).every(noOverflow),
        venueButtons: Array.from(document.querySelectorAll('.nlsb-compose-send')).every(withinParent),
        counter: withinParent(document.querySelector('.nl-comment-compose__counter')),
      };
    });
    expect(measured, `viewport width ${width}`).toEqual({
      popup: true,
      send: true,
      more: true,
      venue: true,
      venueButtons: true,
      counter: true,
    });
  }
});
