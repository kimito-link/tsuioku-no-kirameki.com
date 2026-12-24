// 重さの計器(measure-*-load.mjs)で共用: 顔画像を本物に近い形(64x64 の JPEG)で配る(MEASURE_FAKE_AVATAR=1)。
//   クラウドからは顔画像の置き場に届かず、全員が代わりの絵になる。代わりの絵は1枚ずつ後から差し替わるので、
//   本物の配信には無い描き直しがずっと続き、別の所が重く見える(2026-12-24 に YouTube 会場で確認)。
export const FAKE_FACE_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCABAAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDVoooriO8KKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//9k=', 'base64');
const on = process.env.MEASURE_FAKE_AVATAR === '1';

/** @param {import('playwright').BrowserContext} context */
export async function serveFakeYtFaces(context) {
  if (!on) return;
  await context.route(/^https:\/\/yt[34]\.(ggpht|googleusercontent)\.com\//, (route) => route.fulfill({
    contentType: 'image/jpeg',
    headers: { 'access-control-allow-origin': '*', 'cache-control': 'max-age=3600' },
    body: FAKE_FACE_JPEG,
  }));
}

/** 種まきの人 u の顔の URL の前後(ページの中へ渡して `${a}${u}${b}` で使う)。配らないときは null。 */
export const fakeYtFaceParts = on ? ['https://yt3.ggpht.com/ytc/bench', '=s88-c-k-c0x00ffffff-no-rj'] : null;
