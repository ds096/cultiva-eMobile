// @ts-nocheck: inspeciona cópias JSON com MMKV simulado.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const ts = require("typescript");
const stores = new Map();
const original = Module._load;
Module._load = function (request, ...args) {
  if (request === "expo-crypto") return { randomUUID: () => "unused" };
  if (request === "react-native-mmkv") return { createMMKV: ({ id }) => ({
    getString: (key) => stores.get(id)?.get(key),
  }) };
  return original.call(this, request, ...args);
};
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, filename);
const { exportProfile } = require("../src/repositories/exportRepository.ts");
Module._load = original;

test("exporta somente as chaves do perfil, incluindo revisões e recibos", () => {
  const key = "plots:produtor%40example.com";
  const data = { name: "Norte", area: 1, crops: [{ name: "Café", quantity: 1 }] };
  const document = { schemaVersion: 1, plots: [{ id: "a", profileEmail: "produtor@example.com", revisions: [
    { version: 1, savedAt: "2026-01-01T00:00:00.000Z", data },
    { version: 2, savedAt: "2026-01-02T00:00:00.000Z", data },
  ] }] };
  stores.set("cultiva-e-talhoes", new Map([[key, JSON.stringify(document)], ["plots:outro%40example.com", "outros dados"]]));
  stores.set("cultiva-e-atividades-talhao", new Map([["plot-activities:produtor%40example.com", JSON.stringify({
    schemaVersion: 6,
    activities: [{ id: "activity", plotId: "a", status: "completed", category: "Outros" }],
    imports: [{ id: "import", plotId: "a", count: 1 }],
    launches: [{ id: "launch", activityId: "activity", kind: "standalone",
      executionDate: "2026-01-01T00:00:00.000Z", revisions: [{ executionDate: "2026-01-01T00:00:00.000Z", savedAt: "2026-01-02T00:00:00.000Z" }] }],
  })]]));
  const output = exportProfile(" Produtor@Example.com ");
  assert.equal(output.profileEmail, "produtor@example.com");
  assert.deepEqual(output.documents.talhoes, document);
  assert.equal(output.documents.atividades.imports[0].id, "import");
  assert.equal(output.documents.atividades.launches[0].revisions.length, 1);
  assert.equal(output.documents.insumos, null);
});

test("dados corrompidos ou de outro perfil interrompem a exportação sem gravar", () => {
  const key = "plots:produtor%40example.com";
  const store = stores.get("cultiva-e-talhoes");
  for (const raw of ["{inválido", JSON.stringify({ schemaVersion: 9, plots: [] }), JSON.stringify({
    schemaVersion: 1, plots: [{ profileEmail: "outra@example.com" }],
  }), JSON.stringify({
    schemaVersion: 1, plots: [{ id: "a", profileEmail: "produtor@example.com", revisions: [{ version: 1 }] }],
  })]) {
    store.set(key, raw);
    assert.throws(() => exportProfile("produtor@example.com"));
    assert.equal(store.get(key), raw);
  }
});
