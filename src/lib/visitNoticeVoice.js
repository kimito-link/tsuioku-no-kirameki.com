/**
 * 来場のお知らせ(「「○○」が好きな1人が来場しました」)を声にしない決まり。
 *
 * 会場は席(発言した人)に結び付かない行を吹き出さず、読まない(venueSpeech.js venueSpeakerKey)。
 *   来場のお知らせは人の付かない行なので、会場では読まれない。コメビュとスマホへ送る声は
 *   本文があれば読んでいたので、同じ決まり(人の付かない来場の文は読まない)をここに一つだけ置く。
 * 一覧・記録には今までどおり残す(読むかどうかだけの決まり・保存した行は書き換えない)。
 */
import { niconicoArrivalSentence } from './arrivalNoticeRows.js';
import { venueSpeakerKey } from './venueSpeech.js';

/**
 * 声にしない来場のお知らせか。保存行・コメビュの一覧の1件・スマホへの鏡の行のどれでも見られる。
 * @param {{ text?: unknown, userId?: unknown, name?: unknown, nickname?: unknown, ytPlatform?: unknown }|null|undefined} row
 * @returns {boolean}
 */
export function isUnvoicedVisitNotice(row) {
  if (!row || typeof row !== 'object' || !niconicoArrivalSentence(row)) return false;
  const name = String(row.name ?? '').trim() || String(row.nickname ?? '').trim();
  return !venueSpeakerKey({ userId: String(row.userId ?? ''), name });
}
