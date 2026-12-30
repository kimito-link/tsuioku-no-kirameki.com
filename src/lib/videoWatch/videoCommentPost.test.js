/** @vitest-environment happy-dom */
// 2026-12-19 りんく「動画だと送信できない」: 動画はチャット欄でなくその動画のコメント欄へ書く。
//   欄の形は 2026-12-19 にりんくの Chrome で実ページから写した(YouTube 0oheq_vhF-c・ニコ動 sm9・TikTok 動画)。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canPostVideoComment, postVideoComment, VIDEO_COMMENT_SERVICES } from './videoCommentPost.js';

import { readFileSync } from 'node:fs';
import { ytCommentSendReasonText } from '../youtube/ytCommentSendReason.js';
import { videoIdentityFromUrl } from './videoIdentity.js';
import { postMessageNeverArrived } from '../commentPostRetriable.js';

const sleep = () => Promise.resolve();

afterEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/');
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
    window.history.replaceState({}, '', '/p/OPEN123/');
    document.body.innerHTML = `
      <main><a href="/p/OPEN123/"><time>1日前</time></a>
      <form>
        <textarea aria-label="コメントを追加…" placeholder="コメントを追加…"></textarea>
        <div role="button" tabindex="0">投稿</div>
      </form>
      </main>`;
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
    window.history.replaceState({}, '', '/p/DhXJe8pj_mU/');
    document.body.innerHTML = '<a href="/accounts/login/?next=%2Fp%2FDhXJe8pj_mU%2F&source=post_comment_input">ログイン</a><span>すると「いいね！」やコメントができます。</span>';
    expect(await postVideoComment(document, 'instagram', 'a', { sleep })).toEqual({ ok: false, reason: 'not-signed-in' });
  });

  it('入力欄もログインへのリンクも無ければコメント欄なしの理由を返す', async () => {
    window.history.replaceState({}, '', '/p/OPEN123/');
    document.body.innerHTML = '<main></main>';
    expect(await postVideoComment(document, 'instagram', 'a', { sleep })).toEqual({ ok: false, reason: 'video-no-comment-box' });
  });

  /** 欄と「投稿」を持つ form を作る。押すと posted に [名前, 書いた文字] を足して欄を空にする */
  function igForm(name, code, opts = {}) {
    const wrap = document.createElement(opts.tag || 'div');
    if (opts.role) wrap.setAttribute('role', opts.role);
    if (opts.hidden) wrap.style.display = 'none';
    wrap.innerHTML = (code ? '<a href="/p/' + code + '/"><time>1日前</time></a>' : '')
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

describe('postVideoComment Instagram 送信の途中の変化', () => {
  function mount(onClick = null) {
    window.history.replaceState({}, '', '/reels/OPEN123/');
    document.body.innerHTML = '<article><a href="/reel/OPEN123/"><time>1日前</time></a><form><textarea aria-label="コメントを追加…"></textarea><div role="button">投稿する</div></form></article>';
    const ta = /** @type {HTMLTextAreaElement} */ (document.querySelector('textarea'));
    const btn = /** @type {HTMLElement} */ (document.querySelector('[role="button"]'));
    /** @type {string[]} */
    const clicked = [];
    btn.addEventListener('click', () => {
      clicked.push(ta.value);
      if (onClick) onClick(ta); else ta.value = '';
    });
    return { ta, btn, clicked };
  }
  afterEach(() => { window.history.replaceState({}, '', '/'); });

  it('会場と横の欄から同時に送っても、Instagram の「投稿」は1回だけ押す', async () => {
    const { ta } = mount();
    let clicks = 0;
    const btn = /** @type {HTMLElement} */ (document.querySelector('[role="button"]'));
    // 押した直後には欄が空にならず、少し後で空になる
    const fresh = /** @type {HTMLElement} */ (btn.cloneNode(true));
    btn.replaceWith(fresh);
    fresh.addEventListener('click', () => { clicks += 1; });
    let n = 0;
    const slow = async () => { n += 1; if (n >= 3) ta.value = ''; };
    const results = await Promise.all([
      postVideoComment(document, 'instagram', '同じコメント', { sleep: slow }),
      postVideoComment(document, 'instagram', '同じコメント', { sleep: slow }),
    ]);
    expect(clicks).toBe(1);
    expect(results.map((r) => r.ok)).toEqual([true, false]);
    expect(results[1].reason).toBe('video-send-busy');
    // 終わったあとは次のコメントを送れる
    expect(await postVideoComment(document, 'instagram', '次のコメント', { sleep: async () => { ta.value = ''; } })).toEqual({ ok: true });
    expect(clicks).toBe(2);
  });

  it('Instagram 側に書きかけの下書きがあれば、上書きせず送らない', async () => {
    const { ta, clicked } = mount();
    ta.value = '@user 書きかけの返信';
    expect(await postVideoComment(document, 'instagram', '会場から', { sleep })).toEqual({ ok: false, reason: 'video-existing-draft' });
    expect(ta.value).toBe('@user 書きかけの返信');
    expect(clicked).toEqual([]);
  });

  it('欄を待っている間に別のリールへ移ったら、移った先へ書かない', async () => {
    window.history.replaceState({}, '', '/reels/OPEN123/');
    document.body.innerHTML = '';
    let clicked = 0;
    const s = async () => {
      window.history.replaceState({}, '', '/reels/OTHER456/');
      document.body.innerHTML = '<form><textarea aria-label="コメントを追加…"></textarea><div role="button">投稿する</div></form>';
      document.querySelector('[role="button"]')?.addEventListener('click', () => { clicked += 1; });
    };
    const r = await postVideoComment(document, 'instagram', '元のリールへ', { sleep: s });
    expect(r).toEqual({ ok: false, reason: 'video-page-changed' });
    expect(clicked).toBe(0);
    expect(document.querySelector('textarea')?.value).toBe('');
  });

  it('書いてから「投稿」を待つ間に別の投稿へ移ったら押さない', async () => {
    const { ta, btn, clicked } = mount();
    btn.setAttribute('aria-disabled', 'true');
    const s = async () => {
      window.history.replaceState({}, '', '/reels/OTHER456/');
      btn.removeAttribute('aria-disabled');
    };
    expect(await postVideoComment(document, 'instagram', '元のリールへ', { sleep: s })).toEqual({ ok: false, reason: 'video-page-changed' });
    expect(clicked).toEqual([]);
    expect(ta.value).toBe('');
  });

  it('書いてから「投稿」を待つ間に欄が隠れたら押さない', async () => {
    const { btn, clicked } = mount();
    btn.setAttribute('aria-disabled', 'true');
    const s = async () => {
      /** @type {HTMLElement} */ (document.querySelector('article')).style.display = 'none';
      btn.removeAttribute('aria-disabled');
    };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep: s })).toEqual({ ok: false, reason: 'input-hidden' });
    expect(clicked).toEqual([]);
  });

  it('「投稿」を押す前に欄の文が変わったら、別の文を送らず残す', async () => {
    const { ta, btn, clicked } = mount();
    btn.setAttribute('aria-disabled', 'true');
    const s = async () => { ta.value = '利用者が書き直した文'; btn.removeAttribute('aria-disabled'); };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep: s })).toEqual({ ok: false, reason: 'video-existing-draft' });
    expect(clicked).toEqual([]);
    expect(ta.value).toBe('利用者が書き直した文');
  });

  it('押したあとに別の投稿へ移り、欄が消えても「送った」としない', async () => {
    const { clicked } = mount((ta) => {
      window.history.replaceState({}, '', '/reels/OTHER456/');
      ta.value = '';
      ta.closest('article')?.remove();
    });
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'video-send-unconfirmed' });
    expect(clicked).toEqual(['こんにちは']);
  });

  it('押したあとに欄が消え、別の投稿の欄だけが見えるときは「送った」としない', async () => {
    mount((ta) => {
      ta.value = '';
      ta.closest('article')?.remove();
      document.body.innerHTML = '<article><a href="/p/OTHER456/"><time>1日前</time></a><form><textarea aria-label="コメントを追加…"></textarea></form></article>';
    });
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'video-send-unconfirmed' });
  });
});


