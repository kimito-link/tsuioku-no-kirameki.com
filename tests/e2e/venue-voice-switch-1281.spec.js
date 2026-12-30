/**
 * Issue #1281: コメビュで人ごとの声(未温めの声 8→14)や名前読みを切り替えた直後(0ms)の1件目が、
 * 借りた声(speaker=3)にならず指定の声・名前読みで会場から読まれることを3回くり返して確かめる。
 * 127.0.0.1:50021 は context.route で偽 VOICEVOX に差し替えるため、音は鳴らず既存プロセスとも競合しない。
 */
import { test as base, chromium, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_PATH = path.resolve(__dirname, '../../extension');
const LV = 'lv888888888';

function tinyWav() {
  const samples = 800;
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24); buf.writeUInt32LE(32000, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples * 2, 40);
  return buf;
}
const WAV = tinyWav();

/** @param {import('@playwright/test').BrowserContext} context */
async function waitForSw(context) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (sw) {
      const ready = await sw.evaluate(() => typeof chrome !== 'undefined' && !!chrome.storage?.local).catch(() => false);
      if (ready) return sw;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('extension service worker not ready');
}

/**
 * @param {import('@playwright/test').BrowserContext} context
 * @param {Array<{ text: string, speaker: number }>} audioQueries
 * @param {Array<{ path: string }>} hits
 */
async function installMockVoicevoxRoute(context, audioQueries, hits) {
  await context.route('http://127.0.0.1:50021/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    hits.push({ path: u.pathname });
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    };
    const json = (/** @type {any} */ v, status = 200) =>
      route.fulfill({ status, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors, body: '' });
      return;
    }
    switch (u.pathname) {
      case '/version': return json('0.25.0');
      case '/speakers':
        return json([
          { name: 'ずんだもん', speaker_uuid: 's1', version: '0.25.0', styles: [{ name: 'ノーマル', id: 3 }, { name: 'あまあま', id: 1 }] },
          { name: '春日部つむぎ', speaker_uuid: 's2', version: '0.25.0', styles: [{ name: 'ノーマル', id: 8 }] },
          { name: '冥鳴ひまり', speaker_uuid: 's3', version: '0.25.0', styles: [{ name: 'ノーマル', id: 14 }] },
        ]);
      case '/is_initialized_speaker': return json(true);
      case '/initialize_speaker': await route.fulfill({ status: 204, headers: cors, body: '' }); return;
      case '/supported_devices': return json({ cpu: true, cuda: false, dml: false });
      case '/audio_query':
        audioQueries.push({
          text: String(u.searchParams.get('text') || ''),
          speaker: Number(u.searchParams.get('speaker')),
        });
        return json({
          accent_phrases: [], speedScale: 1, pitchScale: 0, intonationScale: 1, volumeScale: 1,
          prePhonemeLength: 0.1, postPhonemeLength: 0.1, outputSamplingRate: 24000, outputStereo: false, kana: '',
        });
      case '/synthesis':
        await route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'audio/wav' }, body: WAV });
        return;
      default:
        return json({ detail: 'Not Found' }, 404);
    }
  });
}

/**
 * @param {Array<{ text: string, speaker: number }>} audioQueries
 * @param {string} needle
 * @param {number} fromIdx
 */
async function waitQuery(audioQueries, needle, fromIdx, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = audioQueries.slice(fromIdx).find((q) => q.text.includes(needle));
    if (found) return found;
    await new Promise((r) => setTimeout(r, 80));
  }
  return null;
}

