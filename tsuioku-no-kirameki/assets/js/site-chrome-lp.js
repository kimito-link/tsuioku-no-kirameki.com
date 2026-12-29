/*
  site-chrome-lp.js — 追憶のきらめき サイト共通の「ヘッダー(ロゴ＋ハンバーガー)・ドロワーメニュー・フッター」。

  ★2026-09-14: LP(index.html)に inline で書かれていたヘッダー/ドロワー/フッターの HTML と開閉 JS を
    そのままここへ移し、LP と /live/(追憶のきらめき ランキング)の両方が同じ 1 本を読む
    (web-ios-android/CLAUDE.md 基準⑤⑥: 2箇所目を書く前に 1 つ目を共有置き場へ)。
    見た目の CSS は assets/css/site-chrome-lp.css(同じく LP から切り出し)。
  ★キットの templates/web/site-chrome(汎用ヘッダー金型)は「別デザインの汎用品」なので採用しない。
    LP の銀河デザインをそのまま部品化する方が、利用者の目には「同じサイト」に見える。

  使い方(2 か所に置く。どちらも【同期的に】その場へ差し込むので、後続スクリプトから DOM が見える):
    <script src="assets/js/site-chrome-lp.js" data-part="header" data-base=""></script>   ← body 先頭付近
    <script src="assets/js/site-chrome-lp.js" data-part="footer" data-base="" data-version="0.1.1509"></script> ← main の後
  data-base: トップからの相対パス(トップと説明ページは "" / /live/ は "../")。
  data-current: いまのページ("live"・"articles"、説明ページは features / guide / report / records / story)。トップは付けない。
  data-version: フッターに出す版数(LP だけ。無ければ出さない)。★版数の正本は package.json→LP の 4 か所(verify:bump が照合)。
*/
/* global document */
(function () {
  'use strict';
  var script = document.currentScript;
  if (!script) return;
  var part = script.getAttribute('data-part') || 'header';
  var base = script.getAttribute('data-base') || '';
  var version = script.getAttribute('data-version') || '';
  var current = script.getAttribute('data-current') || '';   // 例: "live" → そのナビ項目に aria-current

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // 全ページで同じメニュー。1つ目はトップ、あとは説明ページごとのまとまり。[リンク, 文言, 種類]
  var NAV = [
    ['./#lp-sb-start', 'はじめ方', 'cta'],
    ['./#lp-sb-benefits', 'できること'],
    ['./#lp-sb-all', '全部の機能'],
    ['./#smartphone', 'スマホアプリ'],
    ['./#supporter-pricing', '料金（サポーター）'],
    ['./#lp-whats-new', 'この版で変わったこと'],
    ['features.html', '機能のくわしい説明', 'page'],
    ['features.html#supported-platforms', '対応10サービス'],
    ['features.html#venue', '会場モード'],
    ['features.html#comeview', 'コメビュ'],
    ['features.html#voice-reading', '読み上げ'],
    ['guide.html', '画面の見方と使い方', 'page'],
    ['guide.html#extension-guide', '画面の見方'],
    ['guide.html#extension-visual', '拡張の見え方'],
    ['guide.html#lp-comment-compose-guide', 'コメント送信'],
    ['guide.html#lp-voice-comment', '音声コメント'],
    ['guide.html#lp-anonymous-identicon', '匿名 Identicon'],
    ['guide.html#html-save', 'HTML保存'],
    ['guide.html#algorithm', '同接推定'],
    ['report.html', 'マーケ分析レポート', 'page'],
    ['report.html#marketing-what-you-can-do', '分析の読み方'],
    ['records.html', '記録のしくみと保存先', 'page'],
    ['records.html#trust-privacy', '保存と信頼'],
    ['records.html#record-results', '取りこぼし対策'],
    ['records.html#record-transparency', '透明性'],
    ['story.html', '作った理由', 'page'],
    ['story.html#voices', 'タイムライン'],
    ['story.html#impact', '反応の階段'],
    ['story.html#product-policy', '提供の考え方'],
    ['live/', '追憶のきらめき ランキング', 'page'],
    ['articles/', '技術記事', 'page']
  ];
  // いま開いているページの中の節へは「#節」だけにする(読み込み直さずに動き、メニューも閉じる)。
  // トップは data-base も data-current も無い。
  var here = current ? current + '.html' : base ? '' : './';
  function href(h) {
    var cut = h.indexOf('#');
    if (here && cut > 0 && h.slice(0, cut) === here) return h.slice(cut);
    return base + (base && h.indexOf('./') === 0 ? h.slice(2) : h);
  }

  function headerHtml() {
    var nav = NAV.map(function (it) {
      var cls = it[2] ? ' class="' + esc(it[2]) + '"' : '';
      var cur = it[0] === here || it[0] === current + '/' ? ' aria-current="page"' : '';
      return '          <a href="' + esc(href(it[0])) + '"' + cls + cur + '>' + esc(it[1]) + '</a>';
    }).join('\n');
    return [
      '<header class="topbar" id="site-header">',
      '      <div class="shell topbar-inner">',
      '        <a class="topbar__logo" href="' + esc(base || './') + '" aria-label="君斗りんくの追憶のきらめき トップ">',
      '          <img src="' + esc(base + '../extension/images/logo/kimito-link-color.png') + '" width="160" height="40" alt="Kimito-Link Project（キミトリンク）" loading="eager" decoding="async">',
      '        </a>',
      '        <button type="button" class="topbar__menu-btn" id="topbar-menu-btn">',
      '          <span class="topbar__menu-icon" aria-hidden="true"><span></span><span></span><span></span></span>',
      '          <span class="topbar__menu-text">メニュー</span>',
      '        </button>',
      '      </div>',
      '    </header>',
      '    <dialog class="topbar__drawer" id="topbar-drawer" aria-labelledby="topbar-drawer-title">',
      '      <h2 id="topbar-drawer-title" class="visually-hidden">サイトメニュー</h2>',
      '      <form method="dialog"><button class="topbar__drawer-close">閉じる</button></form>',
      '      <p class="topbar__drawer-hint" aria-hidden="true">サイト内リンク</p>',
      '      <nav class="topbar__nav" aria-label="主要リンク">',
      nav,
      '        </nav>',
      '      <p class="topbar__drawer-intro">',
      '        <strong>君斗りんくの追憶のきらめき</strong> — 応援が流れてしまう現実と、「なかったことにしたくない」気持ちに寄り添うページです。<strong>ニコニコ生放送・YouTube・Twitch・Kick・SHOWROOM・ふわっち・ミクチャ・TikTok LIVE・ツイキャス・ABEMA の10サービス</strong>に対応しています。見え方や仕組みは、上のリンクからたどれます。',
      '      </p>',
      '    </dialog>'
    ].join('\n');
  }

  function footerHtml() {
    return [
      '<footer class="footer-note">',
      '      <div class="shell">',
      version ? '        <div>追憶のきらめき v' + esc(version) + ' ― Kimito-Link Project</div>' : '        <div>追憶のきらめき ― Kimito-Link Project</div>',
      '        <div class="footer-note__links">' + NAV.filter(function (it) { return it[2] === 'page' && /\.html$/.test(it[0]); }).map(function (it) {
        return '<a href="' + esc(base + it[0]) + '">' + esc(it[1]) + '</a>';
      }).join(' ／ ') + ' ／ <a href="' + esc(base + 'live/') + '">追憶のきらめき ランキング</a> ／ <a href="' + esc(base + 'articles/') + '">技術記事</a> ／ <a href="https://kimitotalk.link/talent/" target="_blank" rel="noopener">キミトトーク</a> ／ <a href="https://line.me/R/ti/p/@kimitolink" target="_blank" rel="noopener">公式 LINE</a> ／ <a href="' + esc(base + 'tokushoho.html') + '">特定商取引法に基づく表記</a> ／ <a href="' + esc(base + 'privacy.html') + '">プライバシーポリシー</a></div>',
      '        <div class="footer-note__ip">',
      '          コメントを投稿者ごとの声で読み上げる仕組みは<strong>特許出願中</strong>です（特願2026-159890）。<br>',
      '          「キミトリンク」は商標登録第7069215号。',
      '        </div>',
      '      </div>',
      '    </footer>'
    ].join('\n');
  }

  function wireDrawer() {
    var btn = document.getElementById('topbar-menu-btn');
    var drawer = document.getElementById('topbar-drawer');
    if (!btn || !drawer) return;
    btn.addEventListener('click', function () {
      drawer.showModal();
      document.body.classList.add('topbar-menu-open');
    });
    drawer.addEventListener('close', function () {
      document.body.classList.remove('topbar-menu-open');
    });
    drawer.addEventListener('click', function (e) {
      var r = drawer.getBoundingClientRect();
      var outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (outside || e.target.closest('a[href^="#"]')) drawer.close();
    });
  }

  if (part === 'footer') {
    script.insertAdjacentHTML('beforebegin', footerHtml());
  } else {
    script.insertAdjacentHTML('beforebegin', headerHtml());
    wireDrawer();
  }
})();
