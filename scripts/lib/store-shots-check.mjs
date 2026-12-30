// ストア画像を撮る前の確認。保存内容と表示内容が見本と一致したときだけ撮る。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function launchFreshScreenshotContext(chromium, options) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tsuioku-store-shots-'));
  const remove = () => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  let ctx;
  try {
    ctx = await chromium.launchPersistentContext(profile, options);
  } catch (e) {
    remove();
    throw e;
  }
  let closed = false;
  const close = ctx.close.bind(ctx);
  ctx.close = async (...args) => {
    if (closed) return;
    closed = true;
    try {
      await close(...args);
    } finally {
      remove();
    }
  };
  return ctx;
}

/** 途中で失敗しても閉じる(閉じないと一時プロファイルが残る)。 */
export async function useAndClose(ctx, work) {
  try {
    return await work(ctx);
  } finally {
    await ctx.close();
  }
}

export const commentKey = (r) => JSON.stringify([String(r?.commentNo ?? ''), String(r?.userId ?? ''), String(r?.nickname ?? ''), String(r?.text ?? '')]);
export const giftKey = (r) => JSON.stringify([String(r?.userId ?? ''), String(r?.nickname ?? ''), String(r?.itemId ?? ''), Number(r?.point)]);

export function compareSaved(label, actual, expected, keyOf) {
  if (!Array.isArray(actual)) throw new Error(label + 'の保存内容を読めません');
  if (actual.length > expected.length) {
    return { ok: false, fatal: true, message: label + 'が ' + actual.length + ' 件です（送った数: ' + expected.length + ' 件）' };
  }
  const remaining = new Map();
  for (const r of expected) {
    const k = keyOf(r);
    remaining.set(k, (remaining.get(k) || 0) + 1);
  }
  for (const r of actual) {
    const k = keyOf(r);
    const n = remaining.get(k) || 0;
    if (!n) return { ok: false, fatal: true, message: label + 'に見本と違う記録があります。撮影しません' };
    remaining.set(k, n - 1);
  }
  if (actual.length !== expected.length) {
    return { ok: false, fatal: false, message: label + 'が ' + actual.length + ' 件です（送った数: ' + expected.length + ' 件）' };
  }
  return { ok: true, fatal: false, message: '' };
}

export async function pollCheck(check, {
  timeoutMs = 30000, intervalMs = 500,
  now = () => Date.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms))
} = {}) {
  const until = now() + timeoutMs;
  let last = '確認できませんでした';
  let lastError;
  do {
    try {
      const result = await check();
      if (result.ok) return;
      last = result.message;
      lastError = undefined;
      if (result.fatal) throw Object.assign(new Error(last), { fatalCheck: true });
    } catch (e) {
      if (e?.fatalCheck) throw e;
      lastError = e;
      last = String(e?.message || e);
    }
    const left = until - now();
    if (left <= 0) break;
    await sleep(Math.min(intervalMs, left));
  } while (now() < until);
  // 最後の読み出し。再試行中の一時的な失敗と時間切れを区別して伝える。
  throw new Error(last, lastError ? { cause: lastError } : undefined);
}

export function waitForSavedRows(label, read, expected, keyOf, options) {
  return pollCheck(async () => compareSaved(label, await read(), expected(), keyOf), options);
}

export function assertEmptyStart(comments, gifts) {
  if (!Array.isArray(comments) || !Array.isArray(gifts) || comments.length || gifts.length) {
    throw new Error('撮影開始前にコメントまたはギフトが残っています。新しいプロファイルではありません');
  }
}

// ページへ渡して実行するので、この関数の外の変数は使わない。
export function inspectVenueDisplay(expected) {
  const root = document.getElementById('nlsb-venue-root');
  const problems = [];
  if (!root) return ['会場がありません'];
  const visible = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (e.hidden || cs.display === 'none' || (e === el && cs.visibility === 'hidden')) return false;
    }
    return !!el;
  };
  const number = (text) => String(text ?? '').replace(/,/g, '').trim();
  const check = (key, value, label) => {
    const el = root.querySelector('[data-stat="' + key + '"] .nlsb-stat__val');
    const actual = number(el?.textContent);
    if (!visible(el) || actual !== String(value)) problems.push(label + ': ' + (actual || 'なし') + '（見本: ' + value + '）');
  };
  check('records', expected.comments, '記録');
  check('comments', expected.comments, '公式コメント');
  check('giftPts', expected.giftPoints, 'ギフトpt');

  const title = root.querySelector('.nlsb-title')?.textContent || '';
  if (number(title) !== '会場参加者 ' + expected.people.length + '人') problems.push('会場参加者: ' + title);

  const seats = [...root.querySelectorAll('.nlsb-seat:not(.nlsb-is-empty)')];
  const ids = seats.map((seat) => number(seat.querySelector('.nl-story-userlane-meta__id')?.textContent));
  const want = new Set(expected.people.map((p) => p.userId));
  if (seats.length !== want.size || new Set(ids).size !== want.size || ids.some((id) => !want.has(id))) {
    problems.push('席: ' + seats.length + '（見本: ' + want.size + '）');
  }

  const pickup = root.querySelector('.nlsb-pickup__body') || document.querySelector('.nlsb-pickup__body');
  const banner = pickup?.closest('.nlsb-pickup__main');
  const meta = banner?.querySelector('.nlsb-pickup__meta')?.textContent || '';
  if (!visible(pickup) || !meta) {
    problems.push('PICK UP がありません');
  } else {
    const body = pickup.textContent.trim();
    const matches = expected.pickupCandidates.filter((c) => meta.includes(c.nickname) &&
      (meta.match(/\b\d+\b/g) || []).includes(c.userId));
    if (!matches.length) problems.push('PICK UP の話し手が見本にいません');
    else if (expected.requirePickupText && !matches.some((c) => c.text === body)) {
      problems.push('PICK UP の本文が話し手の見本コメントと違います');
    }
  }
  return problems;
}

