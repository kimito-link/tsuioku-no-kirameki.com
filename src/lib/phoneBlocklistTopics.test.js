/**
 * 🚩 スマホで隠した人の「質問」「弾幕」の一文が、会場・数字の箱の「話題・質問」に残っていた(PR #2080 で見つけた)。
 *   PC が記録から作る話題(laneMirror.atmosphere.topics)の質問・弾幕には、書いた人が載っていなかったので、
 *   スマホの applyPhoneBlocklist が抜けなかった。
 *   通り道は本物で組む: PC の帯と話題(liveAtmosphereSnapshotFrom)→ レーンの鏡(buildLaneMirrorSnapshot)
 *   → サーバーの保存(stripDeviceBody・JSON で保存して返す)→ スマホの applyPhoneBlocklist → 会場の描画(paintTopicsHost)。
 */
import { describe, expect, it } from 'vitest';
import './commentTopics.js'; // 話題の計算を帯へつなぐ(PC の横の欄と同じ登録)
import { liveAtmosphereSnapshotFrom } from './atmosphereBalance.js';
import { paintTopicsHost } from './atmosphereBalanceRender.js';
import { buildLaneMirrorSnapshot } from './laneMirror.js';
import { stripDeviceBody } from './deviceAuth.js';
import { applyPhoneBlocklist } from './phoneBlocklist.js';

const LIVE = 'lv9001';
const HIDDEN = '12345';
const HIDDEN_QUESTION = '明日の配信は何時からですか？';
const KEEP_QUESTION = 'BGMの曲名は何ですか？';
const HIDDEN_DANMAKU = 'うちの猫も見てます';
const KEEP_DANMAKU = 'おかえりなさい';

/** PC の記録の行(古→新)。 */
function pcRows() {
  /** @type {any[]} */
  const rows = [];
  const add = (/** @type {string} */ userId, /** @type {string} */ text) => {
    const no = rows.length + 1;
    rows.push({ commentNo: String(no), userId, nickname: `名前${userId}`, text, liveId: LIVE });
  };
  add(HIDDEN, HIDDEN_DANMAKU); // 弾幕の一文は、最初に書いた人(隠す人)の本文がそのまま出る
  add('201', HIDDEN_DANMAKU);
  add('202', HIDDEN_DANMAKU);
  add('203', HIDDEN_DANMAKU);
  add('301', KEEP_DANMAKU);
  add('302', KEEP_DANMAKU);
  add('303', KEEP_DANMAKU);
  add('401', '今日も楽しい');
  add('402', 'ギター上手い');
  add(HIDDEN, HIDDEN_QUESTION);
  add('501', KEEP_QUESTION);
  return rows;
}

/** スマホが /api/status から受け取るまとめ(PC の送信 → サーバーの保存 → 読み出し)。 */
function phoneBlobFromPc() {
  const atmosphere = liveAtmosphereSnapshotFrom({ liveId: LIVE, storageRowsForCurrentLive: pcRows() }, LIVE);
  const laneMirror = buildLaneMirrorSnapshot({ liveId: LIVE, buckets: { link: [], konta: [], tanu: [], gift: [], ad: [] } }, { cap: 4, atmosphere });
  const body = { v: 'token', generatedAt: '2026-12-25T00:00:00.000Z', laneMirror };
  return JSON.parse(JSON.stringify(stripDeviceBody(body)));
}

/** 会場の数字の箱に描かれる HTML(app/live-view-venue.js の paintAtmosphere と同じ paintTopicsHost)。 @param {any} blob */
function paintedTopics(blob) {
  /** @type {Record<string, string>} */
  const attrs = {};
  const host = {
    innerHTML: '',
    getAttribute: (/** @type {string} */ k) => (k in attrs ? attrs[k] : null),
    setAttribute: (/** @type {string} */ k, /** @type {string} */ v) => { attrs[k] = String(v); },
  };
  paintTopicsHost(/** @type {any} */ (host), blob.laneMirror);
  return host.innerHTML;
}