describe('postVideoComment Instagram Muse レビューの確認', () => {
  function mount(url = '/p/OPEN123/', code = 'OPEN123') {
    window.history.replaceState({}, '', url);
    document.body.innerHTML = '<main><article>' + (code ? '<a href="/p/' + code + '/"><time>1日前</time></a>' : '')
      + '<form><textarea aria-label="コメントを追加…"></textarea><div role="button">投稿する</div></form></article></main>';
    const article = /** @type {HTMLElement} */ (document.querySelector('article'));
    const ta = /** @type {HTMLTextAreaElement} */ (document.querySelector('textarea'));
    const btn = /** @type {HTMLElement} */ (document.querySelector('[role="button"]'));
    /** @type {string[]} */
    const clicked = [];
    const state = { onClick: /** @type {(() => void) | null} */ (null) };
    btn.addEventListener('click', () => {
      clicked.push(ta.value);
      if (state.onClick) state.onClick(); else ta.value = '';
    });
    return { article, ta, btn, clicked, state };
  }
  afterEach(() => { window.history.replaceState({}, '', '/'); });

  it('開いている投稿の住所でも、同じ欄が別の投稿へ使い回されたら押さない', async () => {
    const { article, ta, btn, clicked } = mount('/reels/OPEN123/', 'OPEN123');
    btn.setAttribute('aria-disabled', 'true');
    const s = async () => {
      /** @type {HTMLElement} */ (article.querySelector('a')).setAttribute('href', '/reel/OTHER456/');
      btn.removeAttribute('aria-disabled');
    };
    expect(await postVideoComment(document, 'instagram', '元の投稿へ', { sleep: s })).toEqual({ ok: false, reason: 'video-page-changed' });
    expect(clicked).toEqual([]);
    expect(ta.value).toBe('');
  });

  it('同じ投稿の住所でクエリだけ変わったときは止めない', async () => {
    const { btn, clicked } = mount('/reels/OPEN123/', 'OPEN123');
    btn.setAttribute('aria-disabled', 'true');
    const s = async () => {
      window.history.replaceState({}, '', '/reels/OPEN123/?x=1#y');
      btn.removeAttribute('aria-disabled');
    };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep: s })).toEqual({ ok: true });
    expect(clicked).toEqual(['こんにちは']);
  });

  it('押したあとに現れた、どの投稿か分からない別の空欄では「送った」としない', async () => {
    const { article, state } = mount();
    state.onClick = () => {
      article.remove();
      document.querySelector('main')?.insertAdjacentHTML('beforeend', '<article><form><textarea aria-label="コメントを追加…"></textarea></form></article>');
    };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'video-send-unconfirmed' });
  });

  it('押したあとに同じ投稿の中で欄が作り直され、空になっていれば送れたとする', async () => {
    const { state } = mount();
    state.onClick = () => {
      /** @type {HTMLElement} */ (document.querySelector('form')).innerHTML = '<textarea aria-label="コメントを追加…"></textarea>';
    };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: true });
  });

  it('押す前に公式欄が空になったら、送られている可能性があると知らせ、重ねて押さない', async () => {
    const { ta, btn, clicked } = mount();
    btn.setAttribute('aria-disabled', 'true');
    const s = async () => { ta.value = ''; btn.removeAttribute('aria-disabled'); };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep: s })).toEqual({ ok: false, reason: 'video-send-unconfirmed' });
    expect(clicked).toEqual([]);
  });

  it('押したあとに送信を確かめられなければ、投稿済みのコメントを見るよう案内する', async () => {
    const { ta, state, clicked } = mount();
    state.onClick = () => {};
    const r = await postVideoComment(document, 'instagram', 'こんにちは', { sleep });
    expect(r).toEqual({ ok: false, reason: 'video-send-unconfirmed' });
    expect(clicked).toEqual(['こんにちは']);
    expect(ta.value).toBe('こんにちは');
    expect(ytCommentSendReasonText(String(r.reason), '', 'instagram')).toContain('Instagram の投稿済みのコメント');
  });

  it('途中までしか入らず失敗した文は残さず、別の文を送れる', async () => {
    const { ta, clicked } = mount();
    const truncate = () => {
      if (ta.value === 'こんにちは今日は') ta.value = 'こんにちは';
    };
    ta.addEventListener('input', truncate);
    expect(await postVideoComment(document, 'instagram', 'こんにちは今日は', { sleep })).toEqual({ ok: false, reason: 'value-not-set' });
    ta.removeEventListener('input', truncate);
    expect(ta.value).toBe('');
    expect(await postVideoComment(document, 'instagram', '別のコメント', { sleep })).toEqual({ ok: true });
    expect(clicked).toEqual(['別のコメント']);
  });

  it('待っている間に例外が出ても、書いた未送信の文を取り除く', async () => {
    const { ta, btn, clicked } = mount();
    btn.setAttribute('aria-disabled', 'true');
    await expect(postVideoComment(document, 'instagram', 'こんにちは', { sleep: async () => { throw new Error('stop'); } })).rejects.toThrow('stop');
    expect(ta.value).toBe('');
    expect(clicked).toEqual([]);
    btn.setAttribute('aria-disabled', 'false');
    expect(await postVideoComment(document, 'instagram', '次', { sleep })).toEqual({ ok: true });
  });

  it('contenteditable の欄でも、押す前に止めたら自分の文を消す', async () => {
    window.history.replaceState({}, '', '/p/OPEN123/');
    document.body.innerHTML = '<article><a href="/p/OPEN123/"><time>1日前</time></a><form><div contenteditable="true" role="textbox" aria-label="コメントを追加…"></div><div role="button" aria-disabled="true">投稿する</div></form></article>';
    const ed = /** @type {HTMLElement} */ (document.querySelector('[contenteditable]'));
    const btn = /** @type {HTMLElement} */ (document.querySelector('[role="button"]'));
    document.execCommand = vi.fn((cmd, _ui, value) => {
      if (cmd === 'insertText') ed.textContent = String(value);
      if (cmd === 'delete') ed.textContent = '';
      return true;
    });
    const s = async () => {
      /** @type {HTMLElement} */ (document.querySelector('article')).style.display = 'none';
      btn.removeAttribute('aria-disabled');
    };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep: s })).toEqual({ ok: false, reason: 'input-hidden' });
    expect(ed.textContent).toBe('');
  });

  it('contenteditable に最初から同じ文の下書きがあれば、押す前に止めても消したり入れ直したりしない', async () => {
    for (const hidden of [false, true]) {
      window.history.replaceState({}, '', '/p/OPEN123/');
      document.body.innerHTML = '<article><a href="/p/OPEN123/"><time>1日前</time></a><form><div contenteditable="true" role="textbox" aria-label="コメントを追加…"><p><a href="/someone/">@someone</a> こんにちは</p></div><div role="button" aria-disabled="true">投稿する</div></form></article>';
      const ed = /** @type {HTMLElement} */ (document.querySelector('[contenteditable]'));
      const btn = /** @type {HTMLElement} */ (document.querySelector('[role="button"]'));
      const originalHtml = ed.innerHTML;
      const originalNode = ed.firstChild;
      const commands = vi.fn((cmd, _ui, value) => {
        if (cmd === 'insertText') ed.textContent = String(value);
        if (cmd === 'delete') ed.textContent = '';
        return true;
      });
      document.execCommand = commands;
      const click = vi.fn();
      btn.addEventListener('click', click);
      const input = vi.fn();
      ed.addEventListener('input', input);
      const s = async () => {
        if (hidden) {
          ed.style.display = 'none';
          btn.removeAttribute('aria-disabled');
        }
      };
      expect(await postVideoComment(document, 'instagram', '@someone こんにちは', { sleep: s })).toEqual({ ok: false, reason: hidden ? 'input-hidden' : 'send-disabled' });
      expect(click).not.toHaveBeenCalled();
      expect(commands).not.toHaveBeenCalled();
      expect(input).not.toHaveBeenCalled();
      expect(ed.innerHTML).toBe(originalHtml);
      expect(ed.firstChild).toBe(originalNode);
    }
  });

  it('Instagram 側に最初から同じ文の下書きがあり、押す前に止めたら、その下書きを戻す', async () => {
    const { ta, btn } = mount();
    ta.value = 'こんにちは';
    btn.setAttribute('aria-disabled', 'true');
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'send-disabled' });
    expect(ta.value).toBe('こんにちは');
  });

  it('同時送信の2件目は会場の表示を触らない', async () => {
    const { ta, state } = mount();
    /** @type {any} */ let second = null;
    let touched = null;
    const root = document.createElement('div');
    root.id = 'nlsb-venue-root';
    document.body.append(root);
    document.documentElement.classList.add('nlsb-venue-open');
    try {
      state.onClick = () => {};
      let firstCheck = true;
      let n = 0;
      const s = async () => {
        if (firstCheck) {
          firstCheck = false;
          root.className = '';
          second = postVideoComment(document, 'instagram', '二つ目', { sleep });
          touched = root.className;
          await second;
        }
        n += 1;
        if (n >= 2) ta.value = '';
      };
      expect(await postVideoComment(document, 'instagram', '一つ目', { sleep: s })).toEqual({ ok: true });
      expect(second).not.toBeNull();
      expect(await second).toEqual({ ok: false, reason: 'video-send-busy' });
      expect(touched).toBe('');
    } finally {
      document.documentElement.classList.remove('nlsb-venue-open');
    }
  });

  it('会場と横の欄はどちらも同じページの入口から送り、同じ送信中の記録を使う', () => {
    const src = readFileSync('extension-youtube/src/venue-inline-entry.js', 'utf8');
    expect(src).toContain('if (id) return postVideoComment(document, id.service, text);');
    expect(src).toContain("postVideoComment(document, id.service, String(msg.text || ''))");
  });
});


