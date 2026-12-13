// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';

const flush = () => new Promise((r) => setTimeout(r, 0));

// スマホの状態速報(app/index.html)は、(1)裏から戻っても次の 60 秒まで古い数のままで、
// (2)電波が一瞬途切れて取り直しに失敗すると、表示できていた配信の一覧まで消えていた。
describe('スマホの状態速報は戻ったらすぐ取り直し、一時的な失敗では前の表示を消さない', () => {
  it('表示後の通信失敗は前の内容を残して「更新できませんでした」と出す。画面に戻ったら取り直す', async () => {
    history.replaceState({}, '', '/?v=tok');
    document.body.innerHTML =
      '<span id="metaLastUpdate">最終更新 —</span><pre id="overviewBody">読み込み中...</pre><div id="livesBody">読み込み中...</div>';
    const data = { generatedAt: '2026-12-13T10:05:00+09:00', lives: [{ liveId: 'lv1', title: 'テスト配信', commentCount: 10 }] };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => ({ data }) })
      .mockRejectedValueOnce(new Error('Failed to fetch'));
    globalThis.fetch = fetchMock;

    await import('../../app/app.js');
    await flush();
    const livesEl = document.getElementById('livesBody');
    expect(livesEl.querySelectorAll('.live-block').length).toBe(1);
    const shownAt = document.getElementById('metaLastUpdate').textContent;
    expect(shownAt).toMatch(/^送信時刻 [0-9]{2}:[0-9]{2}$/);

    // 画面に戻る → すぐ取り直す(このときは通信失敗)
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(livesEl.querySelectorAll('.live-block').length).toBe(1);
    expect(document.getElementById('metaLastUpdate').textContent).toBe(`${shownAt} · 更新できませんでした`);
  });
});
