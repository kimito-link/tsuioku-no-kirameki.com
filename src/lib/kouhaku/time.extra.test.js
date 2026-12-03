import { describe, it, expect} from 'vitest';
import {
JST_OFFSET_MS,
pad,
jstParts,
jstMinutesOfDay,
formatJstDateTime,
parseOfficialUpdateAt,
} from './time.js';

describe('JST_OFFSET_MS', () => {
it('is exactly 9 hours in milliseconds', () => {
expect(JST_OFFSET_MS).toBe(32400000);
expect(JST_OFFSET_MS).toBe(9 * 60 * 60 * 1000);
});
});

describe('pad', () => {
it('pads 0 and single digits to 2 chars', () => {
expect(pad(0)).toBe('00');
expect(pad(1)).toBe('01');
expect(pad(5)).toBe('05');
expect(pad(9)).toBe('09');
});

it('leaves 2-digit values unchanged', () => {
expect(pad(10)).toBe('10');
expect(pad(59)).toBe('59');
expect(pad(99)).toBe('99');
});

it('leaves 3 or more digits unchanged (no truncation)', () => {
expect(pad(100)).toBe('100');
expect(pad(123)).toBe('123');
expect(pad(12345)).toBe('12345');
});

it('does not pad negative values whose string is already 2+ chars', () => {
expect(pad(-1)).toBe('-1');
expect(pad(-9)).toBe('-9');
expect(pad(-10)).toBe('-10');
expect(pad(-123)).toBe('-123');
});

it('stringifies non-number inputs first', () => {
expect(pad('')).toBe('00');
expect(pad('7')).toBe('07');
expect(pad('12')).toBe('12');
expect(pad(null)).toBe('null');
expect(pad(undefined)).toBe('undefined');
expect(pad(NaN)).toBe('NaN');
expect(pad(1.5)).toBe('1.5');
});

it('pads full-width / emoji strings by UTF-16 length, not display width', () => {
expect(pad('あ')).toBe('0あ');
expect(pad('あい')).toBe('あい');
// '🎉' is 2 UTF-16 code units, so no padding is added
expect(pad('🎉')).toBe('🎉');
});
});

describe('jstParts', () => {
it('returns JST parts for a JST midnight instant', () => {
expect(jstParts(new Date('2025-01-01T00:00:00+09:00'))).toEqual({
year: 2025,
month: 1,
day: 1,
hour: 0,
minute: 0,
second: 0,
});
});

it('shifts a UTC instant forward by 9 hours', () => {
expect(jstParts(new Date('1970-01-01T00:00:00Z'))).toEqual({
year: 1970,
month: 1,
day: 1,
hour: 9,
minute: 0,
second: 0,
});
});

it('rolls over day / month / year at the JST boundary', () => {
expect(jstParts(new Date('2024-12-31T14:59:59Z'))).toEqual({
year: 2024,
month: 12,
day: 31,
hour: 23,
minute: 59,
second: 59,
});
expect(jstParts(new Date('2024-12-31T15:00:00Z'))).toEqual({
year: 2025,
month: 1,
day: 1,
hour: 0,
minute: 0,
second: 0,
});
});

it('keeps leap day and time fields intact', () => {
expect(jstParts(new Date('2024-02-29T12:34:56+09:00'))).toEqual({
year: 2024,
month: 2,
day: 29,
hour: 12,
minute: 34,
second: 56,
});
});

it('returns NaN fields for an invalid Date', () => {
const parts = jstParts(new Date('not-a-date'));
expect(parts.year).toBeNaN();
expect(parts.month).toBeNaN();
expect(parts.day).toBeNaN();
expect(parts.hour).toBeNaN();
expect(parts.minute).toBeNaN();
expect(parts.second).toBeNaN();
});
});

describe('jstMinutesOfDay', () => {
it('is 0 at JST 00:00 and counts up within the day', () => {
expect(jstMinutesOfDay(new Date('2025-01-01T00:00:00+09:00'))).toBe(0);
expect(jstMinutesOfDay(new Date('2025-01-01T00:01:00+09:00'))).toBe(1);
expect(jstMinutesOfDay(new Date('2025-01-01T00:59:00+09:00'))).toBe(59);
expect(jstMinutesOfDay(new Date('2025-01-01T01:00:00+09:00'))).toBe(60);
expect(jstMinutesOfDay(new Date('2025-01-01T12:34:00+09:00'))).toBe(754);
});

it('is 1439 at JST 23:59', () => {
expect(jstMinutesOfDay(new Date('2025-01-01T23:59:00+09:00'))).toBe(1439);
});

it('wraps around JST midnight when given UTC instants', () => {
// 15:00 UTC = 00:00 JST next day
expect(jstMinutesOfDay(new Date('2024-12-31T15:00:00Z'))).toBe(0);
expect(jstMinutesOfDay(new Date('2024-12-31T14:59:00Z'))).toBe(1439);
expect(jstMinutesOfDay(new Date('2025-01-01T15:00:00Z'))).toBe(0);
expect(jstMinutesOfDay(new Date('2025-06-15T00:30:00Z'))).toBe(570);
});

it('ignores seconds', () => {
expect(jstMinutesOfDay(new Date('2025-01-01T00:00:59+09:00'))).toBe(0);
expect(jstMinutesOfDay(new Date('2025-01-01T23:59:59+09:00'))).toBe(1439);
});

it('returns NaN for an invalid Date', () => {
expect(jstMinutesOfDay(new Date(''))).toBeNaN();
expect(jstMinutesOfDay(new Date('invalid'))).toBeNaN();
});
});

