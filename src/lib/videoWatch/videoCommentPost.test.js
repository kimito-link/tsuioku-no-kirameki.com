/** @vitest-environment happy-dom */
// 2026-12-19 りんく「動画だと送信できない」: 動画はチャット欄でなくその動画のコメント欄へ書く。
//   欄の形は 2026-12-19 にりんくの Chrome で実ページから写した(YouTube 0oheq_vhF-c・ニコ動 sm9・TikTok 動画)。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canPostVideoComment, postVideoComment, VIDEO_COMMENT_SERVICES } from './videoCommentPost.js';

const sleep = () => Promise.resolve();

afterEach(() => {
  document.body.innerHTML = '';
});

describe('canPostVideoComment', () => {
  it('公式にコメント欄がある動画だけ書ける', () => {
    expect(VIDEO_COMMENT_SERVICES).toEqual(['youtube', 'niconico', 'tiktok', 'instagram']);
    for (const s of ['twitch', 'kick', 'twitcasting', 'abema', 'showroom', 'mixch', 'whowatch', '', null]) {
      expect(canPostVideoComment(s)).toBe(false);
    }
  });
});

describe('postVideoComment YouTube', () => {
  /** 本物と同じ並び: 「コメントする...」を押すと入力欄と「コメント」ボタンが出る。押すと欄が空になる */
  function mountYoutube({ signedIn = true } = {}) {
    document.body.innerHTML = `
      ${signedIn ? '<button id="avatar-btn"></button>' : ''}
      <ytd-comments id="comments">
        <ytd-comment-simplebox-renderer><yt-formatted-string id="simplebox-placeholder" role="textbox">コメントする...</yt-formatted-string></ytd-comment-simplebox-renderer>
      </ytd-comments>`;
    const comments = document.querySelector('ytd-comments');
    /** @type {string[]} */
    const posted = [];
    document.getElementById('simplebox-placeholder').addEventListener('click', () => {
      comments.insertAdjacentHTML('beforeend', `
        <ytd-commentbox>
          <div id="contenteditable-root" contenteditable="true"></div>
          <ytd-button-renderer id="submit-button"><button>コメント</button></ytd-button-renderer>
        </ytd-commentbox>`);
      const ed = comments.querySelector('#contenteditable-root');
      comments.querySelector('#submit-button button').addEventListener('click', () => {
        posted.push(ed.textContent);
        ed.textContent = '';
      });
    });
    return posted;
  }

  it('コメント欄を開いて書き、コメントボタンを押す', async () => {
    const posted = mountYoutube();
    // 本物の Chrome は execCommand('insertText') で欄に文字が入る(2026-12-19 実ページで確認)。happy-dom には無いので同じ動きを置く
    document.execCommand = vi.fn((cmd, _ui, value) => {
      const el = document.activeElement;
      if (cmd === 'insertText' && el instanceof HTMLElement) el.textContent = String(value);
      return true;
    });
    const res = await postVideoComment(document, 'youtube', 'いい動画でした', { sleep });
    expect(res).toEqual({ ok: true });
    expect(posted).toEqual(['いい動画でした']);
  });

  it('ログインしていなければ書かずに理由を返す', async () => {
    const posted = mountYoutube({ signedIn: false });
    expect(await postVideoComment(document, 'youtube', 'a', { sleep })).toEqual({ ok: false, reason: 'not-signed-in' });
    expect(posted).toEqual([]);
  });

  it('コメントがオフの動画は理由を返す', async () => {
    document.body.innerHTML = '<button id="avatar-btn"></button><ytd-comments id="comments"><ytd-message-renderer>コメントはオフになっています</ytd-message-renderer></ytd-comments>';
    document.querySelector('ytd-comments').scrollIntoView = () => {};
    expect(await postVideoComment(document, 'youtube', 'a', { sleep })).toEqual({ ok: false, reason: 'video-comments-off' });
  });
});

describe('postVideoComment ニコニコ動画', () => {
  function mountNico() {
    document.body.innerHTML = `
      <textarea placeholder="コメントを入力" maxlength="75"></textarea>
      <button aria-label="コメント投稿ボタン" class="Pressable cursor_not-allowed"></button>`;
    const ta = document.querySelector('textarea');
    const btn = document.querySelector('button');
    // 本物は文字が入ると押せる見た目(cursor_pointer)に変わる
    ta.addEventListener('input', () => {
      btn.className = ta.value ? 'Pressable cursor_pointer' : 'Pressable cursor_not-allowed';
    });
    /** @type {string[]} */
    const posted = [];
    btn.addEventListener('click', () => {
      posted.push(ta.value);
      ta.value = '';
    });
    return posted;
  }

  it('「コメントを入力」へ書いて投稿ボタンを押す', async () => {
    const posted = mountNico();
    expect(await postVideoComment(document, 'niconico', 'ｗｗｗ', { sleep })).toEqual({ ok: true });
    expect(posted).toEqual(['ｗｗｗ']);
  });

  it('75 文字を超えると送らずに理由を返す(勝手に切らない)', async () => {
    const posted = mountNico();
    expect(await postVideoComment(document, 'niconico', 'あ'.repeat(76), { sleep })).toEqual({ ok: false, reason: 'too-long' });
    expect(posted).toEqual([]);
  });
});

describe('postVideoComment 書けない録画', () => {
  it('Twitch の録画などは欄を探さずに理由を返す', async () => {
    expect(await postVideoComment(document, 'twitch', 'a', { sleep })).toEqual({ ok: false, reason: 'video-no-comment-box' });
    expect(await postVideoComment(document, 'youtube', '  ', { sleep })).toEqual({ ok: false, reason: 'empty' });
  });
});

describe('postVideoComment Instagram', () => {
  /** ログインしている投稿: コメントの form に「コメントを追加…」の textarea と「投稿」。押すと欄が空になる */
  function mountIg() {
    document.body.innerHTML = `
      <form>
        <textarea aria-label="コメントを追加…" placeholder="コメントを追加…"></textarea>
        <div role="button" tabindex="0">投稿</div>
      </form>`;
    const ta = /** @type {HTMLTextAreaElement} */ (document.querySelector('textarea'));
    /** @type {string[]} */
    const posted = [];
    document.querySelector('[role="button"]').addEventListener('click', () => {
      posted.push(ta.value);
      ta.value = '';
    });
    return posted;
  }

  it('コメント入力欄へ書いて「投稿」を押す', async () => {
    const posted = mountIg();
    expect(await postVideoComment(document, 'instagram', 'すてきな投稿ですね', { sleep })).toEqual({ ok: true });
    expect(posted).toEqual(['すてきな投稿ですね']);
  });

  it('ログインしていない投稿(入力欄の場所がログインへのリンク)は書かずにログインの理由を返す', async () => {
    // 2026-12-27 headless の実ページ /p/DhXJe8pj_mU/ と同じ: textarea は無く、ログインへのリンクがある
    document.body.innerHTML = '<a href="/accounts/login/?next=%2Fp%2FDhXJe8pj_mU%2F&source=post_comment_input">ログイン</a><span>すると「いいね！」やコメントができます。</span>';
    expect(await postVideoComment(document, 'instagram', 'a', { sleep })).toEqual({ ok: false, reason: 'not-signed-in' });
  });

  it('入力欄もログインへのリンクも無ければコメント欄なしの理由を返す', async () => {
    document.body.innerHTML = '<main></main>';
    expect(await postVideoComment(document, 'instagram', 'a', { sleep })).toEqual({ ok: false, reason: 'video-no-comment-box' });
  });
});
