import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'src/lib/recordingConsent.js';
const BRIDGE = 'src/lib/youtube/ytMergedIsolation.js';
const KEY_TEXT = /^(?:ytm:)?(?:nls_recording_enabled|nls_recording_consent_v1)$/;
const KEY_HINT = /nls_recording_enabled|nls_recording_consent_v1|KEY_RECORDING|RECORDING_KEYS|ytRecordingStorageKey|nls\.agreeRecordingBoth/;

function walk(node, fn, parent = null) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) walk(n, fn, parent);
    return;
  }
  if (node.type) fn(node, parent);
  for (const [k, v] of Object.entries(node)) {
    if (k !== 'loc' && v && typeof v === 'object') walk(v, fn, node.type ? node : parent);
  }
}

/** 記録のスイッチ・同意のキーを書く(消す)所を探す */
function findWrites(source) {
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, locations: true, allowReturnOutsideFunction: true });
  const names = new Set(['KEY_RECORDING', 'KEY_RECORDING_CONSENT', 'KEY_RECORDING_ENABLED']);
  const lists = new Set(['RECORDING_KEYS']);
  const funcs = new Set(['ytRecordingStorageKey']);

  const isKey = (n) => {
    if (!n) return false;
    if (n.type === 'Literal') return typeof n.value === 'string' && KEY_TEXT.test(n.value);
    if (n.type === 'TemplateLiteral') {
      const last = n.quasis[n.quasis.length - 1]?.value.cooked || '';
      return KEY_TEXT.test(last.replace(/^.*:/, '')) || n.expressions.some(isKey);
    }
    if (n.type === 'BinaryExpression' && n.operator === '+') return isKey(n.right) || isKey(n.left);
    if (n.type === 'Identifier') return names.has(n.name);
    if (n.type === 'MemberExpression' && !n.computed) return names.has(n.property.name);
    if (n.type === 'MemberExpression' && n.computed) return n.object.type === 'Identifier' && lists.has(n.object.name);
    if (n.type === 'CallExpression') {
      const c = n.callee;
      const name = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property.name : '';
      if (funcs.has(name)) return true;
      if (name === 'ytMergedStorageKey') return isKey(n.arguments[0]);
    }
    if (n.type === 'ConditionalExpression') return isKey(n.consequent) || isKey(n.alternate);
    return false;
  };

  // 別名・再エクスポートを追う
  for (let pass = 0; pass < 3; pass++) {
    walk(ast, (n) => {
      if ((n.type === 'ImportSpecifier' || n.type === 'ExportSpecifier') ) {
        const from = n.imported?.name || n.imported?.value || n.local?.name;
        const to = n.type === 'ImportSpecifier' ? n.local.name : (n.exported?.name || n.exported?.value);
        if (names.has(from)) names.add(to);
        if (lists.has(from)) lists.add(to);
        if (funcs.has(from)) funcs.add(to);
      }
      if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init && isKey(n.init)) names.add(n.id.name);
      if (n.type === 'VariableDeclarator' && n.id.type === 'ArrayPattern' && n.init?.type === 'Identifier' && lists.has(n.init.name)) {
        for (const e of n.id.elements) if (e?.type === 'Identifier') names.add(e.name);
      }
      if (n.type === 'ForOfStatement' && n.left.type === 'VariableDeclaration' && n.right.type === 'Identifier' && lists.has(n.right.name)) {
        for (const d of n.left.declarations) if (d.id.type === 'Identifier') names.add(d.id.name);
      }
    });
  }

  const found = [];
  const add = (n, kind) => found.push({ line: n.loc.start.line, kind });
  walk(ast, (n) => {
    if (n.type === 'Property' && !n.shorthand) {
      const key = n.key;
      if ((n.computed && isKey(key)) || (!n.computed && key.type === 'Literal' && isKey(key)) || (!n.computed && key.type === 'Identifier' && KEY_TEXT.test(key.name))) {
        // app/live-view.js の読み取り専用の既定値は呼び出し側で除く
        add(n, 'property');
      }
    }
    if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && n.left.computed && isKey(n.left.property)) add(n, 'assign');
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression') {
      const method = n.callee.computed ? n.callee.property.value : n.callee.property.name;
      if (method === 'remove' || method === 'delete' || method === 'setItem') {
        let hit = false;
        walk(n.arguments[0], (x) => { if (isKey(x)) hit = true; });
        if (hit) add(n, method);
      }
      if (method === 'clear' && /storage|local|area/i.test(source.slice(n.callee.start, n.callee.end))) add(n, 'clear');
    }
    if (n.type === 'Literal' && n.value === 'nls.agreeRecordingBoth') add(n, 'bridge');
  });
  return found;
}

