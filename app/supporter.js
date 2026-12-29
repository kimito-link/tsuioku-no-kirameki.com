// 追憶のきらめき サポーター(v0.1.1893・課金 第1段)。素の JS(ビルドなし)。受け口は /api/billing。
//   価格の表示は SUPPORTER_PRICES だけを直す(Stripe の価格と必ずそろえる)。
//   紹介コードはブラウザに90日だけ覚え、Checkout の Subscription metadata に載せる。
import { normalizeReferralCode, rememberReferralCode, resolveReferralCode } from './referral-attribution.js';
import { formatPriceLabel, formatTrialBillingNotice } from './supporter-pricing.js';

(function () {
  'use strict';
  /** 表示文言。金額そのものは supporter-pricing.js の SUPPORTER_PRICE_YEN（Stripe と同じ値）。 */
  const SUPPORTER_PRICES = { yearly: formatPriceLabel('yearly'), monthly: formatPriceLabel('monthly') };
  const API = '/api/billing';

  function $(id) { return document.getElementById(id); }
  function show(el, text) { if (!el) return; el.textContent = text; el.hidden = !text; }
  function storage() {
    try { return globalThis.localStorage; } catch { return null; }
  }
  function post(action, body, code) {
    const headers = { 'Content-Type': 'application/json' };
    if (code) headers['x-supporter-code'] = code;
    return fetch(API + '?action=' + action, { method: 'POST', headers: headers, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.httpStatus = r.status; return j; }); });
  }
  /** 押してから次の画面が出るまでの間、二度押しを防ぎ「進んでいる」ことを見せる。 */
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) {
      if (!btn.dataset.label) btn.dataset.label = btn.innerHTML;
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      if (label) btn.textContent = label;
    } else {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
    }
  }
  // ブラウザの「戻る」で Stripe から帰ったとき、ページが押した直後の状態のまま戻ることがある(bfcache)。
  globalThis.addEventListener('pageshow', function (ev) {
    if (!ev.persisted) return;
    Array.prototype.forEach.call(document.querySelectorAll('[aria-busy="true"]'), function (b) { busy(b, false); });
  });
  function errorText(j) {
    if (j && j.error === 'billing_not_configured') return 'ただいま準備中です。もう少しお待ちください。';
    if (j && j.error === 'unknown_code') return 'コードが見つかりませんでした。';
    if (j && j.error === 'not_supporter') return 'このお支払いは追憶のきらめき サポーターのものではないようです。';
    if (j && j.error === 'reset_too_soon') {
      const d = j.nextAtMs ? new Date(j.nextAtMs) : null;
      return 'PC を移せるのは30日に1回です。' + (d ? '次に移せるのは ' + (d.getMonth() + 1) + '月' + d.getDate() + '日 からです。' : '');
    }
    return '通信に失敗しました。時間をおいてもう一度お試しください。';
  }

  $('priceYearly').textContent = SUPPORTER_PRICES.yearly;
  $('priceMonthly').textContent = SUPPORTER_PRICES.monthly;
  if ($('trialNote')) {
    $('trialNote').textContent = formatTrialBillingNotice({ nowMs: Date.now() });
  }

  const params = new URLSearchParams(location.search);
  // Stripe の画面から「戻る」で帰ってきたとき(cancel_url)。何も請求されていないことを先に伝える。
  if (params.get('canceled') === '1') {
    show($('joinInfo'), 'お申し込みは途中でやめました。料金はかかっていません。いつでもここから申し込めます。');
  }
  const remembered = resolveReferralCode(storage(), params.get('ref'));
  if (remembered && $('refCode')) $('refCode').value = remembered;

  // ギフトパス: 「2か月目無料」はサーバーが Stripe のクーポンを確かめて gift を返したときだけ出す
  //   （出したのに割引なしの決済画面になるのを防ぐ・2026-11-30）。確かめられないときは何も言わない。
  let giftSeq = 0;
  function refreshGiftNote() {
    const seq = ++giftSeq;
    show($('giftNote'), '');
    const raw = ($('refCode') && $('refCode').value || '').trim();
    const code = raw ? normalizeReferralCode(raw) : null;
    if (!code) return;
    post('offer', { ref: code }).then(function (j) {
      if (seq !== giftSeq) return;
      if (j && j.gift === 'second_month_free') {
        show($('giftNote'), 'この紹介コードで月額プランに申し込むと、最初の1か月分（980円）のお支払いのあと、2か月目が無料になります（紹介してくれた人からのギフトです・お一人さま1回まで。以前に使った方は、2か月目も980円です）。年額プランの料金は変わりません。');
      }
    }, function () { /* 確かめられないときは無料と言わない */ });
  }
  refreshGiftNote();
  if ($('refCode')) {
    let giftTimer = 0;
    $('refCode').addEventListener('input', function () {
      clearTimeout(giftTimer);
      giftTimer = setTimeout(refreshGiftNote, 400);
    });
  }

  function referralForCheckout() {
    const raw = ($('refCode') && $('refCode').value || '').trim();
    if (!raw) return { ref: undefined };
    const code = normalizeReferralCode(raw);
    if (!code) return { error: '紹介コードは英数字とハイフンで32文字までです。空欄でも申し込めます。' };
    rememberReferralCode(storage(), code);
    return { ref: code };
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-plan]'), function (btn) {
    btn.addEventListener('click', function () {
      show($('joinErr'), '');
      const ref = referralForCheckout();
      if (ref.error) { show($('joinErr'), ref.error); return; }
      const body = { plan: btn.getAttribute('data-plan') };
      if (ref.ref) body.ref = ref.ref;
      busy(btn, true, 'Stripe の画面を開いています…');
      post('checkout', body).then(function (j) {
        if (j && j.url && /^https:\/\/checkout\.stripe\.com\//.test(j.url)) { location.href = j.url; return; }
        busy(btn, false);
        show($('joinErr'), errorText(j));
      }, function () { busy(btn, false); show($('joinErr'), errorText(null)); });
    });
  });

  const sessionId = params.get('session_id');
  /** 支払い後に発行されたコード。画面の文字(確認中・エラー文)ではなくこれだけをコピーする。 */
  let issuedCode = '';
  if (sessionId) {
    $('joinView').hidden = true;
    $('doneView').hidden = false;
    $('code').textContent = '確認しています…';
    post('claim', { sessionId: sessionId }).then(function (j) {
      if (j && j.code) {
        issuedCode = String(j.code);
        $('code').textContent = j.code;
        $('portalCode').value = j.code;
        $('moveCode').value = j.code;
        if (j.giftHold) {
          // ★2回目のギフトパス(同じカード・メール): 追加の請求はしない。使えるのは最初の有料の支払いから。
          const d = Number(j.startsAtMs) > 0 ? new Date(Number(j.startsAtMs)) : null;
          const when = d ? (d.getMonth() + 1) + '月' + d.getDate() + '日ごろの' : '次の';
          show($('giftHoldNote'), '初月無料のギフトは以前に使われているため、サポーターは' + when + 'お支払いから使えるようになります（それまでの請求はありません）。不要なときは下の「契約の画面を開く」から解約すれば、料金はかかりません。');
        }
      } else if (j && j.error === 'code_already_issued') {
        $('code').textContent = 'コードをこのページで表示できるのは、お支払いから24時間です。控えたコードをお使いください。分からなくなったときはお問い合わせください。';
      } else {
        $('code').textContent = '支払いの確認ができませんでした。数分たってからこのページを読み込み直してください。';
      }
    }, function () { $('code').textContent = errorText(null); });
  }

  // コードのコピー: 写せなかったときも「コピーしました」のまま黙らない。確認中・エラーの文言はコードではないので写さない。
  $('copyBtn').addEventListener('click', function () {
    const btn = $('copyBtn');
    function done(text) { btn.textContent = text; setTimeout(function () { btn.textContent = 'コードをコピー'; }, 2500); }
    if (!issuedCode) { done('まだコードがありません'); return; }
    function fallback() {
      let ok = false;
      try {
        const ta = document.createElement('textarea');
        ta.value = issuedCode;
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch { ok = false; }
      if (!ok) { try { globalThis.getSelection().selectAllChildren($('code')); } catch { /* 選べなければ表示だけ */ } }
      done(ok ? 'コピーしました' : 'コピーできませんでした。コードを選んだので手で写してください');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(issuedCode).then(function () { done('コピーしました'); }, fallback);
    } else {
      fallback();
    }
  });

  $('portalBtn').addEventListener('click', function () {
    show($('portalErr'), '');
    const code = ($('portalCode').value || '').trim();
    if (!code) { show($('portalErr'), 'サポーターのコードを入れてください（支払いのあとの画面に出たコードです）。'); return; }
    const btn = $('portalBtn');
    busy(btn, true, '開いています…');
    post('portal', {}, code).then(function (j) {
      if (j && j.url && /^https:\/\/billing\.stripe\.com\//.test(j.url)) { location.href = j.url; return; }
      busy(btn, false);
      show($('portalErr'), errorText(j));
    }, function () { busy(btn, false); show($('portalErr'), errorText(null)); });
  });
  $('moveBtn').addEventListener('click', function () {
    show($('moveMsg'), '');
    const code = ($('moveCode').value || '').trim();
    if (!code) { show($('moveMsg'), 'サポーターのコードを入れてください。'); return; }
    const btn = $('moveBtn');
    busy(btn, true, '準備しています…');
    post('devices_reset', {}, code).then(function (j) {
      busy(btn, false);
      show($('moveMsg'), j && j.ok ? '移す準備ができました。新しい PC の拡張でマーケ HTML を開き、コードを貼り付けてください。' : errorText(j));
    }, function () { busy(btn, false); show($('moveMsg'), errorText(null)); });
  });
})();