describe('🚩 隠した人の質問・弾幕の一文は、スマホの「話題・質問」に出ない', () => {
  it('前提: 隠す人がいなければ、PC から届いた質問と弾幕がそのまま出る', () => {
    const html = paintedTopics(applyPhoneBlocklist(phoneBlobFromPc(), []));
    expect(html).toContain(HIDDEN_QUESTION);
    expect(html).toContain(KEEP_QUESTION);
    expect(html).toContain(HIDDEN_DANMAKU);
    expect(html).toContain(KEEP_DANMAKU);
  });

  it('隠した人の質問と、隠した人が書いた弾幕は出ない。ほかの人の質問・弾幕は残る', () => {
    const html = paintedTopics(applyPhoneBlocklist(phoneBlobFromPc(), [HIDDEN]));
    expect(html).not.toContain(HIDDEN_QUESTION);
    expect(html).not.toContain(HIDDEN_DANMAKU);
    expect(html).toContain(KEEP_QUESTION);
    expect(html).toContain(KEEP_DANMAKU);
  });

  it('隠したあとは署名が変わり、同じまとめが届いても描き直す(古い一文が残らない)', () => {
    const blob = phoneBlobFromPc();
    const before = applyPhoneBlocklist(blob, []).laneMirror.atmosphere.topics.sig;
    const after = applyPhoneBlocklist(blob, [HIDDEN]).laneMirror.atmosphere.topics.sig;
    expect(after).not.toBe(before);
  });

  it('PC の記録・届いたまとめは書き換えない', () => {
    const blob = phoneBlobFromPc();
    const copy = JSON.stringify(blob);
    applyPhoneBlocklist(blob, [HIDDEN]);
    expect(JSON.stringify(blob)).toBe(copy);
  });
});

describe('書いた人の載せ方(鏡を重くしない・一文が出る人は必ず載る)', () => {
  it('60人の弾幕でも載せる人は上限まで。最初に書いた人(一文がそのまま出る人)が先頭', async () => {
    const { COMMENT_TOPIC_AUTHORS_MAX, extractCommentTopics, serializeCommentTopics } = await import('./commentTopics.js');
    const rows = [{ userId: HIDDEN, name: 'x', text: 'みんなでがんばろう' }];
    for (let i = 0; i < 59; i += 1) rows.push({ userId: `u${i}`, name: `n${i}`, text: 'みんなでがんばろう' });
    const packed = serializeCommentTopics(extractCommentTopics(rows));
    const d = /** @type {any} */ (packed?.danmaku[0]);
    expect(d.people).toBe(60);
    expect(d.uids.length).toBe(COMMENT_TOPIC_AUTHORS_MAX);
    expect(d.uids[0]).toBe(HIDDEN);
  });

  it('同じ話題でまとめた質問に隠す人が混ざっていたら、別の人の一文が出ていても出さない', () => {
    const rows = [
      { commentNo: '1', userId: '602', nickname: 'c', text: '本店いく', liveId: LIVE },
      { commentNo: '2', userId: '603', nickname: 'd', text: '本店の味', liveId: LIVE },
      { commentNo: '3', userId: HIDDEN, nickname: 'a', text: '本店って何時まで開いてますか？', liveId: LIVE },
      { commentNo: '4', userId: '601', nickname: 'b', text: '本店は年末も開いてる?', liveId: LIVE },
    ];
    const atmosphere = liveAtmosphereSnapshotFrom({ liveId: LIVE, storageRowsForCurrentLive: rows }, LIVE);
    const q = /** @type {any} */ (atmosphere)?.topics?.questions;
    expect(q.map((/** @type {any} */ x) => [x.text, x.people])).toEqual([['本店は年末も開いてる?', 2]]);
    const laneMirror = buildLaneMirrorSnapshot({ liveId: LIVE, buckets: {} }, { atmosphere });
    const out = applyPhoneBlocklist({ laneMirror: JSON.parse(JSON.stringify(laneMirror)) }, [HIDDEN]);
    expect(out.laneMirror.atmosphere.topics.questions).toEqual([]);
  });
});