export async function waitForVenueDisplay(page, expected, options, preparePickup = false) {
  return pollCheck(async () => {
    let problems = await page.evaluate(inspectVenueDisplay, expected);
    if (preparePickup && problems.length === 1 && problems[0].startsWith('PICK UP の本文')) {
      // 声が鳴らない環境では PICK UP が名前だけになるので、同じ話し手の最新の見本コメントを入れる
      await page.evaluate((candidates) => {
        const el = document.querySelector('.nlsb-pickup__body');
        const meta = el?.closest('.nlsb-pickup__main')?.querySelector('.nlsb-pickup__meta')?.textContent || '';
        const ids = meta.match(/\b\d+\b/g) || [];
        const c = [...candidates].reverse().find((r) => meta.includes(r.nickname) && ids.includes(r.userId));
        if (el && c && !el.textContent.trim()) el.textContent = c.text;
      }, expected.pickupCandidates);
      problems = await page.evaluate(inspectVenueDisplay, expected);
    }
    return { ok: problems.length === 0, fatal: false, message: '会場の表示が見本と合いません: ' + problems.join(' / ') };
  }, options);
}

/** 横の欄の記録・公式コメント・ギフトpt が見本と合うまで待つ。 */
export function waitForPanelDisplay(frame, { comments, giftPoints }, options) {
  return pollCheck(async () => {
    const shown = await frame.evaluate(() => {
      const visible = (el) => {
        for (let e = el; e; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (e.hidden || cs.display === 'none' || (e === el && cs.visibility === 'hidden')) return false;
        }
        return !!el;
      };
      const text = (id) => {
        const el = document.getElementById(id);
        return visible(el) ? el.textContent.replace(/,/g, '').trim() : '見えない';
      };
      return { records: text('liveStatComments'), note: text('liveStatCommentsOfficial'), official: text('officialStatNicoComments'), gift: text('officialStatNicoGiftPts') };
    });
    const problems = [];
    if (shown.records !== String(comments)) problems.push('記録: ' + shown.records);
    if (!shown.note.startsWith('公式 ' + comments + ' 件') || shown.note.includes('記録が先行')) problems.push('公式との差: ' + shown.note);
    if (shown.official !== String(comments)) problems.push('公式コメント: ' + shown.official);
    if (shown.gift !== String(giftPoints)) problems.push('ギフトpt: ' + shown.gift);
    return { ok: problems.length === 0, fatal: false, message: '横の欄の表示が見本と合いません: ' + problems.join(' / ') };
  }, options);
}

/** その人の発言一覧が、見本の件数と文のとおりに出るまで待つ。並び順は問わない。 */
export function waitForSpeechDisplay(page, { name, rows }, options) {
  return pollCheck(async () => {
    const shown = await page.evaluate(() => {
      const panel = document.querySelector('.nlsb-speech-panel');
      const visible = (el) => {
        for (let e = el; e; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (e.hidden || cs.display === 'none' || (e === el && cs.visibility === 'hidden')) return false;
        }
        return !!el;
      };
      if (!visible(panel)) return null;
      return { text: panel.textContent, rows: [...panel.querySelectorAll('.nlsb-roster-row .nlsb-roster-who')].filter(visible).map((el) => el.textContent.trim()) };
    });
    const want = rows.map((r) => r.text).sort();
    const got = [...(shown?.rows || [])].sort();
    const ok = !!shown && shown.text.includes(name) && shown.text.includes('（全 ' + want.length + ' 件）') && JSON.stringify(got) === JSON.stringify(want);
    return { ok, fatal: false, message: name + 'の発言が ' + got.length + ' 件です（見本: ' + want.length + ' 件）' };
  }, options);
}

export async function captureVerified({ verifySaved, verifyDisplay, prepare, capture }) {
  await verifySaved();
  await verifyDisplay();
  if (prepare) await prepare();
  return capture();
}
