// @ts-nocheck
// Usa somente memória de teste, sem acessar o MMKV dos perfis reais.
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const ts = require("typescript");

const values = new Map();
let writes = 0;
let failRead = false;
let failWrite = false;
let sequence = 0;
const originalLoad = Module._load;
Module._load = function (request, ...args) {
  if (request === "expo-crypto")
    return { randomUUID: () => `test-${++sequence}` };
  if (request === "react-native-mmkv")
    return {
      createMMKV: () => ({
        getString: (key) => {
          if (failRead) throw Error("falha");
          return values.get(key);
        },
        set: (key, value) => {
          if (failWrite) throw Error("falha");
          writes++;
          values.set(key, value);
        },
      }),
    };
  return originalLoad.call(this, request, ...args);
};
require.extensions[".ts"] = (module, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  module._compile(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    filename,
  );
};
const {
  supplyRepository: repo,
} = require("../src/repositories/supplyRepository.ts");
const {
  normalizeSupplyInput,
  SUPPLY_UNITS,
} = require("../src/domain/supply.ts");
const {
  isSupplyDecimalEditingValue,
  formatMoneyTyping,
} = require("../src/utilities/supplyDecimalInput.ts");
Module._load = originalLoad;

const input = {
  name: " Adubo ",
  quantity: "001,20",
  unit: "kg",
  totalCost: "0,00",
  purchaseDate: "2030-02-28",
};

test("máscara monetária interpreta a digitação como centavos", () => {
  assert.equal(formatMoneyTyping("3", ""), "0,03");
  assert.equal(formatMoneyTyping("0,031", "0,03"), "0,31");
  assert.equal(formatMoneyTyping("123456", ""), "1234,56");
  assert.equal(formatMoneyTyping("", "0,03"), "");
});

test("edição de insumo preserva a versão anterior e protege contra falha", () => {
  const email = "editar@example.com";
  const item = repo.create(email, { ...input, notes: "Manter seco" });
  const changed = repo.update(email, item.id, {
    ...input, name: "Calcário", notes: item.notes, exhausted: true,
  });
  assert.equal(changed.name, "Calcário");
  assert.equal(changed.exhausted, true);
  assert.equal(changed.revisions[0].name, "Adubo");
  assert.equal(changed.revisions[0].notes, "Manter seco");
  assert.equal(repo.getById(email, item.id).revisions.length, 1);
  assert.throws(() => repo.update("outro@example.com", item.id, { ...input, exhausted: false }));
  const key = "supplies:editar%40example.com";
  const before = values.get(key);
  failWrite = true;
  try {
    assert.throws(() => repo.update(email, item.id, { ...input, exhausted: false }));
  } finally {
    failWrite = false;
  }
  assert.equal(values.get(key), before);
});

test("valida e normaliza decimais e unidades sem operações numéricas", () => {
  assert.deepEqual(normalizeSupplyInput(input), {
    name: "Adubo",
    quantity: "1.2",
    unit: "kg",
    totalCost: "0",
    purchaseDate: "2030-02-28T00:00:00.000Z",
  });
  for (const unit of SUPPLY_UNITS)
    assert.equal(normalizeSupplyInput({ ...input, unit }).unit, unit);
  for (const quantity of [
    "0",
    "0,00",
    "-1",
    "1.234",
    "1,2,3",
    "",
    ".5",
    "1e3",
  ]) {
    assert.throws(() => normalizeSupplyInput({ ...input, quantity }));
  }
  for (const totalCost of ["-1", "1,234", "1.000,00", "NaN"]) {
    assert.throws(() => normalizeSupplyInput({ ...input, totalCost }));
  }
  assert.throws(() => normalizeSupplyInput({ ...input, purchaseDate: "" }));
  assert.throws(() => normalizeSupplyInput({ ...input, purchaseDate: "2030-02-30" }));
  assert.throws(() => normalizeSupplyInput({ ...input, name: " " }));
  assert.throws(() => normalizeSupplyInput({ ...input, unit: "ton" }));
  assert.throws(() => normalizeSupplyInput({ ...input, notes: 12 }));
  assert.equal(
    normalizeSupplyInput({ ...input, notes: "  guardar seco  " }).notes,
    "guardar seco",
  );
  assert.equal(
    normalizeSupplyInput({ ...input, notes: "  " }).notes,
    undefined,
  );
  assert.equal(
    normalizeSupplyInput({ ...input, quantity: "999999999999999999999,01" })
      .quantity,
    "999999999999999999999.01",
  );
});

