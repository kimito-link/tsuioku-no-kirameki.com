import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cycleBounds, budgetNow, spentThisCycle, unavailableReason, worstCaseUsd, costOfUsage, record, creditChat, seatPlan, withLedgerLock,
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
  // 3回目のレビュー(grok)[中]: 帳簿が読めない（無いのではない）ときも支出0として通していた。
  it('帳簿が読めないときは席に着かない（無いときだけ0）', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ccredit-dir-'));
    expect(unavailableReason({ file: d, env })).toMatch(/帳簿を読めない/);
    expect(unavailableReason({ file: path.join(d, 'none.jsonl'), env })).toBeNull();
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
    // 予約と精算の2行で、合計が実額になる
    expect(spentThisCycle(new Date(), f)).toBeCloseTo((100 * 4 + 50 * 20) / 1e6, 4);
    expect(fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l).kind)).toEqual(['reserve', 'settle']);
  });
  it('見積もりが1回の上限を超えたら呼ばない', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    let called = false;
    globalThis.fetch = async () => { called = true; return {}; };
    await expect(creditChat('claude-opus-5-6', 'x'.repeat(200000), '', 5000, 3000, { file: tmp() })).rejects.toThrow(/見積もり/);
    expect(called).toBe(false);
  });
  // 2026-12-29 別AIレビュー(grok)[高]: 判定から記録までに同時の呼び出しが同じ残りで通り、上限を超えていた。
  it('同時に呼んでも、残りを超える分は呼ばない（予約が先に帳簿に入る）', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    const f = tmp();
    // 残り $0.60: 1回の上限 $0.50 は通るが、見積もり $0.30 の2回目は残り $0.30 未満になるので止まるべき
    fs.writeFileSync(f, JSON.stringify({ at: new Date().toISOString(), cost_usd: 139.4 }) + '\n');
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 30));
      return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'a' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }) };
    };
    const maxTok = 15000; // 見積もり 15000*20/1e6 = $0.30
    const res = await Promise.allSettled([1, 2, 3].map(() => creditChat('claude-opus-5-6', 'q', '', 5000, maxTok, { file: f })));
    expect(calls).toBe(1);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
  // 同[中]: 応答の前に失敗すると何も書かれず、費用0のまま次が通っていた。
  it('応答の前に失敗したら、予約を帳簿に残す', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    const f = tmp();
    globalThis.fetch = async () => { throw new Error('socket hang up'); };
    await expect(creditChat('claude-opus-5-6', 'q', '', 5000, 1000, { file: f })).rejects.toThrow(/応答の前/);
    expect(spentThisCycle(new Date(), f)).toBeCloseTo(worstCaseUsd('claude-opus-5-6', 1, 1000), 4);
  });
  it('応答が来て usage が無い（請求なし）なら予約を戻す', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    const f = tmp();
    globalThis.fetch = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'rate limited' } }) });
    await expect(creditChat('claude-opus-5-6', 'q', '', 5000, 1000, { file: f })).rejects.toThrow(/429/);
    expect(spentThisCycle(new Date(), f)).toBe(0);
  });
  // 再レビュー(grok)[中]: 本体が読めない応答で予約を戻していた（請求されていても帳簿から消えた）。
  it('応答の本体が読めないときは、予約を残す', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    const f = tmp();
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected end of JSON'); } });
    await expect(creditChat('claude-opus-5-6', 'q', '', 5000, 1000, { file: f })).rejects.toThrow();
    expect(spentThisCycle(new Date(), f)).toBeCloseTo(worstCaseUsd('claude-opus-5-6', 1, 1000), 4);
  });
  // 3回目のレビュー(grok)[中]: 成功なのに usage が無い応答で予約を戻していた。
  it('成功で usage が無い応答は、予約を残す', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    const f = tmp();
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'a' }], stop_reason: 'end_turn' }) });
    expect(await creditChat('claude-opus-5-6', 'q', '', 5000, 1000, { file: f })).toBe('a');
    expect(spentThisCycle(new Date(), f)).toBeCloseTo(worstCaseUsd('claude-opus-5-6', 1, 1000), 4);
  });
  // 再レビュー(grok)[低]: 予約と精算の at が別だと、境目をまたいだ精算のマイナスだけが新しいサイクルに入り、残りが増えていた。
  it('精算は予約と同じ at で書く', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    const f = tmp();
    globalThis.fetch = async () => {
      await new Promise((r) => setTimeout(r, 1100));
      return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'a' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }) };
    };
    await creditChat('claude-opus-5-6', 'q', '', 5000, 1000, { file: f });
    const ats = fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l).at);
    expect(ats).toHaveLength(2);
    expect(ats[1]).toBe(ats[0]);
  });
  // 再レビュー(grok)[高]: 別プロセスの会議どうしは判定と予約の間に排他が無かった。
  it('帳簿の lock を別の持ち主が握っている間は、判定も予約もしない', async () => {
    process.env.ANTHROPIC_CREDIT_API_KEY = 'sk-ant-test';
    const f = tmp();
    fs.writeFileSync(f + '.lock', String(process.pid));
    let called = false;
    globalThis.fetch = async () => { called = true; return {}; };
    process.env.CLAUDE_CREDIT_LOCK_WAIT_MS = '1500';
    const t0 = Date.now();
    const p = creditChat('claude-opus-5-6', 'q', '', 5000, 1000, { file: f });
    await expect(p).rejects.toThrow(/lock/);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(1400);
    delete process.env.CLAUDE_CREDIT_LOCK_WAIT_MS;
    expect(called).toBe(false);
    expect(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '').toBe('');
  }, 20000);
  it('lock は終われば消え、古く残った lock は取り直す', () => {
    const f = tmp();
    expect(withLedgerLock(f, () => 7)).toBe(7);
    expect(fs.existsSync(f + '.lock')).toBe(false);
    fs.writeFileSync(f + '.lock', '');
    const old = new Date(Date.now() - 180000);
    fs.utimesSync(f + '.lock', old, old);
    expect(withLedgerLock(f, () => 8)).toBe(8);
  });
  // 3回目のレビュー(grok)[高]: 終わるときにパスで消していたので、他人が取った lock まで消せた。
  it('終わるときに、自分のものでない lock は消さない', () => {
    const f = tmp();
    // 持っている間に lock が別のファイルへ入れ替わった（古いとみなされ他人が取り直した）場合
    withLedgerLock(f, () => { fs.unlinkSync(f + '.lock'); fs.writeFileSync(f + '.lock', 'other'); });
    expect(fs.readFileSync(f + '.lock', 'utf8')).toBe('other');
  });
  it('新しい lock は外さない（期限まで待って呼ばない）', () => {
    const f = tmp();
    fs.writeFileSync(f + '.lock', '');
    process.env.CLAUDE_CREDIT_LOCK_WAIT_MS = '1500';
    try { expect(() => withLedgerLock(f, () => 1)).toThrow(/lock/); } finally { delete process.env.CLAUDE_CREDIT_LOCK_WAIT_MS; }
    expect(fs.existsSync(f + '.lock')).toBe(true);
  }, 20000);
});