describe('postVideoComment Instagram 実際のページのまとまり', () => {
  // 2026-12-30 ログインなしの実ページ: article も dialog も無く、日時などの投稿リンクは入力欄より外側の div にある
  function mountReal(url = '/p/OPEN123/', link = '<a href="/owner/p/OPEN123/"><time>1日前</time></a>') {
    window.history.replaceState({}, '', url);
    document.body.innerHTML = '<main><div id="post"><section><div><form><textarea aria-label="コメントを追加…"></textarea><div role="button">投稿する</div></form></div></section><div id="meta">' + link + '</div></div>'
      + '<div><a href="/p/OTHER456/">おすすめ</a></div></main>';
    const ta = /** @type {HTMLTextAreaElement} */ (document.querySelector('textarea'));
    const btn = /** @type {HTMLElement} */ (document.querySelector('[role="button"]'));
    /** @type {string[]} */
    const clicked = [];
    btn.addEventListener('click', () => { clicked.push(ta.value); ta.value = ''; });
    return { ta, btn, clicked, meta: /** @type {HTMLElement} */ (document.getElementById('meta')) };
  }
  afterEach(() => { window.history.replaceState({}, '', '/'); });

  it('投稿のリンクが無い欄には、会場からも横の欄からも書かず送らない', async () => {
    const { ta, clicked } = mountReal('/p/OPEN123/', '');
    document.querySelector('main > div:last-child')?.remove();
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'no-input' });
    expect(ta.value).toBe('');
    expect(clicked).toEqual([]);
  });

  it('今の投稿と別の投稿のリンクしか外側に無ければ、書かず送らない', async () => {
    const { ta, clicked } = mountReal('/p/OPEN123/', '');
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'no-input' });
    expect(ta.value).toBe('');
    expect(clicked).toEqual([]);
  });

  it('投稿のリンクが入力欄の外側の div にあっても、その投稿だと確かめて送る', async () => {
    for (const [url, link] of [
      ['/p/OPEN123/', '<a href="/owner/p/OPEN123/"><time>1日前</time></a>'],
      ['/reel/OPEN123/', '<a href="/reels/audio/123/">音源</a><a href="/owner/reel/OPEN123/"><time>1日前</time></a>'],
      ['/reels/OPEN123/', '<a href="/reel/OPEN123/"><time>1日前</time></a>'],
    ]) {
      const { clicked } = mountReal(url, link);
      expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: true });
      expect(clicked).toEqual(['こんにちは']);
    }
  });

  it('待つ間に外側の投稿リンクが別の投稿へ変わったり消えたりしたら押さない', async () => {
    for (const next of ['<a href="/reel/OTHER456/">別の投稿</a>', '']) {
      const { ta, btn, clicked, meta } = mountReal();
      btn.setAttribute('aria-disabled', 'true');
      const s = async () => {
        meta.innerHTML = next;
        btn.removeAttribute('aria-disabled');
      };
      const r = await postVideoComment(document, 'instagram', 'こんにちは', { sleep: s });
      expect(r.ok).toBe(false);
      expect(clicked).toEqual([]);
      expect(ta.value).toBe('');
    }
  });

  it('開いた窓に投稿リンクが無ければ、裏のページのリンクで送らない', async () => {
    const { ta, clicked } = mountReal();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.appendChild(/** @type {HTMLElement} */ (document.querySelector('form')));
    document.body.appendChild(dialog);
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'no-input' });
    expect(ta.value).toBe('');
    expect(clicked).toEqual([]);
  });
});

