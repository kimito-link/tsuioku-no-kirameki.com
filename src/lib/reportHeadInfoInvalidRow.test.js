import { expect, it } from 'vitest';
import { buildReportLinkRows, buildReportMetaRows, buildReportNoopenerRows, buildReportScriptRows } from './reportHeadInfoRowsHtml.js';

it.each([
  ['link', buildReportLinkRows, { rel: 'icon', href: 'a.png' }],
  ['meta', buildReportMetaRows, { key: 'author', value: 'テスト' }],
  ['script', buildReportScriptRows, { src: 'a.js' }],
  ['noopener', buildReportNoopenerRows, { text: '詳細', href: 'https://example.com' }]
])('HTMLレポートの%s情報に壊れた行があっても前後の行を残す', (_, render, first) => {
  const last = { ...first, href: 'b', value: 'b', src: 'b' };
  expect(render([first, null, last])).toEqual(render([first, last]));
});
