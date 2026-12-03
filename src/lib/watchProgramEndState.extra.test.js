import { describe, it, expect} from 'vitest';
import {
isWatchProgramEndedText,
shouldRunEndedBulkHarvest,
} from './watchProgramEndState.js';

describe('isWatchProgramEndedText', () => {
describe('終了を示す文言を含む場合に true', () => {
it('「公開終了」を含むと true', () => {
expect(isWatchProgramEndedText('公開終了')).toBe(true);
expect(isWatchProgramEndedText('この番組は公開終了しました')).toBe(true);
});

it('「放送は終了」を含むと true', () => {
expect(isWatchProgramEndedText('放送は終了')).toBe(true);
expect(isWatchProgramEndedText('本日の放送は終了しました')).toBe(true);
});

it('「番組は終了」を含むと true', () => {
expect(isWatchProgramEndedText('番組は終了')).toBe(true);
expect(isWatchProgramEndedText('ご視聴の番組は終了しています')).toBe(true);
});

it('「次回の放送をお楽しみ」を含むと true', () => {
expect(isWatchProgramEndedText('次回の放送をお楽しみ')).toBe(true);
expect(isWatchProgramEndedText('次回の放送をお楽しみに')).toBe(true);
});

it('「タイムシフトでご覧」を含むと true', () => {
expect(isWatchProgramEndedText('タイムシフトでご覧')).toBe(true);
expect(isWatchProgramEndedText('タイムシフトでご覧ください')).toBe(true);
expect(isWatchProgramEndedText('終了しました。タイムシフトでご覧いただけます')).toBe(true);
});

it('「タイムシフトで見」を含むと true', () => {
expect(isWatchProgramEndedText('タイムシフトで見')).toBe(true);
expect(isWatchProgramEndedText('タイムシフトで見られます')).toBe(true);
expect(isWatchProgramEndedText('タイムシフトで見ることができます')).toBe(true);
});

it('前後に空白があっても true', () => {
expect(isWatchProgramEndedText(' 公開終了 ')).toBe(true);
expect(isWatchProgramEndedText('\t\n 放送は終了しました \n')).toBe(true);
expect(isWatchProgramEndedText('　番組は終了　')).toBe(true);
});

it('長い文の途中に含まれていても true', () => {
const longText = `${'あ'.repeat(500)}放送は終了${'い'.repeat(500)}`;
expect(isWatchProgramEndedText(longText)).toBe(true);
});

it('巨大な文の末尾に含まれていても true', () => {
const huge = `${'x'.repeat(10000)}公開終了`;
expect(isWatchProgramEndedText(huge)).toBe(true);
});

it('絵文字や全角文字に囲まれていても true', () => {
expect(isWatchProgramEndedText('🎉公開終了🎉')).toBe(true);
expect(isWatchProgramEndedText('✨ 番組は終了 ✨')).toBe(true);
expect(isWatchProgramEndedText('')).toBe(false);
});
});

describe('終了を示す文言を含まない場合に false', () => {
it('「タイムシフト」だけでは false', () => {
expect(isWatchProgramEndedText('タイムシフト')).toBe(false);
});

it('「タイムシフト視聴」などでは false', () => {
expect(isWatchProgramEndedText('タイムシフト視聴')).toBe(false);
expect(isWatchProgramEndedText('タイムシフト視聴ページ')).toBe(false);
expect(isWatchProgramEndedText('タイムシフト対応')).toBe(false);
expect(isWatchProgramEndedText('タイムシフトで再生')).toBe(false);
expect(isWatchProgramEndedText('タイムシフトで')).toBe(false);
});

it('部分的に似た文言では false', () => {
expect(isWatchProgramEndedText('公開終')).toBe(false);
expect(isWatchProgramEndedText('放送は終')).toBe(false);
expect(isWatchProgramEndedText('番組は終')).toBe(false);
expect(isWatchProgramEndedText('次回の放送をお楽')).toBe(false);
expect(isWatchProgramEndedText('タイムシフトでご')).toBe(false);
});

it('通常の文では false', () => {
expect(isWatchProgramEndedText('配信中です')).toBe(false);
expect(isWatchProgramEndedText('まもなく開始します')).toBe(false);
expect(isWatchProgramEndedText('サンプルコメント 123')).toBe(false);
});

it('巨大な文でも対象文言がなければ false', () => {
expect(isWatchProgramEndedText('あ'.repeat(10000))).toBe(false);
expect(isWatchProgramEndedText('タイムシフト'.repeat(2000))).toBe(false);
});

it('絵文字・全角文字だけでは false', () => {
expect(isWatchProgramEndedText('🎉🎉🎉')).toBe(false);
expect(isWatchProgramEndedText('ＡＢＣ１２３')).toBe(false);
expect(isWatchProgramEndedText('　')).toBe(false);
});
});

describe('異常な入力で false', () => {
it('null / undefined / 空文字 / 空白だけは false', () => {
expect(isWatchProgramEndedText(null)).toBe(false);
expect(isWatchProgramEndedText(undefined)).toBe(false);
expect(isWatchProgramEndedText('')).toBe(false);
expect(isWatchProgramEndedText(' ')).toBe(false);
expect(isWatchProgramEndedText(' \t\n\r ')).toBe(false);
});

it('数値では false', () => {
expect(isWatchProgramEndedText(0)).toBe(false);
expect(isWatchProgramEndedText(123)).toBe(false);
expect(isWatchProgramEndedText(-1)).toBe(false);
expect(isWatchProgramEndedText(NaN)).toBe(false);
});

it('真偽値・オブジェクト・配列では false', () => {
expect(isWatchProgramEndedText(true)).toBe(false);
expect(isWatchProgramEndedText(false)).toBe(false);
expect(isWatchProgramEndedText({})).toBe(false);
expect(isWatchProgramEndedText([])).toBe(false);
});
});
});

