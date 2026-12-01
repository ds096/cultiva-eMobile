// @ts-nocheck: armazena somente chaves de perfis fictícios em memória.
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const ts = require("typescript");
const values = new Map();
const original = Module._load;
Module._load = function(request, ...args) {
  if (request === "react-native-mmkv") return { createMMKV: () => ({
    getString: (key) => values.get(key),
    set: (key, value) => values.set(key, value),
  }) };
  return original.call(this, request, ...args);
};
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, filename);
const { notificationPreferencesRepository: repo } = require("../src/repositories/notificationPreferencesRepository.ts");
Module._load = original;

test("preferências e ocorrências são isoladas e perfil é normalizado", () => {
  assert.equal(repo.get("a@example.com").enabled, false);
  repo.update(" A@example.com ", { enabled: true, notifyAll: false });
  repo.markHandled("a@example.com", "event");
  assert.deepEqual(repo.get("a@example.com"), { enabled: true, notifyAll: false, handled: ["event"] });
  assert.deepEqual(repo.get("b@example.com"), { enabled: false, notifyAll: true, handled: [] });
  repo.unmarkHandled("a@example.com", "event");
  assert.deepEqual(repo.get("a@example.com").handled, []);
});

test("dados inválidos não são sobrescritos por uma alteração", () => {
  const key = "settings:invalid%40example.com";
  const raw = JSON.stringify({ schemaVersion: 8, enabled: true });
  values.set(key, raw);
  assert.throws(() => repo.update("invalid@example.com", { enabled: false }));
  assert.equal(values.get(key), raw);
});
