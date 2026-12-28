/**
 * 【層】L0 判定層(純粋関数・送り方は deps で注入)
 * 【この箱に入るもの】会場に出す小さい代わりの顔(横の欄と同じ絵)を、まとめて裏方に頼んで覚えておく窓口
 * 【この箱に入らないもの】描き方(avatarFaceRender.js)・どの顔を選ぶか(avatarPartsComposer.js の selectAvatarParts)
 * 【書けるstorageキー】なし
 * 【正本宣言】小さい代わりの顔の大きさ・形式・頼み方はこのファイルのみ
 *
 * 横の欄の顔は1枚約30KBの PNG で、500人が並ぶ会場には重い。会場用は 96px の WebP(約6KB)にする。
 * 軽い SVG の顔は1枚ごとに小さな文書を組み立てるので、500人ぶんを初めて出すときはこの絵のほうが早い(2026-12-24 実測)。
 */

export const SMALL_FACE_MSG = 'NLS_SMALL_FACES';
export const SMALL_FACE_SIZE = 96;
export const SMALL_FACE_TYPE = 'image/webp';
/** 1回に頼む人数。返事の大きさを約250KBに抑える */
export const SMALL_FACE_BATCH = 40;
const REMEMBER_MAX = 2000;

/** 本人のアイコンではなく、こちらで描いた顔か。 @param {unknown} src */
export function isDrawnFaceSrc(src) {
  return /^data:image\/(?:svg\+xml|webp|png)/.test(String(src || ''));
}

/**
 * @param {{ send: (msg: { type: string, keys: string[] }) => Promise<any>, later?: (cb: () => void) => void }} deps
 */
export function createSmallFaceClient({ send, later = (cb) => { setTimeout(cb, 30); } }) {
  /** @type {Map<string, string>} */
  const known = new Map();
  /** @type {Map<string, Array<(url: string) => void>>} */
  const waiting = new Map();
  /** 先に描く人(応援者トップ)。席が数百人待っていても後ろに並ばせない @type {Set<string>} */
  const first = new Set();
  let running = false;

  const pump = async () => {
    while (waiting.size) {
      const keys = [...new Set([...first, ...waiting.keys()])].slice(0, SMALL_FACE_BATCH);
      for (const key of keys) first.delete(key);
      /** @type {Record<string, string>} */
      let faces = {};
      try {
        faces = (await send({ type: SMALL_FACE_MSG, keys }))?.faces || {};
      } catch { /* 裏方が答えないときは、呼び手が軽い絵を出す */ }
      for (const key of keys) {
        const url = String(faces[key] || '');
        if (url) known.set(key, url);
        const done = waiting.get(key) || [];
        waiting.delete(key);
        for (const cb of done) cb(url);
      }
      for (const key of known.keys()) {
        if (known.size <= REMEMBER_MAX) break;
        known.delete(key);
      }
    }
    running = false;
  };

  const client = {
    /** もう描いてある顔。無ければ ''。 @param {string} key */
    get: (key) => known.get(key) || '',
    /** @param {string} key @param {boolean} [urgent] 待っている人より先に描く @returns {Promise<string>} 描けなければ '' */
    request(key, urgent = false) {
      const hit = known.get(key);
      if (hit) return Promise.resolve(hit);
      return new Promise((resolve) => {
        if (urgent) first.add(key);
        const list = waiting.get(key);
        if (list) list.push(resolve);
        else waiting.set(key, [resolve]);
        if (running) return;
        running = true;
        later(() => { void pump(); });
      });
    },
    /**
     * 代わりの顔を img に出す。描けたらその絵、描けなければ fallback。
     * @param {HTMLImageElement} img
     * @param {string} key
     * @param {() => void} fallback
     * @param {boolean} [urgent]
     */
    paint(img, key, fallback, urgent = false) {
      const hit = known.get(key);
      if (hit) { img.src = hit; return; }
      void client.request(key, urgent).then((url) => {
        if (img.hasAttribute('src')) return; // 待つ間に本人のアイコンが入った
        if (url) img.src = url;
        else fallback();
      });
    }
  };
  return client;
}

/**
 * 裏方の側。同じ顔(髪・目・口・色の組)は使い回す。
 * @param {{ select: (key: string) => any, render: (parts: any) => Promise<string> }} deps
 */
export function createSmallFacePainter({ select, render }) {
  /** @type {Map<string, Promise<string>>} */
  const drawn = new Map();
  return async (/** @type {unknown} */ keys) => {
    /** @type {Record<string, string>} */
    const faces = {};
    const list = (Array.isArray(keys) ? keys : []).slice(0, SMALL_FACE_BATCH).filter((k) => typeof k === 'string' && k);
    await Promise.all(list.map(async (key) => {
      const parts = select(key);
      if (!parts) return;
      const id = JSON.stringify(parts);
      let job = drawn.get(id);
      if (!job) {
        job = render(parts);
        drawn.set(id, job);
        job.catch(() => drawn.delete(id));
        if (drawn.size > REMEMBER_MAX) drawn.delete(/** @type {string} */ (drawn.keys().next().value));
      }
      faces[key] = await job.catch(() => '');
    }));
    return faces;
  };
}

/**
 * 書き出すレポートの、アイコンの無い人の顔(img の src に入った SVG)を同じ人の小さい絵に替える。描けなかった人はそのまま。
 * 本人のアイコンが読めないときの控え(背景に重ねた SVG)は触らない。横の欄もその人には SVG を出す。
 * @param {string} html
 * @param {Map<string, string>} keyByUrl SVG の data URL → 人の鍵
 * @param {(key: string) => Promise<string>} request
 */
export async function swapFacesInHtml(html, keyByUrl, request) {
  const re = /(?<= src=")data:image\/svg\+xml[^"]+(?=")/g;
  /** @type {Map<string, string>} */
  const faces = new Map();
  await Promise.all([...new Set(html.match(re) || [])].map(async (url) => {
    const key = keyByUrl.get(url);
    const face = key ? await request(key) : '';
    if (face) faces.set(url, face);
  }));
  return faces.size ? html.replace(re, (url) => faces.get(url) || url) : html;
}