// 同[中]: ANTHROPIC_API_KEY と同じモデルのとき、クレジットの席が外れ、統合が帳簿なしの従量の鍵で走っていた。
describe('seatPlan（クレジットの席を優先）', () => {
  it('同じモデルでクレジットが使えるなら、従量の席は立てない', () => {
    expect(seatPlan({ anthroKey: 'k', anthroModel: 'claude-opus-5-6', creditModel: 'claude-opus-5-6', creditWhy: null })).toEqual({ credit: true, anthro: false });
  });
  it('クレジットが使えないときだけ従量の席', () => {
    expect(seatPlan({ anthroKey: 'k', anthroModel: 'claude-opus-5-6', creditModel: 'claude-opus-5-6', creditWhy: '残り' })).toEqual({ credit: false, anthro: true });
  });
  it('モデルが違えば両方・鍵が無ければ従量は無し', () => {
    expect(seatPlan({ anthroKey: 'k', anthroModel: 'claude-opus-5-5', creditModel: 'claude-opus-5-6', creditWhy: null })).toEqual({ credit: true, anthro: true });
    expect(seatPlan({ anthroKey: '', anthroModel: 'claude-opus-5-6', creditModel: 'claude-opus-5-6', creditWhy: null })).toEqual({ credit: true, anthro: false });
  });
});