describe('shouldRunEndedBulkHarvest', () => {
const base = {
recording: true,
liveId: 'live-sample-001',
locationAllows: true,
endedDetected: true,
lastTriggeredLiveId: null,
};

describe('実行すべき場合に true', () => {
it('全条件が揃い lastTriggeredLiveId が null なら true', () => {
expect(shouldRunEndedBulkHarvest({...base})).toBe(true);
});

it('lastTriggeredLiveId が undefined なら true', () => {
expect(
shouldRunEndedBulkHarvest({...base, lastTriggeredLiveId: undefined}),
).toBe(true);
});

it('lastTriggeredLiveId が空文字なら true', () => {
expect(
shouldRunEndedBulkHarvest({...base, lastTriggeredLiveId: ''}),
).toBe(true);
expect(
shouldRunEndedBulkHarvest({...base, lastTriggeredLiveId: ' '}),
).toBe(true);
});

it('lastTriggeredLiveId と liveId が違えば true', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
lastTriggeredLiveId: 'live-sample-002',
}),
).toBe(true);
});

it('liveId の前後空白を落とした結果が last と違えば true', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: ' live-sample-001 ',
lastTriggeredLiveId: 'live-sample-002',
}),
).toBe(true);
});

it('大文字小文字が違えば別の liveId として true', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: 'Live-Sample-001',
lastTriggeredLiveId: 'live-sample-001',
}),
).toBe(true);
});

it('絵文字を含む liveId が last と違えば true', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: '🎉live-001',
lastTriggeredLiveId: 'live-001',
}),
).toBe(true);
});

it('全角文字を含む liveId が last と違えば true', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: 'ｌｉｖｅー００１',
lastTriggeredLiveId: 'live-001',
}),
).toBe(true);
});

it('巨大な liveId が last と違えば true', () => {
const hugeId = `live-${'a'.repeat(10000)}`;
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: hugeId,
lastTriggeredLiveId: 'live-sample-001',
}),
).toBe(true);
});

it('数値の liveId は文字列化され空でなければ true になり得る', () => {
expect(
shouldRunEndedBulkHarvest({...base, liveId: 12345}),
).toBe(true);
});
});