test("limita casas decimais durante a digitação e a colagem", () => {
  for (const value of ["", "0", "12,", "12.3", "12,34", ",5"])
    assert.equal(isSupplyDecimalEditingValue(value), true);
  for (const value of ["1,234", "1.234", "1,2,3", "-1", "1e3"])
    assert.equal(isSupplyDecimalEditingValue(value), false);
});

test("migra dados existentes e preserva observações e falhas de gravação", () => {
  const email = "migracao@example.com";
  const key = "supplies:migracao%40example.com";
  const old = {
    schemaVersion: 1,
    supplies: [
      {
        id: "antigo",
        profileEmail: email,
        createdAt: "2026-01-01T00:00:00.000Z",
        name: "Adubo",
        quantity: "1.2",
        unit: "kg",
        totalCost: "0",
        exhausted: false,
        notes: "Manter seco",
      },
    ],
  };
  const raw = JSON.stringify(old);
  values.set(key, raw);
  failWrite = true;
  try {
    assert.throws(() => repo.list(email), /migrar/);
  } finally {
    failWrite = false;
  }
  assert.equal(values.get(key), raw);
  assert.equal(repo.list(email)[0].notes, "Manter seco");
  assert.equal(repo.list(email)[0].purchaseDate, undefined);
  assert.equal(JSON.parse(values.get(key)).schemaVersion, 4);
  const version2 = { ...old, schemaVersion: 2 };
  values.set(key, JSON.stringify(version2));
  assert.equal(repo.list(email)[0].notes, "Manter seco");
  assert.equal(JSON.parse(values.get(key)).schemaVersion, 4);
  const created = repo.create(email, {
    ...input,
    notes: "  proteger da chuva  ",
  });
  assert.equal(repo.getById(email, created.id).notes, "proteger da chuva");
  assert.equal(
    repo.markExhausted(email, created.id).notes,
    "proteger da chuva",
  );
});

test("cria aquisições independentes e esgota sem apagar ou regravar", () => {
  const email = " Produtor@Example.com ";
  const first = repo.create(email, input);
  const second = repo.create(email, input);
  assert.notEqual(first.id, second.id);
  assert.equal(first.profileEmail, "produtor@example.com");
  assert.equal(first.exhausted, false);
  assert.equal(repo.list(email).length, 2);
  assert.deepEqual(repo.list("outro@example.com"), []);
  assert.deepEqual(repo.getById(email, first.id), first);
  assert.equal(repo.getById(email, "ausente"), undefined);
  const exhausted = repo.markExhausted(email, first.id);
  assert.equal(exhausted.exhausted, true);
  assert.equal(exhausted.revisions.length, 1);
  assert.equal(exhausted.revisions[0].exhausted, false);
  const before = writes;
  assert.equal(repo.markExhausted(email, first.id).exhausted, true);
  assert.equal(writes, before);
  assert.equal(repo.getById(email, second.id).exhausted, false);
  assert.throws(() => repo.markExhausted(email, "ausente"));
  const reactivated = repo.markAvailable(email, first.id);
  assert.equal(reactivated.exhausted, false);
  assert.equal(reactivated.revisions.length, 2);
  const afterReactivation = writes;
  assert.equal(repo.markAvailable(email, first.id).exhausted, false);
  assert.equal(writes, afterReactivation);
  assert.throws(() => repo.markAvailable("outro@example.com", first.id));
});

test("não substitui dados diante de erros de leitura, validação ou gravação", () => {
  const email = "falha@example.com";
  const key = "supplies:falha%40example.com";
  values.set(key, "{inválido");
  assert.throws(() => repo.create(email, input));
  assert.equal(values.get(key), "{inválido");
  for (const invalid of [
    { schemaVersion: 9, supplies: [] },
    { schemaVersion: 1, supplies: [{ id: "x" }] },
  ]) {
    values.set(key, JSON.stringify(invalid));
    assert.throws(() => repo.list(email));
    assert.equal(values.get(key), JSON.stringify(invalid));
  }
  values.delete(key);
  failRead = true;
  try {
    assert.throws(() => repo.list(email), /ler/);
  } finally {
    failRead = false;
  }
  const saved = repo.create(email, input);
  const before = values.get(key);
  failWrite = true;
  try {
    assert.throws(() => repo.markExhausted(email, saved.id), /salvar/);
    assert.throws(() => repo.create(email, input), /salvar/);
  } finally {
    failWrite = false;
  }
  assert.equal(values.get(key), before);
  repo.markExhausted(email, saved.id);
  const exhaustedBefore = values.get(key);
  failWrite = true;
  try {
    assert.throws(() => repo.markAvailable(email, saved.id), /salvar/);
  } finally {
    failWrite = false;
  }
  assert.equal(values.get(key), exhaustedBefore);
});
