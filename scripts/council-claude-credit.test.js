import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cycleBounds, budgetNow, spentThisCycle, unavailableReason, worstCaseUsd, costOfUsage, record, creditChat,
} from './council-claude-credit.mjs';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ccredit-')), 'ledger.jsonl');
const env = { ANTHROPIC_CREDIT_API_KEY: 'sk-ant-test' };

describe('サイクル（claude_credit.py と同じ: 18日 JST 0:00 始まり）', () => {
  it('12/29 は 12/18〜1/18', () => {
    const [s, n] = cycleBounds(new Date('2026-12-29T00:00:00Z'));
    expect(s.toISOString()).toBe('2026-12-17T15:00:00.000Z');
    expect(n.toISOString()).toBe('2027-01-17T15:00:00.000Z');
  });
  it('12/17 は 11/18〜12/18', () => {
    const [s] = cycleBounds(new Date('2026-12-16T00:00:00Z'));
    expect(s.toISOString()).toBe('2026-11-17T15:00:00.000Z');
  });
  it('付与日の4日前からは $195、ふだんは $140', () => {
    expect(budgetNow(new Date('2026-12-29T00:00:00Z'))).toBe(140);
    expect(budgetNow(new Date('2027-01-15T00:00:00Z'))).toBe(195);
  });
});

describe('帳簿と上限', () => {
  it('このサイクルの分だけ足す・壊れた行は数えない', () => {
    const f = tmp();
    fs.writeFileSync(f, [
      JSON.stringify({ at: '2026-12-10T10:00:00+09:00', cost_usd: 50 }),
      JSON.stringify({ at: '2026-12-20T10:00:00+09:00', cost_usd: 1.25 }),
      '{broken',
      JSON.stringify({ at: '2026-12-28T10:00:00+09:00', cost_usd: 0.5 }),
    ].join('\n'));
    expect(spentThisCycle(new Date('2026-12-29T00:00:00Z'), f)).toBe(1.75);
  });
  it('上限に達したら席に着かない', () => {
    const f = tmp();
    fs.writeFileSync(f, JSON.stringify({ at: new Date().toISOString(), cost_usd: 999 }) + '\n');
    expect(unavailableReason({ file: f, env })).toMatch(/残り/);
  });
  it('鍵が無い・料金表に無いモデルは着かない', () => {
    expect(unavailableReason({ file: tmp(), env: {} })).toMatch(/ANTHROPIC_CREDIT_API_KEY/);
    expect(unavailableReason({ file: tmp(), env, model: 'claude-x' })).toMatch(/料金表/);
    expect(unavailableReason({ file: tmp(), env })).toBeNull();
  });
  it('費用の計算（$4/$20）', () => {
    expect(costOfUsage('claude-opus-5-6', { input_tokens: 10000, output_tokens: 2000 })).toBeCloseTo(0.08, 6);
    expect(worstCaseUsd('claude-opus-5-6', 10000, 3000)).toBeCloseTo((13000 * 4 + 3000 * 20) / 1e6, 6);
  });
  it('record は帳簿に1行足す', () => {
    const f = tmp();
    record(0.12, 'claude-opus-5-6', true, f);
    const rec = JSON.parse(fs.readFileSync(f, 'utf8').trim());
    expect(rec).toMatchObject({ cost_usd: 0.12, model: 'claude-opus-5-6', cwd: 'council', ok: true });
  });
});

describe('creditChat', () => {
  const realFetch = globalThis.fetch;
  const realKey = process.env.ANTHROPIC_CREDIT_API_KEY;
  afterEach(() => {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.ANTHROPIC_CREDIT_API_KEY; else process.env.ANTHROPIC_CREDIT_API_KEY = realKey;
  });
  it('クレジットの鍵を x-api-key にだけ載せ、使った額を帳簿に書く', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    let seen;
    globalThis.fetch = async (url, init) => {
      seen = init.headers;
      return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'こたえ' }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 50 } }) };
    };
    const f = tmp();
    expect(await creditChat('claude-opus-5-6', 'q', 's', 5000, 100, { file: f })).toBe('こたえ');
    expect(seen['x-api-key']).toBe('sk-ant-test');
    expect(JSON.parse(fs.readFileSync(f, 'utf8').trim()).cost_usd).toBeCloseTo((100 * 4 + 50 * 20) / 1e6, 9);
  });
  it('見積もりが1回の上限を超えたら呼ばない', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    let called = false;
    globalThis.fetch = async () => { called = true; return {}; };
    await expect(creditChat('claude-opus-5-6', 'x'.repeat(200000), '', 5000, 3000, { file: tmp() })).rejects.toThrow(/見積もり/);
    expect(called).toBe(false);
  });
});
