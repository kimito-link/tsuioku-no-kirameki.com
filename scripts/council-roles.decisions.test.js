// お題の分類の1番手 Gemini Decisions API（2026-12-07）の回帰テスト。
// 守ること: 自信不足・知らないキー・エラー・429・キー無し・COUNCIL_DECISIONS=0 は null（＝従来の鎖へ落ちる）。
//  送るのはお題の文だけ（1200字まで）。カテゴリの説明は CATEGORIES が正本。
import { describe, it, expect } from "vitest";
import { classifyByDecisions, parseDecision, decisionsBody, CATEGORIES, DECISIONS_MIN_CONF } from "./council-roles.mjs";

const ok = (choice, confidence) => async () => ({ ok: true, json: async () => ({ answers: { category: { choice, confidence } } }) });

describe("parseDecision", () => {
  it("自信が足りれば採る", () => {
    expect(parseDecision({ answers: { category: { choice: "design", confidence: 0.9 } } })).toEqual({ category: "design", confidence: 0.9 });
  });
  it("自信不足・知らないキー・壊れた応答は null", () => {
    expect(parseDecision({ answers: { category: { choice: "design", confidence: DECISIONS_MIN_CONF - 0.11 } } })).toBeNull();
    expect(parseDecision({ answers: { category: { choice: "poem", confidence: 0.99 } } })).toBeNull();
    expect(parseDecision({})).toBeNull();
  });
});

describe("decisionsBody", () => {
  it("お題の文だけを1200字まで送り、カテゴリは CATEGORIES の hint", () => {
    const b = decisionsBody("あ".repeat(2000));
    expect(b.input.length).toBe(1200);
    expect(Object.keys(b.questions.category.criteria)).toEqual(Object.keys(CATEGORIES));
    expect(b.questions.category.criteria.fact).toBe(CATEGORIES.fact.hint);
  });
});

describe("classifyByDecisions", () => {
  it("使えるときはカテゴリを返す", async () => {
    expect(await classifyByDecisions("x", { key: "k", env: {}, fetchImpl: ok("code", 0.97) })).toEqual({ category: "code", confidence: 0.97 });
  });
  it("キー無し・止めた・429・例外は null", async () => {
    expect(await classifyByDecisions("x", { key: "", env: {}, fetchImpl: ok("code", 0.97) })).toBeNull();
    expect(await classifyByDecisions("x", { key: "k", env: { COUNCIL_DECISIONS: "0" }, fetchImpl: ok("code", 0.97) })).toBeNull();
    expect(await classifyByDecisions("x", { key: "k", env: {}, fetchImpl: async () => ({ ok: false, status: 429 }) })).toBeNull();
    expect(await classifyByDecisions("x", { key: "k", env: {}, fetchImpl: async () => { throw new Error("net"); } })).toBeNull();
  });
});