base('未温めの声へ切り替えた直後(0ms)の1件目が指定の声(8→14)と名前読みで3回とも読まれる', async () => {
  base.setTimeout(120_000);
  for (let run = 1; run <= 3; run++) {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), `pw-1281-r${run}-`));
    const context = await chromium.launchPersistentContext(userData, {
      channel: 'chromium',
      ...browserWindow(),
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
      ],
    });
    try {
      /** @type {Array<{ text: string, speaker: number }>} */
      const audioQueries = [];
      /** @type {Array<{ path: string }>} */
      const hits = [];
      await installMockVoicevoxRoute(context, audioQueries, hits);
      const sw = await waitForSw(context);
      const extId = new URL(sw.url()).host;

      const now = Date.now();
      let seq = 3;
      const mk = (/** @type {string} */ text) => {
        const no = seq++;
        return { id: `c${no}`, no, commentNo: no, text, userId: '10000001', name: 'たろう', nickname: 'たろう', liveId: LV, capturedAt: Date.now() };
      };
      const rows = [
        { id: 'c1', no: 1, commentNo: 1, text: 'はじめまして', userId: '10000001', name: 'たろう', nickname: 'たろう', liveId: LV, capturedAt: now - 30_000 },
        { id: 'c2', no: 2, commentNo: 2, text: 'こんにちは', userId: '10000002', name: 'はなこ', nickname: 'はなこ', liveId: LV, capturedAt: now - 20_000 },
      ];
      await sw.evaluate(async ({ lv, rows }) => {
        await chrome.storage.local.set({
          [`nls_comments_${lv}`]: rows,
          [`nls_ctail_${lv}`]: rows,
          nls_voice_read_name_enabled_v1: false,
          nls_voice_assignments_v1: { '10000001': { styleId: 3, pitchOffset: 0, speedOffset: 0 } },
        });
      }, { lv: LV, rows });

      // 前のコメントの合成結果が、会場かコメビュに届いたことを数える（#2377）。
      // この試験は合成の依頼を確かめるので、CI の音声再生の終了には依存しない。
      await context.addInitScript(() => {
        const state = { received: 0, played: 0, ended: 0, errors: 0 };
        Object.defineProperty(window, '__voiceSwitchPlayback', { value: state });
        const create = URL.createObjectURL;
        URL.createObjectURL = function (obj) {
          if (obj instanceof Blob && obj.type === 'audio/wav') state.received += 1;
          return create.call(URL, obj);
        };
        const original = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          const audio = this;
          if (audio.src.startsWith('blob:')) {
            state.played += 1;
            audio.addEventListener('ended', () => { state.ended += 1; }, { once: true });
            audio.addEventListener('error', () => { state.errors += 1; }, { once: true });
          }
          return original.call(this);
        };
      });

      const venue = await context.newPage();
      await venue.setViewportSize({ width: 1280, height: 800 });
      await venue.goto(`chrome-extension://${extId}/venue.html?lv=${LV}`, { waitUntil: 'domcontentloaded' });
      await venue.mouse.click(640, 400).catch(() => {});
      await expect.poll(() => hits.some((h) => h.path === '/speakers'), { timeout: 30_000 }).toBe(true);
      await venue.waitForTimeout(1500);

      const comeview = await context.newPage();
      await comeview.setViewportSize({ width: 520, height: 800 });
      await comeview.goto(`chrome-extension://${extId}/comeview.html?lv=${LV}`, { waitUntil: 'domcontentloaded' });
      await comeview.waitForSelector('#cvList', { timeout: 15_000 });
      await comeview.waitForTimeout(600);

      const pushComment = async (/** @type {string} */ text) => {
        rows.push(mk(text));
        await sw.evaluate(async ({ lv, rows }) => {
          await chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows });
        }, { lv: LV, rows });
      };

      // 合成の依頼が来ただけでは、前のコメントの合成はまだ終わっていない。
      // 続けて送ると混雑で読まずに捨てられるため、前の合成結果が届いてから次の設定を変える。
      // 設定の変更と、その直後のコメントの間（0ms）は変えない。
      let synthesizedCount = 0;
      const pageState = async (/** @type {import('@playwright/test').Page} */ page) => page.evaluate(() => ({
        bubble: /** @type {any} */ (globalThis).__venueBubbleVoiceHoldDiag || null,
        playback: /** @type {any} */ (window).__voiceSwitchPlayback || null
      })).catch(() => null);
      const diagnostics = async () => {
        const stored = await sw.evaluate(async () => {
          const d = (await chrome.storage.local.get('nls_voice_diag_v1')).nls_voice_diag_v1;
          if (!d) return null;
          return {
            source: d.source, enabled: d.enabled, spokenTotal: d.spokenTotal, queueNow: d.queueNow,
            busySkipTotal: d.busySkipTotal, synthNullTotal: d.synthNullTotal,
            audioBlockedTotal: d.audioBlockedTotal, playbackTimeoutTotal: d.playbackTimeoutTotal,
            readerYieldTotal: d.readerYieldTotal, pipelineBlockedUntil: d.pipelineBlockedUntil,
            lastPlayIssue: d.lastPlayIssue, venueGate: d.venueGate
          };
        }).catch(() => null);
        return JSON.stringify({ venue: await pageState(venue), comeview: await pageState(comeview), stored })
          + ' requests=' + JSON.stringify(audioQueries)
          + ' paths=' + JSON.stringify(hits.map((h) => h.path).filter((p) => p === '/audio_query' || p === '/synthesis'));
      };
      const waitForSynthesis = async () => {
        synthesizedCount += 1;
        try {
          await expect.poll(async () => {
            const states = await Promise.all([pageState(venue), pageState(comeview)]);
            return states.reduce((sum, st) => sum + (st?.playback?.received || 0), 0);
          }, { timeout: 10_000 }).toBeGreaterThanOrEqual(synthesizedCount);
        } catch {
          throw new Error('Run ' + run + ': 前のコメントの合成結果が届きませんでした (' + synthesizedCount + ')。' + await diagnostics());
        }
        // 合成結果を受け取る処理が進むまで待つ。
        await venue.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
      };
      const expectQuery = async (/** @type {{text:string,speaker:number}|null} */ q, /** @type {string} */ label) => {
        if (!q) throw new Error(label + ': audio_query が届きませんでした。' + await diagnostics());
      };

      // 基準(声3・名前読みOFF)
      let qIdx = audioQueries.length;
      await pushComment(`基準R${run}`);
      const qBase = await waitQuery(audioQueries, `基準R${run}`, qIdx);
      await expectQuery(qBase, `Run ${run} baseline`);
      expect(qBase, `Run ${run} baseline`).toMatchObject({ speaker: 3 });
      await waitForSynthesis();

      // 名前読み ON → 0ms で1件目
      qIdx = audioQueries.length;
      await comeview.locator('#cvBtnVoiceName').click();
      await pushComment(`名前オン直後R${run}`);
      const qNameOn = await waitQuery(audioQueries, `名前オン直後R${run}`, qIdx);
      await expectQuery(qNameOn, `Run ${run} name ON`);
      expect(qNameOn?.text, `Run ${run} name ON`).toBe(`たろう、名前オン直後R${run}`);
      await waitForSynthesis();

      // 名前読み OFF → 0ms で1件目
      qIdx = audioQueries.length;
      await comeview.locator('#cvBtnVoiceName').click();
      await pushComment(`名前オフ直後R${run}`);
      const qNameOff = await waitQuery(audioQueries, `名前オフ直後R${run}`, qIdx);
      await expectQuery(qNameOff, `Run ${run} name OFF`);
      expect(qNameOff?.text, `Run ${run} name OFF`).toBe(`名前オフ直後R${run}`);
      await waitForSynthesis();

      // 人ごとの声 3→8 → 0ms で1件目
      qIdx = audioQueries.length;
      await comeview.evaluate(() => chrome.storage.local.set({
        nls_voice_assignments_v1: { '10000001': { styleId: 8, pitchOffset: 0, speedOffset: 0 } },
      }));
      await pushComment(`声八直後R${run}`);
      const qSpk8 = await waitQuery(audioQueries, `声八直後R${run}`, qIdx);
      await expectQuery(qSpk8, `Run ${run} speaker 8`);
      expect(qSpk8, `Run ${run} speaker 8`).toMatchObject({ speaker: 8 });
      await waitForSynthesis();

      // 人ごとの声 8→14(未温めの声) → 0ms で1件目
      qIdx = audioQueries.length;
      await comeview.evaluate(() => chrome.storage.local.set({
        nls_voice_assignments_v1: { '10000001': { styleId: 14, pitchOffset: 0, speedOffset: 0 } },
      }));
      await pushComment(`声十四直後R${run}`);
      const qSpk14 = await waitQuery(audioQueries, `声十四直後R${run}`, qIdx);
      await expectQuery(qSpk14, `Run ${run} speaker 14 (unwarmed)`);
      expect(qSpk14, `Run ${run} speaker 14 (unwarmed)`).toMatchObject({ speaker: 14 });
      await waitForSynthesis();
    } finally {
      await context.close();
      fs.rmSync(userData, { recursive: true, force: true });
    }
  }
});
