/**
 * v0.1.1757: PC 側の「スマホへ新着をすぐ届ける係」。status.html?publisher=1 の送信の返事が
 *   realtime:true(サーバーに Ably のキーがある)かつ viewerActive(スマホが見ている)の間だけ動く。
 *   視聴ページが書く小さな TAIL(直近20件)から新しい行だけを拾い、3秒ごとに1回まとめて送る。
 *   送信(post)は差し込み(テストで本物を使わない)。判定は liveEventBatch.js、形は liveEvents.js。
 *
 *   ★最初の1回と配信が変わったときは「今ある行は送らない」(=過去のコメントを一気に流さない)。
 *     配信が変わったときは liveChanged を1件だけ送り、スマホは画面を取り直す。
 *   ★送れなかった回は捨てる(取りこぼしはスマホの約5秒のポーリングが埋める=二重の仕組み)。
 *
 * @module liveEventSender
 */
import { createDailyStop } from './dailyStop.js';
import { planLiveEventBatch, shouldFlushLiveEvents } from './liveEventBatch.js';
import { liveRowKey, mirrorRowToLiveEvent } from './liveEvents.js';

/**
 * 新着送信の HTTP 返事を、送り係が読む形にする。
 * realtime:false は停止の合図。上限の 429 でも落とさない(ok が false でも止める側が読む)。
 * 返事が壊れている・realtime が真偽値でないときは止めず、次の新着を試す。
 * @param {{ httpOk?: boolean, json?: unknown }} reply
 * @returns {{ ok: boolean, realtime?: boolean }}
 */
export function readLiveEventsPostReply(reply) {
  const j = reply && typeof reply.json === 'object' && reply.json ? /** @type {Record<string, unknown>} */ (reply.json) : null;
  if (j && j.realtime === false) {
    const accepted = reply.httpOk === true && j.ok === true;
    return accepted ? { ok: true, realtime: false } : { ok: false, realtime: false };
  }
  if (reply?.httpOk === true && j?.ok === true && j.realtime === true) return { ok: true, realtime: true };
  return { ok: false };
}

/**
 * この拍で新着を送ってよいか。同意が true で、視聴期限の内側だけ。
 * @param {{ nowMs?: number, wantedUntilMs?: number, optedIn?: boolean }} a
 * @returns {boolean}
 */
export function liveEventsTickEnabled(a) {
  return a?.optedIn === true && Number(a?.nowMs) < Number(a?.wantedUntilMs);
}

/** 送った行の目印を覚えておく数(TAIL は20件なので十分)。 */
const SENT_KEYS_MAX = 400;
/** ためておく上限(送れない間に膨らまないように)。 */
const PENDING_MAX = 200;

/**
 * @param {{
 *   post: (body: { liveId: string, sendId: string, events: any[], dropped: number }) => Promise<{ ok: boolean, realtime?: boolean }>,
 *   newSendId: () => string,
 *   quotaId?: () => string
 * }} deps
 */
export function createLiveEventSender(deps) {
  /** @type {string} */
  let liveId = '';
  /** @type {string[]} */
  let sentOrder = [];
  /** @type {Set<string>} */
  let sent = new Set();
  /** @type {any[]} */
  let pending = [];
  let lastFlushAt = 0;
  let inFlight = false;
  /** サーバーが realtime:false を返したら(上限の 429 も)、日付が変わるか次に有効化されるまで送らない。 */
  const serverOff = createDailyStop();
  const quotaId = () => String(deps.quotaId?.() ?? '');
  const stats = { sends: 0, events: 0, dropped: 0, failed: 0 };

  /** @param {string} k */
  function remember(k) {
    if (sent.has(k)) return;
    sent.add(k);
    sentOrder.push(k);
    if (sentOrder.length > SENT_KEYS_MAX) sent.delete(/** @type {string} */ (sentOrder.shift()));
  }

  function reset() {
    liveId = '';
    sentOrder = [];
    sent = new Set();
    pending = [];
    serverOff.clear();
  }

  /**
   * 視聴ページの TAIL を受け取る。
   * @param {{ liveId?: string, rows?: any[] } | null | undefined} tail
   */
  function ingest(tail) {
    const lid = String(tail?.liveId || '').toLowerCase();
    const rows = Array.isArray(tail?.rows) ? tail.rows : [];
    if (!/^lv\d{1,15}$/.test(lid)) return;
    if (lid !== liveId) {
      const wasLive = liveId;
      sentOrder = [];
      sent = new Set();
      pending = wasLive ? [{ type: 'liveChanged', liveId: lid }] : [];
      liveId = lid;
      for (const r of rows) remember(liveRowKey(r));
      return;
    }
    for (const r of rows) {
      const k = liveRowKey(r);
      if (sent.has(k)) continue;
      remember(k);
      const ev = mirrorRowToLiveEvent(r);
      if (ev) pending.push(ev);
    }
    if (pending.length > PENDING_MAX) {
      stats.dropped += pending.length - PENDING_MAX;
      pending = pending.slice(-PENDING_MAX);
    }
  }

  /**
   * 1秒ごとに呼ぶ。enabled=false の間はためたものを捨て、次に有効になったら今ある行から数え直す。
   * @param {{ enabled: boolean, nowMs: number }} a
   */
  async function tick(a) {
    if (!a.enabled) {
      if (liveId || pending.length) reset();
      return;
    }
    if (inFlight) return;
    if (serverOff.isStopped(a.nowMs, quotaId())) {
      pending = [];
      return;
    }
    if (!shouldFlushLiveEvents({ pendingCount: pending.length, lastFlushAt, nowMs: a.nowMs })) return;
    const plan = planLiveEventBatch({ pending });
    pending = plan.carry;
    lastFlushAt = a.nowMs;
    if (!plan.send.length) return;
    inFlight = true;
    const quota = quotaId();
    try {
      const r = await deps.post({ liveId, sendId: deps.newSendId(), events: plan.send, dropped: plan.dropped });
      // 停止の合図は realtime:false だけ。送れなかった回(ok が false)でも、上限で断られた合図はここで受ける。
      if (r && r.realtime === false) serverOff.stop(a.nowMs, quota);
      if (r && r.ok) {
        stats.sends += 1;
        stats.events += plan.send.length;
        stats.dropped += plan.dropped;
      } else stats.failed += 1;
    } catch {
      stats.failed += 1;
    } finally {
      inFlight = false;
    }
  }

  return {
    ingest,
    tick,
    /** 状態速報に載せる数(診断用)。 */
    stats: () => ({ ...stats, pending: pending.length, liveId })
  };
}
