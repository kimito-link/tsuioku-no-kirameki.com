/**
 * LP（tsuioku-no-kirameki.com）で ?ref= を90日覚え、サポーターページへのリンクに足す。
 * アプリ側（app.）とは別オリジンなので、コードは URL で渡す。保存するのはコードと時刻だけ。
 */
import { normalizeReferralCode, resolveReferralCode, supporterHrefWithRef } from './referral-attribution.js';

function storage() {
  try { return globalThis.localStorage; } catch { return null; }
}

const urlRef = new URLSearchParams(location.search).get('ref');
const ref = resolveReferralCode(storage(), urlRef);
// 紹介リンク（?ref= 付き）で開かれた数を、紹介者のマイページ（partnership の /dashboard）に出す（2026-12-09）。
// URL に ref があるときだけ1回。CSP の connect-src を広げないよう画像の読み込みで送る（img-src は https: 可）。
// 受け口はいつも 204 で何も返さない。知らないコードは向こうで捨てられる。
const openedRef = normalizeReferralCode(urlRef);
if (openedRef) {
  try {
    new Image().src = `https://partner.reverse-re-birth-hack.com/api/referrals/open?code=${encodeURIComponent(openedRef)}&s=tsuioku`;
  } catch { /* 数えられなくてもページは止めない */ }
}
if (ref) {
  document.querySelectorAll('a[href]').forEach((anchor) => {
    const next = supporterHrefWithRef(anchor.getAttribute('href'), ref);
    if (next) anchor.setAttribute('href', next);
  });
}
