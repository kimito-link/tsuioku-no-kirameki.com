/* global atob, fetch, TextDecoder, TextEncoder, crypto, URL, Response, Headers -- Cloudflare Workers の実行環境にある */
/**
 * og-image Worker — 配信ごとの OGP カード画像を R2 に置き、配る(2026-12-19)。
 *
 *   GET  /og/lvNNN.jpg  … R2 から返す。無ければ汎用カード(app の PNG)へ 302。
 *   HEAD /og/lvNNN.jpg  … 有無と ETag(md5)だけ返す。焼く側が「同じ画像なら送らない」に使う。
 *   PUT  /og/lvNNN.jpg  … 焼いた JPEG を置く。GitHub Actions の OIDC トークンだけ受け付ける
 *                        (このリポの master の実行だけ。共有の鍵を持たないので漏れる鍵が無い)。
 *
 * なぜ R2 か: 以前は Upstash(Redis)に画像を base64 で置き、月 10GB の通信量を使い切った。
 * 画像は画像の置き場へ、Redis は小さな数字だけにする。30 日たった画像は R2 の lifecycle で消す。
 * 設定の控えは同じフォルダの wrangler.toml。
 */

const REPO = 'kimito-link/tsuioku-no-kirameki.com';
const REF = 'refs/heads/master';
const ISSUER = 'https://token.actions.githubusercontent.com';
const AUDIENCE = 'tsuioku-og';
const FALLBACK = 'https://app.tsuioku-no-kirameki.com/images/og-live-ranking.png';
const KEY_RE = /^\/og\/(lv\d{6,15})\.jpg$/;
const MAX_BYTES = 1024 * 1024;

let jwksCache = { at: 0, keys: [] };

function b64urlBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function jwks(force) {
  if (!force && Date.now() - jwksCache.at < 3600_000 && jwksCache.keys.length) return jwksCache.keys;
  const r = await fetch(ISSUER + '/.well-known/jwks');
  if (!r.ok) throw new Error('jwks ' + r.status);
  jwksCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  return jwksCache.keys;
}

/** GitHub Actions の OIDC トークンを確かめる。通れば true。 */
async function verifyOidc(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return false;
  let header, claims;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlBytes(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(b64urlBytes(parts[1])));
  } catch {
    return false;
  }
  if (header.alg !== 'RS256') return false;
  let jwk = (await jwks(false)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await jwks(true)).find((k) => k.kid === header.kid);
  if (!jwk) return false;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) return false;
  const now = Math.floor(Date.now() / 1000);
  return claims.iss === ISSUER && claims.aud === AUDIENCE && claims.repository === REPO && claims.ref === REF &&
    typeof claims.exp === 'number' && claims.exp > now && (claims.nbf || 0) <= now + 60;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = KEY_RE.exec(url.pathname);
    if (!m) return new Response('not found', { status: 404 });
    const key = m[1] + '.jpg';

    if (request.method === 'GET' || request.method === 'HEAD') {
      const obj = request.method === 'GET' ? await env.OG.get(key) : await env.OG.head(key);
      if (!obj) return Response.redirect(FALLBACK, 302);
      const headers = new Headers({
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
        'ETag': obj.httpEtag,
        'X-Robots-Tag': 'noindex'
      });
      return new Response(request.method === 'GET' ? obj.body : null, { headers });
    }

    if (request.method === 'PUT') {
      const auth = request.headers.get('authorization') || '';
      if (!auth.startsWith('Bearer ') || !(await verifyOidc(auth.slice(7)))) {
        return new Response('unauthorized', { status: 401 });
      }
      const buf = new Uint8Array(await request.arrayBuffer());
      if (buf.length < 4 || buf.length > MAX_BYTES || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
        return new Response('not a jpeg', { status: 400 });
      }
      const put = await env.OG.put(key, buf, { httpMetadata: { contentType: 'image/jpeg' } });
      return Response.json({ ok: true, key, etag: put.etag });
    }

    return new Response('method not allowed', { status: 405 });
  }
};