describe('formatJstDateTime', () => {
it('formats JST instants with unpadded month/day and padded hour/minute', () => {
expect(formatJstDateTime('2025-01-01T00:00:00+09:00')).toBe('2025年1月1日 00:00');
expect(formatJstDateTime('2025-01-02T03:04:00+09:00')).toBe('2025年1月2日 03:04');
expect(formatJstDateTime('2025-12-31T23:59:00+09:00')).toBe('2025年12月31日 23:59');
});

it('converts UTC instants to JST before formatting', () => {
expect(formatJstDateTime('2025-01-01T00:00:00Z')).toBe('2025年1月1日 09:00');
expect(formatJstDateTime('2024-12-31T15:00:00Z')).toBe('2025年1月1日 00:00');
expect(formatJstDateTime('2025-01-01T14:59:00Z')).toBe('2025年1月1日 23:59');
expect(formatJstDateTime('2025-01-01T15:00:00Z')).toBe('2025年1月2日 00:00');
});

it('formats leap day', () => {
expect(formatJstDateTime('2024-02-29T12:00:00+09:00')).toBe('2024年2月29日 12:00');
});

it('renders NaN fields for unparseable input', () => {
expect(formatJstDateTime('')).toBe('NaN年NaN月NaN日 NaN:NaN');
expect(formatJstDateTime('not-a-date')).toBe('NaN年NaN月NaN日 NaN:NaN');
expect(formatJstDateTime(undefined)).toBe('NaN年NaN月NaN日 NaN:NaN');
expect(formatJstDateTime('２０２５年１月１日')).toBe('NaN年NaN月NaN日 NaN:NaN');
});

it('treats null as the epoch (new Date(null))', () => {
expect(formatJstDateTime(null)).toBe('1970年1月1日 09:00');
});
});

