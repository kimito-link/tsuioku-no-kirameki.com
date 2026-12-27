/* 公式サイトのトップと説明ページの動き。使う要素が無いページでは、それぞれ何もしない。 */
/* global document, window, navigator, location, sessionStorage, CustomEvent, IntersectionObserver, setInterval, clearInterval, setTimeout, clearTimeout */
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var patterns = [
    /\bfbav\b/i, /\bfban\b/i, /\bfb_iab\b/i,
    /\binstagram\b/i, /\bline\//i, /\btiktok\b/i,
    /\btwitter\b/i, /\btwitterandroid\b/i,
    /\bgmail\b/i, /\bgsa\//i, /\bgoogleapp\b/i,
    /\bsnapchat\b/i, /\bslack\b/i, /\bpinterest\b/i
  ];
  var inApp = false;
  for (var i = 0; i < patterns.length; i++) {
    if (patterns[i].test(ua)) { inApp = true; break; }
  }
  if (inApp) {
    document.body.classList.add('lp-inapp-ua');
    var link = document.getElementById('lp-inapp-open');
    if (link) {
      try { link.href = location.href; } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
    }
  }
})();

(function () {
  'use strict';
  var FADE_MS = 1400;
  var FADE_STEPS = 18;
  // 曲ファイル実測は約 -13.4 LUFS / ピーク -1.2 dBTP。0.72 だと体感が大きく、
  // 0.4（約 -5 dB）で聞き取れるまま控えめにする（実行時の実効は約 -21 LUFS）。
  var BGM_MAX_VOLUME = 0.4;
  var el = document.getElementById('lp-bgm');
  var btn = document.getElementById('lp-bgm-toggle');
  if (!el || !btn) return;

  if (document.querySelector('.lp-dawn-arc, .lp-sb')) {
    btn.setAttribute('data-theme-dark', '');
  }

  var unlocked = false;
  var soundEnabled = false;
  var codaSoundOnly = false;
  var pausedByVisibility = false;

  function setSoundEnabled(next) {
    next = Boolean(next);
    if (soundEnabled === next) return;
    soundEnabled = next;
    document.dispatchEvent(new CustomEvent('lp-audio-state', { detail: { enabled: soundEnabled } }));
  }

  function applySoundEnabled(next) {
    if (!next) pausedByVisibility = false;
    setSoundEnabled(next);
    sync();
  }

  function sync() {
    btn.textContent = soundEnabled ? '\u266A' : '\u266B';
    btn.setAttribute('aria-label', soundEnabled ? '音を停止' : '音を再生');
    if (soundEnabled) {
      btn.setAttribute('data-bgm-playing', '');
    } else {
      btn.removeAttribute('data-bgm-playing');
    }
  }

  function fadeIn(target, done) {
    var step = 0;
    var iv = FADE_MS / FADE_STEPS;
    try { el.volume = 0; el.muted = false; } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
    var t = setInterval(function () {
      step++;
      try { el.volume = Math.min(target, (step / FADE_STEPS) * target); } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
      if (step >= FADE_STEPS) {
        clearInterval(t);
        try { el.volume = target; } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
        if (done) done();
      }
    }, iv);
  }

  function fadeOut(done) {
    var step = 0;
    var iv = FADE_MS / FADE_STEPS;
    var startVol = Math.max(Number(el.volume) || 0, 0);
    var t = setInterval(function () {
      step++;
      try { el.volume = Math.max(0, startVol * (1 - (step / FADE_STEPS))); } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
      if (step >= FADE_STEPS) {
        clearInterval(t);
        try {
          el.volume = 0;
          el.pause();
        } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
        if (done) done();
      }
    }, iv);
  }

  function playWithFade(done) {
    if (codaSoundOnly) {
      try {
        el.pause();
        el.volume = 0;
      } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
      sync();
      if (done) done(true);
      return;
    }
    try { el.muted = false; el.volume = 0; } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
    try {
      var p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(function () { fadeIn(BGM_MAX_VOLUME, function () { sync(); if (done) done(true); }); })
          .catch(function () { sync(); if (done) done(false); });
      } else if (!el.paused) {
        fadeIn(BGM_MAX_VOLUME, function () { sync(); if (done) done(true); });
      } else {
        if (done) done(false);
      }
    } catch { sync(); if (done) done(false); }
  }

  function unlock() {
    if (unlocked) return;
    unlocked = true;
    removeListeners();
    applySoundEnabled(true);
    if (codaSoundOnly) {
      try {
        el.pause();
        el.volume = 0;
      } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
      return;
    }
    playWithFade(function (ok) { if (!ok) unlocked = false; });
  }

  // 音ボタンを押したときは、ボタン側の処理に任せる(ここでも鳴らすと、直後のクリックで止まってしまう)。
  function onGesture(ev) { if (!btn.contains(ev.target)) unlock(); }
  function addListeners() {
    document.addEventListener('pointerdown', onGesture, true);
    document.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    document.addEventListener('click', onGesture, true);
    document.addEventListener('keydown', onGesture, true);
  }
  function removeListeners() {
    document.removeEventListener('pointerdown', onGesture, true);
    document.removeEventListener('touchstart', onGesture, true);
    document.removeEventListener('click', onGesture, true);
    document.removeEventListener('keydown', onGesture, true);
  }

  // 止めた人が別のページへ移っても、また勝手に鳴らさない(このタブを閉じるまで)。
  function rememberStopped(stopped) {
    try { sessionStorage.setItem('lp-bgm-stopped', stopped ? '1' : ''); } catch { /* 保存できない設定なら覚えない */ }
  }
  function wasStopped() {
    try { return sessionStorage.getItem('lp-bgm-stopped') === '1'; } catch { return false; }
  }

  btn.addEventListener('click', function (ev) {
    ev.stopPropagation();
    unlocked = true;
    removeListeners();
    rememberStopped(soundEnabled);
    if (soundEnabled) {
      applySoundEnabled(false);
      try { el.pause(); } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
    } else {
      applySoundEnabled(true);
      playWithFade();
    }
  });

  document.addEventListener('lp-coda-sound', function (ev) {
    codaSoundOnly = Boolean(ev.detail && ev.detail.enabled);
    if (!soundEnabled) {
      try {
        el.pause();
        el.volume = 0;
      } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
      return;
    }
    if (codaSoundOnly) {
      pausedByVisibility = false;
      if (!el.paused || el.volume > 0) {
        fadeOut(function () { sync(); });
      }
      return;
    }
    playWithFade();
  });

  var scrollTimer;
  window.addEventListener('scroll', function () {
    btn.style.opacity = '.35';
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () { btn.style.opacity = ''; }, 700);
  }, { passive: true });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (!soundEnabled || codaSoundOnly) return;
      try {
        if (el.paused && (Number(el.volume) || 0) < 0.01) return;
      } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
      pausedByVisibility = true;
      fadeOut(function () { sync(); });
      return;
    }
    if (!pausedByVisibility) return;
    pausedByVisibility = false;
    if (!soundEnabled || codaSoundOnly) return;
    playWithFade();
  });

  sync();
  if (!wasStopped()) addListeners();
})();

