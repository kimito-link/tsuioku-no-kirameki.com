import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { lua, lauxlib, lualib, to_luastring, to_jsstring } from 'fengari';

/** billingApi.js に書いてある、比べて書くスクリプトの文字列をそのまま取り出す */
function casScript() {
  const src = readFileSync(new URL('./billingApi.js', import.meta.url), 'utf8');
  const m = src.match(/const CAS_SCRIPT =\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/);
  if (!m) throw new Error('CAS_SCRIPT not found');
  return JSON.parse(m[1].startsWith("'") ? JSON.stringify(m[1].slice(1, -1)) : m[1]);
}

/**
 * 本物の Lua（fengari）でスクリプトを動かす。redis.call だけ Redis と同じ動きの代わりを置く。
 * 構文が誤っていれば、Redis の EVAL と同じく読み込みの時点で失敗する。
 */
function runLua(script, keys, argv, store) {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  const call = (L2) => {
    const cmd = to_jsstring(lua.lua_tostring(L2, 1)).toUpperCase();
    const key = to_jsstring(lua.lua_tostring(L2, 2));
    if (cmd === 'GET') {
      if (store.has(key)) lua.lua_pushstring(L2, to_luastring(store.get(key)));
      else lua.lua_pushboolean(L2, false);
      return 1;
    }
    if (cmd === 'SET') {
      store.set(key, to_jsstring(lua.lua_tostring(L2, 3)));
      lua.lua_pushstring(L2, to_luastring('OK'));
      return 1;
    }
    if (cmd === 'EXISTS') {
      lua.lua_pushinteger(L2, store.has(key) ? 1 : 0);
      return 1;
    }
    return lauxlib.luaL_error(L2, to_luastring('unsupported ' + cmd));
  };
  lua.lua_newtable(L);
  lua.lua_pushjsfunction(L, call);
  lua.lua_setfield(L, -2, to_luastring('call'));
  lua.lua_setglobal(L, to_luastring('redis'));
  lua.lua_newtable(L);
  keys.forEach((k, i) => { lua.lua_pushstring(L, to_luastring(k)); lua.lua_seti(L, -2, i + 1); });
  lua.lua_setglobal(L, to_luastring('KEYS'));
  lua.lua_newtable(L);
  argv.forEach((k, i) => { lua.lua_pushstring(L, to_luastring(k)); lua.lua_seti(L, -2, i + 1); });
  lua.lua_setglobal(L, to_luastring('ARGV'));
  if (lauxlib.luaL_loadstring(L, to_luastring(script)) !== lua.LUA_OK) {
    throw new Error('compile: ' + to_jsstring(lua.lua_tostring(L, -1)));
  }
  if (lua.lua_pcall(L, 0, 1, 0) !== lua.LUA_OK) {
    throw new Error('run: ' + to_jsstring(lua.lua_tostring(L, -1)));
  }
  return lua.lua_tointeger(L, -1);
}

describe('比べて書くスクリプトは、本物の Lua として動く', () => {
  it('読んだときの中身と同じなら書く', () => {
    const store = new Map([['billing:acct:a1', '{"status":"active"}']]);
    expect(runLua(casScript(), ['billing:acct:a1'], ['{"status":"active"}', '{"status":"next"}'], store)).toBe(1);
    expect(store.get('billing:acct:a1')).toBe('{"status":"next"}');
  });

  it('読んだあとで書き換わっていたら書かない', () => {
    const store = new Map([['billing:acct:a1', '{"status":"canceled"}']]);
    expect(runLua(casScript(), ['billing:acct:a1'], ['{"status":"active"}', '{"status":"next"}'], store)).toBe(0);
    expect(store.get('billing:acct:a1')).toBe('{"status":"canceled"}');
  });

  it('まだ台帳が無く、読んだときも無かったなら書く', () => {
    const store = new Map();
    expect(runLua(casScript(), ['billing:acct:a1'], ['', '{"status":"active"}'], store)).toBe(1);
    expect(store.get('billing:acct:a1')).toBe('{"status":"active"}');
  });

  it('まだ無いと思って読んだあとに台帳ができていたら書かない', () => {
    const store = new Map([['billing:acct:a1', '{"status":"canceled"}']]);
    expect(runLua(casScript(), ['billing:acct:a1'], ['', '{"status":"active"}'], store)).toBe(0);
    expect(store.get('billing:acct:a1')).toBe('{"status":"canceled"}');
  });
});