function sourceFiles() {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return [...new Set(out.split('\0').filter(Boolean))].filter((f) => {
    if (!/\.(js|mjs|cjs)$/.test(f)) return false;
    if (/\.(test|spec)\.[cm]?js$/.test(f)) return false;
    if (/^(src|extension-youtube\/src|tsuioku-no-kirameki|mobile|workers)\//.test(f)) return true;
    if (f === 'app/live-view.js') return true;
    return /^extension\/[^/]+\.js$/.test(f);
  });
}

describe('記録のスイッチと同意を書く場所', () => {
  it('共通部品の外から書く所は 0。他サービスの橋も共通部品だけが使う', () => {
    const violations = [];
    const bridge = [];
    let ownerWrites = 0;
    for (const f of sourceFiles()) {
      const abs = path.join(root, f);
      if (!fs.existsSync(abs)) continue;
      const source = fs.readFileSync(abs, 'utf8');
      if (f !== OWNER && f !== BRIDGE && !KEY_HINT.test(source)) continue;
      const writes = findWrites(source);
      for (const w of writes) {
        if (f === OWNER) { ownerWrites++; continue; }
        if (f === BRIDGE && w.kind === 'bridge') { bridge.push(f); continue; }
        if (w.kind === 'clear') {
          if (f === BRIDGE) continue; // 他サービス版の全消去の仕切り(定義だけ)
        }
        if (f === 'app/live-view.js') {
          const line = source.split('\n')[w.line - 1];
          if (/^\s*nls_recording_enabled:\s*false,?\s*$/.test(line) && source.includes('popup の設定キー既定値（dock=liveview 受動ビューで読むだけ。書かない）')) continue;
        }
        violations.push(f + ':' + w.line + ' ' + w.kind);
      }
    }
    expect(violations).toEqual([]);
    expect(ownerWrites).toBeGreaterThan(0);
    expect(bridge).toEqual([BRIDGE]);
  });

  it('共通部品の保存は、すべて鍵の中の tx.write を通る', () => {
    const source = fs.readFileSync(path.join(root, OWNER), 'utf8');
    const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
    const bad = [];
    let writes = 0;
    const visit = (node, stack) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach((n) => visit(n, stack)); return; }
      const next = node.type ? [...stack, node] : stack;
      if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.property?.name === 'set') {
        bad.push({ node, stack });
      }
      for (const v of Object.values(node)) if (v && typeof v === 'object') visit(v, node.type ? next : stack);
    };
    visit(ast, []);
    const bypass = [];
    for (const { node, stack } of bad) {
      const inWrite = stack.some((p) => p.type === 'CallExpression' && p.callee.type === 'MemberExpression' && p.callee.property?.name === 'write' && ['tx', 'inner'].includes(p.callee.object?.name));
      if (!inWrite) bypass.push(node.loc.start.line);
    }
    walk(ast, (n) => {
      if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.property?.name === 'write') {
        writes++;
        if (!['tx', 'inner'].includes(n.callee.object?.name)) bypass.push(n.loc.start.line);
      }
    });
    expect(bypass).toEqual([]);
    expect(writes).toBeGreaterThanOrEqual(6);
  });

  it('検査そのものが、直接の書き込み・別名・削除を見つける', () => {
    expect(findWrites("storage.set({ nls_recording_enabled: true });")).toHaveLength(1);
    expect(findWrites("storage.set({ 'ytm:nls_recording_enabled': true });")).toHaveLength(1);
    expect(findWrites("import { KEY_RECORDING as X } from './a.js'; storage.set({ [X]: true });")).toHaveLength(1);
    expect(findWrites("const y = KEY_RECORDING_CONSENT; const b = {}; b[y] = 'agreed';")).toHaveLength(1);
    expect(findWrites("storage.remove([KEY_RECORDING]);")).toHaveLength(1);
    expect(findWrites("storage.get([KEY_RECORDING]);")).toHaveLength(0);
  });
});