(function () {
  'use strict';
  var host = document.querySelector('.lp-coda');
  if (!host) return;
  function refresh(inView) {
    host.classList.toggle('lp-coda--active', inView);
    document.dispatchEvent(new CustomEvent('lp-coda-sound', { detail: { enabled: false } }));
  }
  var io = new IntersectionObserver(function (entries) {
    var inView = false;
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].target === host) {
        inView = entries[i].isIntersecting && entries[i].intersectionRatio > 0.22;
      }
    }
    refresh(inView);
  }, { threshold: [0, 0.22, 0.45] });
  io.observe(host);
})();

(function () {
  var els = document.querySelectorAll('.fade');
  if (!els.length) return;
  var io = new IntersectionObserver(function (entries) {
    for (var j = 0; j < entries.length; j++) {
      if (entries[j].isIntersecting) {
        entries[j].target.classList.add('is-visible');
        io.unobserve(entries[j].target);
      }
    }
  }, { rootMargin: '300px 0px 0px 0px', threshold: 0 });
  for (var k = 0; k < els.length; k++) io.observe(els[k]);
  var sweepTimer;
  window.addEventListener('scroll', function () {
    clearTimeout(sweepTimer);
    sweepTimer = setTimeout(function () {
      var vh = window.innerHeight || 800;
      for (var s = 0; s < els.length; s++) {
        if (els[s].classList.contains('is-visible')) continue;
        var r = els[s].getBoundingClientRect();
        if (r.top < vh + 300) { els[s].classList.add('is-visible'); io.unobserve(els[s]); }
      }
    }, 120);
  }, { passive: true });
})();