describe('parseOfficialUpdateAt', () => {
const fetchedNov2025 = new Date('2025-11-21T16:00:00+09:00');

it('accepts single-digit fields and zero-pads the ISO output', () => {
expect(
parseOfficialUpdateAt('1月2日（木）3時4分頃更新分', new Date('2025-01-10T00:00:00+09:00')),
).toBe('2025-01-02T03:04:00+09:00');
});

it('accepts 00:00 and 23:59', () => {
expect(
parseOfficialUpdateAt('6月15日（日）0時0分頃更新分', new Date('2025-06-15T12:00:00+09:00')),
).toBe('2025-06-15T00:00:00+09:00');
expect(
parseOfficialUpdateAt('6月15日（日）23時59分頃更新分', new Date('2025-06-15T12:00:00+09:00')),
).toBe('2025-06-15T23:59:00+09:00');
});

it('matches inside surrounding text and does not require the suffix', () => {
expect(parseOfficialUpdateAt('11月22日（土）9時5分です🎉', fetchedNov2025)).toBe(
'2025-11-22T09:05:00+09:00',
);
expect(parseOfficialUpdateAt('11月22日（土）9時5分', fetchedNov2025)).toBe(
'2025-11-22T09:05:00+09:00',
);
});

it('passes even when the weekday kanji does not match the real weekday', () => {
// 2025-01-01 was a Wednesday, but the implementation only checks the shape.
expect(
parseOfficialUpdateAt('1月1日（月）0時0分頃更新分', new Date('2025-01-02T00:00:00+09:00')),
).toBe('2025-01-01T00:00:00+09:00');
expect(
parseOfficialUpdateAt('1月1日（日）0時0分頃更新分', new Date('2025-01-02T00:00:00+09:00')),
).toBe('2025-01-01T00:00:00+09:00');
});

it('uses the previous year for a December label fetched in January', () => {
expect(
parseOfficialUpdateAt('12月31日（火）23時59分頃更新分', new Date('2025-01-01T00:00:00+09:00')),
).toBe('2024-12-31T23:59:00+09:00');
expect(
parseOfficialUpdateAt('12月1日（日）0時0分頃更新分', new Date('2025-01-15T12:00:00+09:00')),
).toBe('2024-12-01T00:00:00+09:00');
});

it('uses the next year for a January label fetched in December', () => {
expect(
parseOfficialUpdateAt('1月1日（木）0時0分頃更新分', new Date('2025-12-31T23:59:00+09:00')),
).toBe('2026-01-01T00:00:00+09:00');
expect(
parseOfficialUpdateAt('1月31日（土）12時30分頃更新分', new Date('2025-12-01T12:00:00+09:00')),
).toBe('2026-01-31T12:30:00+09:00');
});

it('does not adjust the year for other month combinations', () => {
expect(
parseOfficialUpdateAt('12月25日（木）10時0分頃更新分', new Date('2025-02-01T00:00:00+09:00')),
).toBe('2025-12-25T10:00:00+09:00');
expect(
parseOfficialUpdateAt('1月25日（土）10時0分頃更新分', new Date('2025-11-01T00:00:00+09:00')),
).toBe('2025-01-25T10:00:00+09:00');
});

it('decides the fetched month in JST, not UTC, for the year crossing', () => {
// 2024-12-31T16:00Z is already 2025-01-01 01:00 in JST.
expect(
parseOfficialUpdateAt('12月31日（火）12時0分頃更新分', new Date('2024-12-31T16:00:00Z')),
).toBe('2024-12-31T12:00:00+09:00');
// 2025-12-31T15:00Z is already 2026-01-01 00:00 in JST, so no +1 for January.
expect(
parseOfficialUpdateAt('1月1日（木）12時0分頃更新分', new Date('2025-12-31T15:00:00Z')),
).toBe('2026-01-01T12:00:00+09:00');
});

it('accepts Feb 29 in a leap year and rejects it in a non-leap year', () => {
expect(
parseOfficialUpdateAt('2月29日（木）12時0分頃更新分', new Date('2024-03-01T00:00:00+09:00')),
).toBe('2024-02-29T12:00:00+09:00');
expect(
parseOfficialUpdateAt('2月29日（土）12時0分頃更新分', new Date('2025-03-01T00:00:00+09:00')),
).toBeNull();
// Fetched in December of a leap year: still that same (leap) year.
expect(
parseOfficialUpdateAt('2月29日（木）12時0分頃更新分', new Date('2024-12-01T00:00:00+09:00')),
).toBe('2024-02-29T12:00:00+09:00');
});

it('rejects impossible days that would roll into the next month', () => {
const fetched = new Date('2025-05-10T00:00:00+09:00');
expect(parseOfficialUpdateAt('4月31日（木）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('2月30日（日）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('2月31日（月）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('6月31日（火）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('9月31日（水）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月30日（日）10時0分頃更新分', fetchedNov2025)).toBe(
'2025-11-30T10:00:00+09:00',
);
expect(parseOfficialUpdateAt('1月31日（金）10時0分頃更新分', fetched)).toBe(
'2025-01-31T10:00:00+09:00',
);
});

it('rejects out-of-range month / day / hour / minute', () => {
const fetched = fetchedNov2025;
expect(parseOfficialUpdateAt('0月10日（金）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('13月10日（金）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('99月10日（金）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月0日（金）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月32日（土）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月99日（土）10時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月21日（金）24時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月21日（金）99時0分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月21日（金）23時60分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月21日（金）0時99分頃更新分', fetched)).toBeNull();
});

it('rejects labels with no match: null / undefined / empty / non-date text', () => {
const fetched = fetchedNov2025;
expect(parseOfficialUpdateAt(null, fetched)).toBeNull();
expect(parseOfficialUpdateAt(undefined, fetched)).toBeNull();
expect(parseOfficialUpdateAt('', fetched)).toBeNull();
expect(parseOfficialUpdateAt(' ', fetched)).toBeNull();
expect(parseOfficialUpdateAt(0, fetched)).toBeNull();
expect(parseOfficialUpdateAt('更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('テスト🎉テスト', fetched)).toBeNull();
expect(parseOfficialUpdateAt('2025-11-21 15:55', fetched)).toBeNull();
});

it('rejects half-width parentheses, full-width digits, and wrong weekday shapes', () => {
const fetched = fetchedNov2025;
expect(parseOfficialUpdateAt('11月22日(土)15時55分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月22日（土)15時55分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('１１月２２日（土）１５時５５分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月22日（猫）15時55分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月22日（曜）15時55分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月22日土15時55分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月22日（土）15時555分頃更新分', fetched)).toBeNull();
expect(parseOfficialUpdateAt('11月22日（土）123時55分頃更新分', fetched)).toBeNull();
});

it('returns null when fetchedAt is an invalid Date', () => {
expect(parseOfficialUpdateAt('11月22日（土）15時55分頃更新分', new Date('invalid'))).toBeNull();
});
});