describe('postVideoComment Instagram 送信先の共通判定', () => {
  function mount(inner, url = '/p/OPEN123/') {
    window.history.replaceState({}, '', url);
    document.body.innerHTML = '<main id="post">' + inner + '</main>';
    const ta = /** @type {HTMLTextAreaElement} */ (document.querySelector('textarea'));
    const btn = /** @type {HTMLElement} */ (document.querySelector('[role="button"]'));
    /** @type {string[]} */
    const clicked = [];
    const state = { onClick: /** @type {(() => void) | null} */ (null) };
    btn.addEventListener('click', () => {
      clicked.push(ta.value);
      if (state.onClick) state.onClick(); else ta.value = '';
    });
    return { ta, btn, clicked, state, root: /** @type {HTMLElement} */ (document.getElementById('post')) };
  }
  const form = '<form><textarea aria-label="コメントを追加…"></textarea><div role="button">投稿する</div></form>';
  afterEach(() => { window.history.replaceState({}, '', '/'); });

  it('共通の親に開いている投稿と別の投稿のリンクが混ざっていれば、書かず送らない', async () => {
    for (const tag of ['div', 'article', 'section']) {
      const role = tag === 'section' ? ' role="dialog"' : '';
      const links = '<div><a href="/p/OPEN123/">おすすめ</a><a href="/p/OTHER456/">関連</a></div>';
      const { ta, clicked, root } = mount('<' + tag + role + '>' + form + links + '</' + tag + '>');
      expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep }), root.innerHTML).toEqual({ ok: false, reason: 'no-input' });
      expect(ta.value).toBe('');
      expect(clicked).toEqual([]);
    }
  });

  it('待つ間に日時のリンクが別の投稿へ変わり、関連リンクに元の投稿が残っても押さない', async () => {
    const { ta, btn, clicked, root } = mount('<div><a id="time" href="/p/OPEN123/"><time>1日前</time></a>' + form + '</div>');
    btn.setAttribute('aria-disabled', 'true');
    const s = async () => {
      document.getElementById('time')?.setAttribute('href', '/p/OTHER456/');
      if (!root.querySelector('[data-related]')) root.querySelector('div')?.insertAdjacentHTML('beforeend', '<a data-related href="/p/OPEN123/">関連</a>');
      btn.removeAttribute('aria-disabled');
    };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep: s })).toEqual({ ok: false, reason: 'video-page-changed' });
    expect(clicked).toEqual([]);
    expect(ta.value).toBe('');
  });

  it('押したあとに別の投稿のリンクが混ざったら、欄が作り直されても送れたとしない', async () => {
    for (const rebuild of [false, true]) {
      const { clicked, state, root } = mount('<a href="/p/OPEN123/"><time>1日前</time></a>' + form);
      state.onClick = () => {
        root.insertAdjacentHTML('beforeend', '<a href="/p/OTHER456/">関連</a>');
        if (rebuild) root.querySelector('form')?.remove();
        if (rebuild) root.insertAdjacentHTML('afterbegin', form);
        else /** @type {HTMLTextAreaElement} */ (root.querySelector('textarea')).value = '';
      };
      expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual(rebuild ? { ok: false, reason: 'video-send-unconfirmed' } : { ok: true });
      expect(clicked).toEqual(['こんにちは']);
    }
  });

  it('ログインの戻り先や外部サイトのリンクだけなら、書かず送らない', async () => {
    for (const href of [
      '/accounts/login/?next=/p/OPEN123/',
      '/accounts/login/?next=%2Fp%2FOPEN123%2F',
      '/owner/#/p/OPEN123/',
      'https://example.com/p/OPEN123/',
      '//example.com/reel/OPEN123/',
      'https://www.instagram.com.example.com/p/OPEN123/',
      'https://example.com/?next=https://www.instagram.com/p/OPEN123/',
    ]) {
      const { ta, clicked } = mount('<div><a href="' + href + '"><time>1日前</time></a>' + form + '</div>');
      expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep }), href).toEqual({ ok: false, reason: 'no-input' });
      expect(ta.value).toBe('');
      expect(clicked).toEqual([]);
    }
  });

  it('Instagram の相対リンク・絶対リンク・コメントへのリンクなら送る', async () => {
    for (const href of [
      '/p/OPEN123/',
      'https://www.instagram.com/owner/reel/OPEN123/?img_index=1',
      '/p/OPEN123/c/17946890711661377/',
      '//instagram.com/reels/OPEN123/',
    ]) {
      const { clicked } = mount('<div><a href="' + href + '"><time>1日前</time></a><a href="https://example.com/p/OTHER456/">外部</a>' + form + '</div>');
      expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep }), href).toEqual({ ok: true });
      expect(clicked).toEqual(['こんにちは']);
    }
  });

  it('住所に投稿の番号が無ければ、欄が1つでも書かず送らず、既存の案内を出す', async () => {
    for (const url of ['/reels/', '/', '/owner/', '/reels/?next=/p/OPEN123/']) {
      for (const link of ['', '<a href="/p/OPEN123/"><time>1日前</time></a>']) {
        const { ta, clicked } = mount('<div>' + link + form + '</div>', url);
        const r = await postVideoComment(document, 'instagram', 'こんにちは', { sleep });
        expect(r, url).toEqual({ ok: false, reason: 'no-input' });
        expect(ytCommentSendReasonText(String(r.reason), '', 'instagram')).not.toBe('');
        expect(ta.value).toBe('');
        expect(clicked).toEqual([]);
      }
    }
  });

  it('会場と横の欄は、Instagram の投稿番号が無い住所では前の投稿へ送らず断る', async () => {
    const src = readFileSync('extension-youtube/src/venue-inline-entry.js', 'utf8').replace(/\r\n/g, '\n');
    const a = src.indexOf('function videoCommentTarget(');
    const start = src.indexOf('function postFromVenue(');
    const end = src.indexOf('/** スーパーチャットボタンはライブ中だけ出す', start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const ts = await import('typescript');
    const part = src.slice(a, end);
    const js = ts.default.transpileModule(part, { compilerOptions: { target: ts.default.ScriptTarget.ES2020 } }).outputText;
    let href = 'https://www.instagram.com/reels/';
    /** @type {any[]} */
    const messages = [];
    /** @type {any} */
    let listener = null;
    const chrome = { runtime: {
      /** @param {any} m */
      sendMessage: (m) => { messages.push(m); return Promise.resolve({ ok: true }); },
      onMessage: { /** @param {any} f */ addListener: (f) => { listener = f; } },
    } };
    const fn = new Function('chrome', 'document', 'videoIdentityFromUrl', 'watchPageUrl', 'postVideoComment', 'isCurrentWatchLiveNow', 'mountedVid', 'PAGE_PLATFORM',
      js + '; return postFromVenue;')(chrome, document, videoIdentityFromUrl, () => href, postVideoComment, () => false, 'igpost:OPEN123', { id: 'instagram' });
    const { ta, clicked } = mount('<div><a href="/p/OPEN123/"><time>1日前</time></a>' + form + '</div>', '/reels/');
    expect(await fn('こんにちは')).toEqual({ ok: false, reason: 'no-input' });
    expect(messages).toEqual([]);
    /** @type {any[]} */
    const replies = [];
    listener({ type: 'NL_POST_VIDEO_COMMENT', videoKey: 'igpost:OPEN123', text: 'こんにちは' }, {}, (/** @type {any} */ r) => replies.push(r));
    expect(replies).toEqual([{ ok: false, reason: 'not-video' }]);
    expect(ta.value).toBe('');
    expect(clicked).toEqual([]);

    href = 'https://www.instagram.com/p/OPEN123/';
    window.history.replaceState({}, '', '/p/OPEN123/');
    expect(await fn('こんにちは')).toEqual({ ok: true });
    expect(clicked).toEqual(['こんにちは']);
  });
});


