// 同意待ち(nls_recording_consent_v1 が pending)の間、人の名前が入るギフト・順位の控えを書かない。
// content-entry.js の書き込みを共通関数から外すと、この検査が赤になる。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEY_RECORDING, KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';
import {
  GIFT_RANKING_NAME_KEY_PREFIXES,
  refetchGiftRankingWhenConsentSettled,
  setGiftRankingStorageIfConsented
} from './consentGiftRankingWrite.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (/** @type {string} */ p) => readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

const LV = 'lv351000001';
const FOUR = {
  [`nls_gift_history_throws_${LV}`]: [{ name: '太郎', userId: '111' }],
  [`nls_gift_subapp_history_${LV}`]: { history: [{ name: '太郎', userId: '111' }] },
  [`nls_koken_api_contrib_${LV}`]: { rows: [{ name: '太郎', userId: '111' }] },
  [`nls_nicoad_api_ranking_${LV}`]: { rows: [{ name: '太郎', userId: '111' }] }
};

const NAME_KEY = /nls_gift_history_throws_|nls_gift_subapp_history_|nls_koken_api_contrib_|nls_nicoad_api_ranking_|giftHistoryThrowsStorageKey\s*\(|giftSubAppHistoryStorageKey\s*\(|kokenContribStorageKey\s*\(|nicoadContribStorageKey\s*\(/;

/** @param {string} src */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

/**
 * @param {string} src
 * @param {RegExp} re 呼び出しの開き括弧で終わる
 */
function findCalls(src, re) {
  /** @type {{ start: number, end: number, args: string }[]} */
  const out = [];
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  const scan = new RegExp(re.source, flags);
  let m;
  while ((m = scan.exec(src))) {
    const open = m.index + m[0].length - 1;
    let i = open + 1;
    let depth = 1;
    let quote = '';
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (quote) {
        if (c === '\\') { i += 2; continue; }
        if (c === quote) quote = '';
        i += 1;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') { quote = c; i += 1; continue; }
      if (c === '(') depth += 1;
      else if (c === ')') depth -= 1;
      i += 1;
    }
    out.push({ start: m.index, end: i, args: src.slice(open + 1, i - 1) });
    scan.lastIndex = i;
  }
  return out;
}

/** 共通関数を消したあとに残る、人の名前キーの直書き。 */
function directNameWrites(src) {
  const clean = stripComments(src);
  const helpers = findCalls(clean, /setGiftRankingStorageIfConsented\s*\(/);
  let rest = clean;
  for (const c of [...helpers].sort((a, b) => b.start - a.start)) {
    rest = rest.slice(0, c.start) + ' '.repeat(c.end - c.start) + rest.slice(c.end);
  }
  /** @type {string[]} */
  const bad = [];
  for (const s of findCalls(rest, /chrome\.storage\.local\s*\.set\s*\(/)) {
    const arg = s.args.trim();
    if (NAME_KEY.test(arg)) { bad.push(arg.slice(0, 140)); continue; }
    const ident = arg.match(/^([A-Za-z_$][\w$]*)$/);
    if (!ident) continue;
    const name = ident[1];
    const before = rest.slice(0, s.start);
    const fnAt = Math.max(
      before.lastIndexOf('\nfunction '),
      before.lastIndexOf('\nasync function '),
      before.lastIndexOf('\n  function '),
      before.lastIndexOf('\n  async function ')
    );
    const scope = before.slice(Math.max(0, fnAt));
    if (scope.includes(name) && NAME_KEY.test(scope)) bad.push(name);
  }
  return bad;
}

/** @param {string} src @param {string} name */
function bodyOf(src, name) {
  const start = src.search(new RegExp(`\\n(?:async )?function ${name}\\(`));
  expect(start, name).toBeGreaterThan(-1);
  const rest = src.slice(start + 10);
  const ends = [rest.indexOf('\nfunction '), rest.indexOf('\nasync function ')].filter((n) => n > -1);
  return src.slice(start, ends.length ? start + 10 + Math.min(...ends) : undefined);
}

/**
 * @param {string | undefined} consent
 * @param {boolean} [recordingOff]
 */
function installChrome(consent, recordingOff = false) {
  /** @type {Record<string, unknown>} */
  const bag = {};
  if (consent !== undefined) bag[KEY_RECORDING_CONSENT] = consent;
  if (recordingOff) bag[KEY_RECORDING] = false;
  /** @type {Array<(changes: any, area: string) => void>} */
  const listeners = [];
  const set = vi.fn(async (/** @type {Record<string, unknown>} */ obj) => {
    /** @type {Record<string, { oldValue: unknown, newValue: unknown }>} */
    const changes = {};
    for (const k of Object.keys(obj)) {
      changes[k] = { oldValue: bag[k], newValue: obj[k] };
      bag[k] = obj[k];
    }
    for (const f of [...listeners]) f(changes, 'local');
  });
  const get = vi.fn(async (/** @type {string | string[]} */ keys) => {
    const list = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.filter((k) => k in bag).map((k) => [k, bag[k]]));
  });
  vi.stubGlobal('chrome', {
    storage: {
      local: { get, set },
      onChanged: { addListener: (/** @type {any} */ f) => listeners.push(f) }
    }
  });
  return { set, get, bag };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('同意待ちはギフトと順位の名前を書かない', () => {
  it('pending では4種類のどれも書かない', async () => {
    const t = installChrome('pending');
    expect(await setGiftRankingStorageIfConsented(FOUR)).toBe(false);
    for (const key of Object.keys(FOUR)) {
      expect(await setGiftRankingStorageIfConsented({ [key]: FOUR[key] })).toBe(false);
    }
    expect(t.set).not.toHaveBeenCalled();
    expect(t.get.mock.calls.every((c) => c[0] === KEY_RECORDING_CONSENT || (Array.isArray(c[0]) && c[0].every((k) => k === KEY_RECORDING_CONSENT)))).toBe(true);
  });

  it.each(['agreed', 'notice', undefined])('同意済み・案内のみ・未設定（%s）は4種類とも書く', async (state) => {
    const t = installChrome(state);
    expect(await setGiftRankingStorageIfConsented(FOUR)).toBe(true);
    expect(t.set).toHaveBeenCalledTimes(1);
    expect(t.set.mock.calls[0][0]).toEqual(FOUR);
    expect(Object.keys(t.bag).filter((k) => GIFT_RANKING_NAME_KEY_PREFIXES.some((p) => k.startsWith(p)))).toHaveLength(4);
  });

  it('記録のスイッチが OFF でも、同意済みと未設定は今までどおり書く', async () => {
    for (const state of /** @type {const} */ (['agreed', undefined])) {
      const t = installChrome(state, true);
      expect(await setGiftRankingStorageIfConsented({ [`nls_koken_api_contrib_${LV}`]: { rows: [{ name: '太郎' }] } })).toBe(true);
      expect(t.set).toHaveBeenCalledTimes(1);
      expect(t.get.mock.calls.every((c) => c[0] !== KEY_RECORDING)).toBe(true);
      vi.unstubAllGlobals();
    }
  });

  it('pending から agreed で、取得時刻を戻して取り直す', async () => {
    installChrome('pending');
    /** @type {string[]} */
    const seen = [];
    refetchGiftRankingWhenConsentSettled({
      reset: () => seen.push('reset'),
      refetch: () => seen.push('refetch')
    });
    await chrome.storage.local.set({ [KEY_RECORDING_CONSENT]: 'agreed' });
    expect(seen).toEqual(['reset', 'refetch']);
    await chrome.storage.local.set({ [KEY_RECORDING]: false });
    expect(seen).toEqual(['reset', 'refetch']);
  });
});

describe('書き込みは全部 setGiftRankingStorageIfConsented を通る', () => {
  const helper = read('src/extension/consentGiftRankingWrite.js');
  const content = read('src/extension/content-entry.js');
  const popup = read('src/extension/popup-entry.js');
  const marketing = read('src/extension/marketing-export-entry.js');

  it('判定は isRecordingConsentPending だけを使う', () => {
    expect(helper).toContain('if (await isRecordingConsentPending()) return false;');
    expect(helper).not.toContain('isRecordingConsentSettled');
    expect(helper).not.toContain('isRecordingEnabled');
    expect(helper).not.toContain('KEY_RECORDING');
    expect(GIFT_RANKING_NAME_KEY_PREFIXES).toEqual([
      'nls_gift_history_throws_',
      'nls_gift_subapp_history_',
      'nls_koken_api_contrib_',
      'nls_nicoad_api_ranking_'
    ]);
  });

  it('content-entry の書き込み箇所を共通関数から外すと赤になる', () => {
    const relay = content.slice(
      content.indexOf("if (e.data.type !== 'NLS_GIFT_HISTORY_FROM_IFRAME')"),
      content.indexOf('// 1b. v0.1.306')
    );
    expect(relay).toContain('setGiftRankingStorageIfConsented({ [`nls_gift_history_throws_${lid}`]: r.next })');
    expect(relay).not.toContain('chrome.storage.local');

    for (const name of [
      'maybeFetchKokenContribRankingMirrorOnce',
      'maybeFetchNicoadContribRankingMirrorOnce',
      'maybeFetchKokenGiftHistoryMirrorOnce',
      'persistGiftSubAppHistoryFromIframeRelay',
      'persistGiftSubAppHistoryNow'
    ]) {
      const body = bodyOf(content, name);
      expect(body, name).toContain('setGiftRankingStorageIfConsented(');
      expect(body, name).not.toContain('chrome.storage.local.set');
    }
    expect(bodyOf(content, 'maybeFetchKokenContribRankingMirrorOnce')).toContain('[kokenContribStorageKey(lid)]');
    expect(bodyOf(content, 'maybeFetchNicoadContribRankingMirrorOnce')).toContain('[nicoadContribStorageKey(lid)]');
    expect(bodyOf(content, 'maybeFetchKokenGiftHistoryMirrorOnce')).toContain('setGiftRankingStorageIfConsented(persist)');
    expect(bodyOf(content, 'persistGiftSubAppHistoryFromIframeRelay')).toContain('setGiftRankingStorageIfConsented({ [key]: merged })');
    expect(bodyOf(content, 'persistGiftSubAppHistoryNow')).toContain('[giftSubAppHistoryStorageKey(lid)]');
    expect(findCalls(content, /setGiftRankingStorageIfConsented\s*\(/)).toHaveLength(6);

    expect(directNameWrites(content)).toEqual([]);
    expect(directNameWrites(popup)).toEqual([]);
    expect(directNameWrites(marketing)).toEqual([]);
    expect(bodyOf(popup, 'syncKokenGiftHistoryForPopup')).toContain('setGiftRankingStorageIfConsented(giftPersist)');
    expect(bodyOf(popup, 'syncKokenGiftHistoryForPopup')).not.toContain('chrome.storage.local.set');
    expect(marketing).toContain('setGiftRankingStorageIfConsented(giftPersist)');
  });

  it('content-entry は同意後に取得時刻を戻してすぐ取り直す', () => {
    const calls = findCalls(content, /refetchGiftRankingWhenConsentSettled\s*\(/);
    expect(calls).toHaveLength(1);
    /** @type {string[]} */
    const ran = [];
    const box = { koken: 25000, nicoad: 25000, gift: 10000, patrol: false };
    const run = new Function('box', 'ran', 'refetchGiftRankingWhenConsentSettled', `
      let _kokenContribApiLastAttemptAt = box.koken;
      let _nicoadContribApiLastAttemptAt = box.nicoad;
      let _kokenGiftHistoryApiLastAttemptAt = box.gift;
      function isAutopatrolTab() { return box.patrol; }
      function maybeFetchKokenContribRankingMirrorOnce() { ran.push('koken'); }
      function maybeFetchNicoadContribRankingMirrorOnce() { ran.push('nicoad'); }
      function maybeFetchKokenGiftHistoryMirrorOnce() { ran.push('gift'); }
      ${content.slice(calls[0].start, calls[0].end)}
      box.koken = _kokenContribApiLastAttemptAt;
      box.nicoad = _nicoadContribApiLastAttemptAt;
      box.gift = _kokenGiftHistoryApiLastAttemptAt;
    `);
    run(box, ran, (/** @type {{ reset: () => void, refetch: () => void }} */ hooks) => {
      hooks.reset();
      hooks.refetch();
    });
    expect(box).toMatchObject({ koken: 0, nicoad: 0, gift: 0 });
    expect(ran).toEqual(['koken', 'nicoad', 'gift']);

    ran.length = 0;
    box.koken = 25000;
    box.nicoad = 25000;
    box.gift = 10000;
    box.patrol = true;
    run(box, ran, (/** @type {{ reset: () => void, refetch: () => void }} */ hooks) => {
      hooks.reset();
      hooks.refetch();
    });
    expect(box).toMatchObject({ koken: 0, nicoad: 0, gift: 0 });
    expect(ran).toEqual([]);
  });
});
