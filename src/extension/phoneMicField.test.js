// マイクのボタンは発言欄の親を基準に置くので、スマホの画面にも発言欄を包む箱が要る(#2523)。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('発言欄を包む箱', () => {
  for (const file of ['app/live-view.html', 'extension/popup.html']) {
    it(`${file} の commentInput は nl-comment-compose__field の直下にある`, () => {
      const html = readFileSync(file, 'utf8');
      expect(html).toMatch(/<div class="nl-comment-compose__field">\s*<textarea id="commentInput"/);
    });
  }
});