describe('postVideoComment Instagram 4回目のレビュー', () => {
  const form = '<form><textarea aria-label="コメントを追加…"></textarea><div role="button">投稿する</div></form>';
  function mount(inner, url = '/p/OPEN123/') {
    window.history.replaceState({}, '', url);
    document.body.innerHTML = '<main id="post">' + inner + '</main>';
    const ta = /** @type {HTMLTextAreaElement} */ (document.querySelector('textarea'));
    const btn = /** @type {HTMLElement} */ (document.querySelector('[role="button"]'));
    const clicked = [];
    const state = { onClick: null };
    btn.addEventListener('click', () => {
      clicked.push(ta.value);
      if (state.onClick) state.onClick();
      else ta.value = '';
    });
    return { ta, btn, clicked, state, root: /** @type {HTMLElement} */ (document.getElementById('post')) };
  }
  afterEach(() => { window.history.replaceState({}, '', '/'); });

  it('Instagram のライブは会場の対象にならず、会場からの送信も前の投稿へ送らない', async () => {
    const { venueVideoPageFromUrl } = await import('./vodWatchUrl.js');
    for (const url of [
      'https://www.instagram.com/owner/live/',
      'https://www.instagram.com/owner/live/123/',
      'https://www.instagram.com/live/owner/',
    ]) {
      expect(videoIdentityFromUrl(url), url).toBeNull();
      expect(venueVideoPageFromUrl(url), url).toBeNull();
    }
    const src = readFileSync('extension-youtube/src/venue-inline-entry.js', 'utf8');
    expect(src).toContain('if (!vid) {');
    expect(src).toContain('setRootShown(false);');
    const a = src.indexOf('function videoCommentTarget(');
    const start = src.indexOf('function postFromVenue(');
    const end = src.indexOf('/** スーパーチャットボタンはライブ中だけ出す', start);
    const ts = await import('typescript');
    const js = ts.default.transpileModule(src.slice(a, end), { compilerOptions: { target: ts.default.ScriptTarget.ES2020 } }).outputText;
    const messages = [];
    const chrome = { runtime: {
      sendMessage: (m) => { messages.push(m); return Promise.resolve({ ok: true }); },
      onMessage: { addListener: () => {} },
    } };
    const href = 'https://www.instagram.com/owner/live/';
    const fn = new Function('chrome', 'document', 'videoIdentityFromUrl', 'watchPageUrl', 'postVideoComment', 'isCurrentWatchLiveNow', 'mountedVid', 'PAGE_PLATFORM',
      js + '; return postFromVenue;')(chrome, document, videoIdentityFromUrl, () => href, postVideoComment, () => false, 'igpost:OPEN123', { id: 'instagram' });
    const { clicked } = mount('<div><a href="/p/OPEN123/"><time>1日前</time></a>' + form + '</div>', '/owner/live/');
    const r = await fn('こんにちは');
    expect(r.ok).toBe(false);
    expect(messages).toEqual([]);
    expect(clicked).toEqual([]);
  });

  it('内側に関連リンクだけがあり、外側の日時リンクが別の投稿なら書かず送らない', async () => {
    const { ta, clicked } = mount('<div><div><a href="/p/OPEN123/">関連</a>' + form + '</div><a href="/p/OTHER456/"><time>2日前</time></a></div>');
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'no-input' });
    expect(ta.value).toBe('');
    expect(clicked).toEqual([]);
  });

  it('先頭に / の無い相対リンク、隠れたリンク、form の中のリンクだけでは書かず送らない', async () => {
    const cases = [
      '<div><a href="p/OPEN123/"><time>1日前</time></a>' + form + '</div>',
      '<div><a href="/p/OPEN123/" style="display:none"><time>1日前</time></a>' + form + '</div>',
      '<div><a href="/p/OPEN123/" hidden><time>1日前</time></a>' + form + '</div>',
      '<div><form><a href="/p/OPEN123/"><time>1日前</time></a><textarea aria-label="コメントを追加…"></textarea><div role="button">投稿する</div></form></div>',
    ];
    for (const inner of cases) {
      const { ta, clicked } = mount(inner);
      const r = await postVideoComment(document, 'instagram', 'こんにちは', { sleep });
      expect(r.ok, inner).toBe(false);
      expect(ta.value, inner).toBe('');
      expect(clicked, inner).toEqual([]);
    }
  });

  it('押したあと同じ欄が空になり、住所の投稿が変わっていなければ、関連リンクが増えても送れたとする', async () => {
    const { clicked, state, root } = mount('<div><a href="/p/OPEN123/"><time>1日前</time></a>' + form + '</div>');
    state.onClick = () => {
      root.querySelector('textarea').value = '';
      root.querySelector('div').insertAdjacentHTML('beforeend', '<a href="/p/OTHER456/">関連</a>');
    };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: true });
    expect(clicked).toEqual(['こんにちは']);
  });

  it('押したあとに欄が作り直され、関連リンクが混ざったときは送れたとしない', async () => {
    const { clicked, state, root } = mount('<div><a href="/p/OPEN123/"><time>1日前</time></a>' + form + '</div>');
    state.onClick = () => {
      root.querySelector('form')?.remove();
      root.insertAdjacentHTML('beforeend', form + '<a href="/p/OTHER456/">関連</a>');
    };
    expect(await postVideoComment(document, 'instagram', 'こんにちは', { sleep })).toEqual({ ok: false, reason: 'video-send-unconfirmed' });
    expect(clicked).toEqual(['こんにちは']);
  });
});