describe('いずれかの前提条件が偽なら false', () => {
it('recording が偽なら false', () => {
expect(
shouldRunEndedBulkHarvest({...base, recording: false}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({...base, recording: undefined}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({...base, recording: null}),
).toBe(false);
});

it('locationAllows が偽なら false', () => {
expect(
shouldRunEndedBulkHarvest({...base, locationAllows: false}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({...base, locationAllows: undefined}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({...base, locationAllows: null}),
).toBe(false);
});

it('endedDetected が偽なら false', () => {
expect(
shouldRunEndedBulkHarvest({...base, endedDetected: false}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({...base, endedDetected: undefined}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({...base, endedDetected: null}),
).toBe(false);
});

it('複数が同時に偽でも false', () => {
expect(
shouldRunEndedBulkHarvest({
recording: false,
liveId: 'live-sample-001',
locationAllows: false,
endedDetected: false,
lastTriggeredLiveId: null,
}),
).toBe(false);
});
});

describe('liveId が空なら false', () => {
it('空文字 / 空白だけ / null / undefined は false', () => {
expect(shouldRunEndedBulkHarvest({...base, liveId: ''})).toBe(false);
expect(shouldRunEndedBulkHarvest({...base, liveId: ' '})).toBe(false);
expect(shouldRunEndedBulkHarvest({...base, liveId: ' \t\n '})).toBe(
false,
);
expect(shouldRunEndedBulkHarvest({...base, liveId: '　'})).toBe(false);
expect(shouldRunEndedBulkHarvest({...base, liveId: null})).toBe(false);
expect(shouldRunEndedBulkHarvest({...base, liveId: undefined})).toBe(
false,
);
});

it('liveId が 0 の場合は文字列化前の falsy で空扱いになり false', () => {
expect(shouldRunEndedBulkHarvest({...base, liveId: 0})).toBe(false);
});
});

describe('既に同じ liveId で実行済みなら false', () => {
it('lastTriggeredLiveId と liveId が同じなら false', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
lastTriggeredLiveId: 'live-sample-001',
}),
).toBe(false);
});

it('前後空白を落として同じなら false', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: ' live-sample-001 ',
lastTriggeredLiveId: 'live-sample-001',
}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: 'live-sample-001',
lastTriggeredLiveId: ' live-sample-001 ',
}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: '\t live-sample-001 \n',
lastTriggeredLiveId: ' live-sample-001 ',
}),
).toBe(false);
});

it('絵文字を含む liveId が last と同じなら false', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: '🎉live-001',
lastTriggeredLiveId: '🎉live-001',
}),
).toBe(false);
});

it('巨大な liveId が last と同じなら false', () => {
const hugeId = `live-${'a'.repeat(10000)}`;
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: hugeId,
lastTriggeredLiveId: hugeId,
}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: ` ${hugeId} `,
lastTriggeredLiveId: hugeId,
}),
).toBe(false);
});

it('数値の lastTriggeredLiveId は文字列化して比較される', () => {
expect(
shouldRunEndedBulkHarvest({
...base,
liveId: '12345',
lastTriggeredLiveId: 12345,
}),
).toBe(false);
});
});

describe('異常な入力で false', () => {
it('p が null / undefined なら false', () => {
expect(shouldRunEndedBulkHarvest(null)).toBe(false);
expect(shouldRunEndedBulkHarvest(undefined)).toBe(false);
});

it('p が空オブジェクトなら false', () => {
expect(shouldRunEndedBulkHarvest({})).toBe(false);
});

it('p が空文字・数値・真偽値でも false', () => {
expect(shouldRunEndedBulkHarvest('')).toBe(false);
expect(shouldRunEndedBulkHarvest(0)).toBe(false);
expect(shouldRunEndedBulkHarvest(123)).toBe(false);
expect(shouldRunEndedBulkHarvest(true)).toBe(false);
expect(shouldRunEndedBulkHarvest(false)).toBe(false);
});

it('必須フィールドが欠けていれば false', () => {
expect(
shouldRunEndedBulkHarvest({
locationAllows: true,
endedDetected: true,
liveId: 'live-sample-001',
lastTriggeredLiveId: null,
}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({
recording: true,
endedDetected: true,
liveId: 'live-sample-001',
lastTriggeredLiveId: null,
}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({
recording: true,
locationAllows: true,
liveId: 'live-sample-001',
lastTriggeredLiveId: null,
}),
).toBe(false);
expect(
shouldRunEndedBulkHarvest({
recording: true,
locationAllows: true,
endedDetected: true,
lastTriggeredLiveId: null,
}),
).toBe(false);
});
});
});