(function () {
  'use strict';
  var rows = document.querySelectorAll('.yukkuri-thread .y-row');
  if (!rows.length) return;

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    row.classList.add('lp-pop-row');
    row.style.setProperty('--pop-delay', String((i % 3) * 80) + 'ms');
    row.style.setProperty('--float-duration', String(4 + (i % 3) * 0.4) + 's');
    row.style.setProperty('--float-delay', String((i % 4) * 0.18) + 's');
    row.style.setProperty('--bubble-float-duration', String(5.2 + (i % 3) * 0.35) + 's');
    row.style.setProperty('--bubble-float-delay', String(0.15 + (i % 3) * 0.07) + 's');
  }

  var io = new IntersectionObserver(
    function (entries) {
      for (var k = 0; k < entries.length; k++) {
        if (entries[k].isIntersecting) {
          entries[k].target.classList.add('is-pop-visible');
          io.unobserve(entries[k].target);
        }
      }
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.22 }
  );
  for (var m = 0; m < rows.length; m++) io.observe(rows[m]);
})();

(function () {
  'use strict';
  var host = document.querySelector('.lp-worldview__logo-band--bottom');
  if (!host) return;
  function activate() {
    host.classList.add('lp-cc-sakura--active');
  }
  function isAlreadyInView() {
    var r = host.getBoundingClientRect();
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    return r.bottom > 0 && r.top < vh;
  }
  if (isAlreadyInView()) {
    activate();
    return;
  }
  var io = new IntersectionObserver(
    function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          activate();
          io.unobserve(host);
        }
      }
    },
    { rootMargin: '80px 0px 40px 0px', threshold: 0 }
  );
  io.observe(host);
})();

// 会場デモ動画の「声を聞く」トグル。autoplay はミュート必須なので、クリックで音声を有効化。
// 同時に LP の BGM が鳴っていれば一時停止して音が重ならないようにする。
(function () {
  var video = document.getElementById('venue-demo-video');
  var btn = document.getElementById('venue-demo-sound');
  if (!video || !btn) return;
  var label = btn.querySelector('.venue-demo__sound-label');
  function setOn(on) {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.firstChild.textContent = on ? '🔊 ' : '🔈 ';
    if (label) label.textContent = on ? '声オン' : '声を聞く';
    btn.setAttribute('aria-label', on ? '読み上げの声をミュート' : '読み上げの声を聞く（音声オン）');
  }
  btn.addEventListener('click', function () {
    var turningOn = video.muted;
    if (turningOn) {
      // BGM が鳴っていたら止める（音の重なり防止）
      try {
        var bgm = document.getElementById('lp-bgm');
        if (bgm && !bgm.paused) bgm.pause();
      } catch { /* 音や場所を変えられない環境では、そのまま続ける */ }
      video.muted = false;
      video.currentTime = 0;
      var p = video.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } else {
      video.muted = true;
    }
    setOn(turningOn);
  });
  // 動画外をクリック等で勝手にミュートが戻った場合に表示を同期
  video.addEventListener('volumechange', function () {
    setOn(!video.muted);
  });
})();

// 対応10サービスタブ切り替え（#supported-platforms）
(function () {
  var host = document.getElementById('supported-platforms');
  if (!host) return;
  var tabs = host.querySelectorAll('[data-pf-tab]');
  var panels = host.querySelectorAll('[role="tabpanel"]');
  function activate(id) {
    for (var i = 0; i < tabs.length; i += 1) {
      var t = tabs[i];
      var on = t.getAttribute('data-pf-tab') === id;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    for (var j = 0; j < panels.length; j += 1) {
      var p = panels[j];
      p.hidden = p.id !== 'pf-panel-' + id;
    }
  }
  for (var k = 0; k < tabs.length; k += 1) {
    tabs[k].addEventListener('click', function () {
      var id = this.getAttribute('data-pf-tab');
      if (id) activate(id);
    });
  }
  // 「#pf-panel-youtube」のリンクで来たら、隠れているそのサービスの欄を開いてから送る。
  function openFromHash() {
    var id = location.hash.replace(/^#pf-panel-/, '');
    var panel = document.getElementById('pf-panel-' + id);
    if (!panel || !host.contains(panel)) return;
    activate(id);
    panel.scrollIntoView();
  }
  openFromHash();
  window.addEventListener('hashchange', openFromHash);
})();