describe('横の欄から Instagram へ送るときの別タブへの再送', () => {
  /**
   * @param {string} firstError
   */
  async function run(firstError) {
    const src = readFileSync('extension-youtube/src/background-entry.js', 'utf8').replace(/\r\n/g, '\n');
    const a = src.indexOf('async function relayToVideoCommentTab(');
    const b = src.indexOf('\n}\n', a) + 3;
    const ts = await import('typescript');
    const js = ts.default.transpileModule(src.slice(a, b), { compilerOptions: { target: ts.default.ScriptTarget.ES2020 } }).outputText;
    /** @type {number[]} */
    const sent = [];
    const url = 'https://www.instagram.com/p/OPEN123/';
    const chrome = { tabs: {
      query: async () => [{ id: 1, url, active: true }, { id: 2, url, active: false }],
      /** @param {number} id */
      sendMessage: async (id) => {
        sent.push(id);
        if (id === 1) throw new Error(firstError);
        return { ok: true };
      },
    } };
    const fn = new Function('chrome', 'videoIdentityFromUrl', 'isTtFeedUrl', 'postMessageNeverArrived', js + '; return relayToVideoCommentTab;')(
      chrome, videoIdentityFromUrl, () => false, postMessageNeverArrived);
    const res = await fn(videoIdentityFromUrl(url)?.key, 'こんにちは');
    return { res, sent };
  }

  it('届いたかもしれないのに返事が途切れたら、別のタブへ送り直さない', async () => {
    const r = await run('The message port closed before a response was received.');
    expect(r.sent).toEqual([1]);
    expect(r.res).toEqual({ ok: false, reason: 'video-send-unconfirmed' });
  });

  it('最初のタブへ届いていなければ、次のタブへ送る', async () => {
    const r = await run('Could not establish connection. Receiving end does not exist.');
    expect(r.sent).toEqual([1, 2]);
    expect(r.res).toEqual({ ok: true });
  });
});
