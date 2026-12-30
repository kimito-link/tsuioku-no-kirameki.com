import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const venueSrc = fs
  .readFileSync(path.join(root, 'extension/venueBar.js'), 'utf8')
  .replace(/\r\n/g, '\n');
/**
 * ★v0.1.1280: 会場の鏡受け入れが【必ず関所を通る】ことを配線レベルで固定する。
 *
 *   受け入れ点は2箇所(開時 catch-up / onChanged)。どちらか片方を素の代入に戻すと、
 *   その経路だけ段別の不変条件が効かなくなる=「経路によって画面の法が変わる」状態が復活する。
 *   存在の断言では片方だけ壊す変異を通すため【数で断言】する
 *   ([[wiring-test-must-assert-counts-2026-08-04]])。
 */
describe('会場の鏡受け入れは関所を通る', () => {
  it('★acceptLaneMirrorSnapshot の出現は4回(定義1 + 受け入れ点3)', () => {
    /*
     * ★v0.1.1300: catch-up が【配信ごとキー(v2) → 旧キー】の2段になったので受け入れ点が
     *   1つ増えた(2→3)。数で断言する意味は変わらない=どの経路も関所を通ることの担保。
     */
    const hits = venueSrc.match(/acceptLaneMirrorSnapshot\(/g) || [];
    expect(hits.length).toBe(4);
  });

  it('★catch-up 経路が関所を通る(v2 優先・旧キー fallback の両方)', () => {
    // アンカーを前後まで固定する。緩めると別の代入に化けても素通りする
    // ([[mutation-test-needs-anchored-regex-2026-08-05]])。
    // ★v2 を先に試し、無ければ旧キー。順序まで固定する(逆にすると他配信の鏡を掴む)。
    expect(venueSrc).toMatch(
      /const snap =\s*\n\s*\(_mirrorKey \? acceptLaneMirrorSnapshot\(bag\?\.\[_mirrorKey\]\) : null\) \|\|\s*\n\s*acceptLaneMirrorSnapshot\(bag\?\.\[KEY_LANE_MIRROR\]\);/
    );
  });

  it('★onChanged 経路(mirrorChange.newValue)が関所を通る', () => {
    expect(venueSrc).toMatch(
      /const accepted = acceptLaneMirrorSnapshot\(mirrorChange\.newValue\);/
    );
  });

  it('★関所は契約モジュールの sanitize を呼ぶ(自前判定に化けていない)', () => {
    expect(venueSrc).toContain("from '../lib/laneMirrorContract.js'");
    expect(venueSrc).toMatch(/const r = sanitizeLaneMirrorForRead\(rawSnap\);/);
  });
});

describe('横の欄を閉じている間の会場', () => {
  it('書かれなくなった鏡の段には、会場の記録から後から来た人を足す', () => {
    expect(venueSrc).toMatch(/lanePaintSnap && !mirrorMissesSeats && !isLaneMirrorStopped\(lanePaintSnap, Date\.now\(\)\) \? null : bucketVenueLaneSeats\(/);
    expect(venueSrc).toMatch(/ownLaneBuckets \? appendLateLaneItems\(mirrorLaneBuckets, ownLaneBuckets\) : mirrorLaneBuckets/);
  });
});
