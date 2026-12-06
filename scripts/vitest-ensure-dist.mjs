import { ensureDistFresh } from './ensure-dist-fresh.mjs';

/**
 * Vitest globalSetup: dist 依存テストが古い/未生成の dist を読まないよう、
 * テスト開始前に作業ツリーの dist 鮮度を確認し、必要なら build する。
 * build 失敗時は例外を投げてテスト全体を赤にする。
 */
export default function setup() {
  ensureDistFresh();
}
