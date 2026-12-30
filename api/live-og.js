// @ts-nocheck
/**
 * /api/live-og — 配信ごとの OGP カード用 HTML を返す薄い I/O 係(v0.1.1517)。
 *
 *   GET /api/live-og?lv=lvNNN
 *   GET /api/live-og?streamer=<ID>   (/live/total/?streamer= のカード・2026-12-13)
 *     vercel.json の rewrite が「?lv= あり ∧ カード用クローラー UA」のときだけここへ回す。
 *     人間は従来どおり静的 /live/ を受け取る(このファイルには来ない)。
 *
 * ■ 何をするか / しないか(設計 §5)
 *   - する: 保存済みランキング(live:ranking:latest)から該当配信を引き、その配信の
 *     サムネ・配信者名・番組名で OGP カードの HTML を組み立てて返す。
 *   - しない: ニコ生へ fetch しない(クローラーの要求回数がそのままニコ生への負荷になる経路を
 *     作らない)。viewUri / token / コメント本文は一切扱わない。動的画像生成もしない。
 *
 * ■ ★常に 200 text/html を返す(設計 §5.1・§8)。
 *   Redis 障害・不在 lv・不正 lv・壊れた JSON でも 200 で汎用カード(§6 最終行)。
 *   5xx/404 を返すとクローラーはカードを出さない=「汎用」の方が「無い」より良い(AGENTS §3.6 fail-soft)。
 *
 * ■ npm 依存ゼロ(Node 標準のみ)。認証・upstash は ./live-ranking.js、純関数は ../src/lib から import。
 *
 * @module api/live-og
 */

import { upstash, STORE_KEY, TOTAL_STREAMER_KEY } from './live-ranking.js';
import { OG_IMAGE_BASE } from './live-og-image.js';
import { buildLiveOgHtml } from '../src/lib/liveOgHtml.js';
import { buildStreamerTotalOgHtml, streamerNameFromIndex } from '../src/lib/streamerTotalOgHtml.js';
import { LIVE_ID_RE } from '../src/lib/liveRankingView.js';

/**
 * 焼いた OGP 画像がこの lv にあるか(設計 §7)。★ニコ生へは fetch しない=R2 の置き場へ HEAD するだけ。
 *   無いと置き場は 302 を返す。障害・時間切れはすべて false(サムネ直へ fail-soft)。
 * @param {string} lv 正規化済み(小文字)。
 * @returns {Promise<boolean>}
 */
async function hasBakedImage(lv) {
  try {
    const r = await fetch(`${OG_IMAGE_BASE}/og/${lv}.jpg`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(1500) });
    return r.status === 200;
  } catch {
    return false;
  }
}

/**
 * 保存済み一覧から lv 一致の 1 配信を返す(見つからない・壊れている・障害はすべて null)。
 * @param {string} lv 正規化済み(小文字・LIVE_ID_RE 合格)。
 * @returns {Promise<any|null>}
 */
async function findLive(lv) {
  try {
    const raw = await upstash(['GET', STORE_KEY]);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const lives = data && Array.isArray(data.lives) ? data.lives : [];
    const hit = lives.find((l) => l && String(l.liveId).toLowerCase() === lv);
    return hit || null;
  } catch {
    // Redis 障害・壊れた JSON はすべて汎用カードへ(200 のまま)。
    return null;
  }
}

/**
 * 配信者ごとの応援者順位(/live/total/?streamer=<ID>)のカード(2026-12-13)。
 *   vercel.json の rewrite が「/live/total/ ∧ ?streamer= あり ∧ カード用クローラー UA」のときだけ回す。
 *   名前は配信者一覧(HGET index)から引くだけ。障害・不在はすべて汎用カード(200 のまま)。
 * @param {string} id
 * @param {unknown} period
 * @returns {Promise<string>}
 */
async function streamerTotalOg(id, period) {
  let name = '';
  if (/^[1-9]\d{0,17}$/.test(id)) {
    try {
      const raw = await upstash(['HGET', TOTAL_STREAMER_KEY, 'index']);
      name = streamerNameFromIndex(raw ? JSON.parse(raw) : null, id);
    } catch {
      name = '';
    }
  }
  return buildStreamerTotalOgHtml({ id, name, period });
}

export default async function handler(req, res) {
  // クローラー向け HTML が CDN 経由で人間に配られない・検索に載らないように。
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'method not allowed' });
    return;
  }

  if (req.query && req.query.streamer != null && !req.query.lv) {
    const html = await streamerTotalOg(String(req.query.streamer).trim(), req.query.period);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).end(html);
    return;
  }

  let live = null;
  try {
    const lv = String((req.query && req.query.lv) || '').trim().toLowerCase();
    if (LIVE_ID_RE.test(lv)) {
      const found = await findLive(lv);
      // 焼いた画像があるときだけ og:image を /api/live-og-image?lv= に切り替える(無ければサムネ直)。
      const bakedImage = found ? await hasBakedImage(lv) : false;
      const html = buildLiveOgHtml({ lv, live: found, bakedImage });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(200).end(html);
      return;
    }
    // lv が不正: Redis を読まずに汎用カード(live=null)。
    live = null;
  } catch {
    // どんな例外も汎用カードに倒す(5xx を出さない)。
    live = null;
  }
  const html = buildLiveOgHtml({ lv: '', live });
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.status(200).end(html);
}
