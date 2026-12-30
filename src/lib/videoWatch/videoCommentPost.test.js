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

  it('ログインしていないと、書けてもボタンが押せない。ログインが要ると返す', async () => {
    mountNico();
    document.querySelector('button').replaceWith(Object.assign(document.createElement('button'), { className: 'Pressable cursor_not-allowed' }));
    document.querySelector('button').setAttribute('aria-label', 'コメント投稿ボタン');
    expect(await postVideoComment(document, 'niconico', 'テスト', { sleep })).toEqual({ ok: false, reason: 'send-disabled' });
    document.body.insertAdjacentHTML('beforeend', '<a href="https://account.nicovideo.jp/login?site=niconico">ログイン</a>');
    expect(await postVideoComment(document, 'niconico', 'テスト', { sleep })).toEqual({ ok: false, reason: 'not-signed-in' });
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

  /** 欄と「投稿」を持つ form を作る。押すと posted に [名前, 書いた文字] を足して欄を空にする */
  function igForm(name, code, opts = {}) {
    const wrap = document.createElement(opts.tag || 'div');
    if (opts.role) wrap.setAttribute('role', opts.role);
    if (opts.hidden) wrap.style.display = 'none';
    wrap.innerHTML = (code ? '<a href="/p/' + code + '/">投稿</a>' : '')
      + '<form><textarea aria-label="コメントを追加…" placeholder="コメントを追加…"></textarea><div role="button" tabindex="0">投稿</div></form>';
    if (opts.noForm) wrap.querySelector('form').replaceWith(...wrap.querySelector('form').childNodes);
    document.body.appendChild(wrap);
    const ta = wrap.querySelector('textarea');
    const posted = opts.posted;
    wrap.querySelector('[role="button"]').addEventListener('click', () => {
      posted.push([name, ta.value]);
      ta.value = '';
    });
    return ta;
  }

  it('ホームのフィードから投稿を開いたとき(裏のフィードにも欄がある)は、手前の窓の欄にだけ書く', async () => {
    window.history.replaceState({}, '', '/p/OPEN123/');
    const posted = [];
    const feedTa = igForm('feed', 'FEED999', { tag: 'article', posted });
    igForm('feed2', 'FEED888', { tag: 'article', posted });
    const dialogTa = igForm('dialog', 'OPEN123', { role: 'dialog', posted });
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: true });
    expect(posted).toEqual([['dialog', 'こんにちは']]);
    expect(feedTa.value).toBe('');
    expect(dialogTa.value).toBe('');
  });

  it('窓が無く欄が複数あり、住所の投稿の欄が1つに決まらなければ書かない', async () => {
    window.history.replaceState({}, '', '/p/OPEN123/');
    const posted = [];
    igForm('a', 'AAA111', { tag: 'article', posted });
    igForm('b', 'BBB222', { tag: 'article', posted });
    const res = await postVideoComment(document, 'instagram', 'x', { sleep });
    expect(res.ok).toBe(false);
    expect(posted).toEqual([]);
  });

  it('窓が無く欄が複数でも、住所の投稿のリンクを持つ欄が1つならそこへ書く', async () => {
    window.history.replaceState({}, '', '/reel/OPEN123/');
    const posted = [];
    igForm('a', 'AAA111', { tag: 'article', posted });
    igForm('open', 'OPEN123', { tag: 'article', posted });
    expect(await postVideoComment(document, 'instagram', 'リール', { sleep })).toEqual({ ok: true });
    expect(posted).toEqual([['open', 'リール']]);
  });

  it('隠れている欄には書かない', async () => {
    window.history.replaceState({}, '', '/p/OPEN123/');
    const posted = [];
    igForm('hidden', 'OPEN123', { tag: 'article', hidden: true, posted });
    expect(await postVideoComment(document, 'instagram', 'x', { sleep })).toEqual({ ok: false, reason: 'input-hidden' });
    expect(posted).toEqual([]);
  });

  it('欄が form の中に無ければ、ページの「投稿」ボタンを押さない', async () => {
    window.history.replaceState({}, '', '/p/OPEN123/');
    const posted = [];
    const ta = igForm('noform', 'OPEN123', { tag: 'article', noForm: true, posted });
    const other = document.createElement('button');
    other.textContent = '投稿';
    let otherClicked = 0;
    other.addEventListener('click', () => { otherClicked += 1; });
    document.body.appendChild(other);
    expect(await postVideoComment(document, 'instagram', 'x', { sleep })).toEqual({ ok: false, reason: 'send-disabled' });
    expect(posted).toEqual([]);
    expect(otherClicked).toBe(0);
    expect(ta.value).toBe('');
  });
});
