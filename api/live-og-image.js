// @ts-nocheck
/**
 * /api/live-og-image — 焼いた OGP カード画像(配信サムネ＋数字帯)の入口(v0.1.1519)。
 *
 *   GET /api/live-og-image?lv=lvNNN
 *     焼いた画像は R2 の置き場(og.tsuioku-no-kirameki.com・workers/og-image)にあるので、そこへ 302。
 *     無い配信は置き場の側が汎用カード PNG へ 302 する。不正 lv はここで汎用カードへ 302。
 *
 * ■ 2026-12-19: 以前は Upstash(Redis)に画像を base64 で置いてここで返していた。
 *   画像の読み書きで Upstash の月 10GB の通信量を使い切ったため、画像は R2 に移した。
 *   Vercel の関数は画像バイトを通さない(転送量も関数の時間も使わない)。
 *
 * @module api/live-og-image
 */

import { LIVE_ID_RE } from '../src/lib/liveRankingView.js';

/** 焼いた画像の置き場(R2)。 */
export const OG_IMAGE_BASE = 'https://og.tsuioku-no-kirameki.com';
/** 不正 lv のときに倒す先(第1段の生成物・実在)。 */
const FALLBACK_IMAGE_PATH = '/images/og-live-ranking.png';

export default async function handler(req, res) {
  res.setHeader('X-Robots-Tag', 'noindex');

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'method not allowed' });
    return;
  }

  const lv = String((req.query && req.query.lv) || '').trim().toLowerCase();
  if (!LIVE_ID_RE.test(lv)) {
    res.redirect(302, FALLBACK_IMAGE_PATH);
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  res.redirect(302, `${OG_IMAGE_BASE}/og/${lv}.jpg`);
}
