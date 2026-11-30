// @ts-nocheck: simula a persistência nativa em memória, sem usar perfis reais.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");

const documents = new Map();
let failAfterWrite = false;
let writes = 0;
const originalLoad = Module._load;
Module._load = function (request, ...args) {
  if (request === "react-native-mmkv") {
    return {
      createMMKV: () => ({
        getString: (key) => documents.get(key),
        set: (key, value) => {
          documents.set(key, value);
          writes++;
          if (failAfterWrite) throw new Error("Confirmação perdida");
        },
      }),
    };
  }
  if (request === "./plotRepository") {
    return {
      plotRepository: {
        findById: (email, id) => {
          if (id === "sul" || (id === "norte" && email === "teste@example.com"))
            return { id };
        },
      },
    };
  }
  return originalLoad.call(this, request, ...args);
};
require.extensions[".ts"] = (module, filename) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    filename,
  );

const {
  plotRevenueRepository,
} = require("../src/repositories/plotRevenueRepository.ts");
const { buildPlotHistory } = require("../src/domain/plotHistory.ts");
const { buildPlotReport } = require("../src/domain/plotReport.ts");
const { formatCost } = require("../src/domain/activityCost.ts");
Module._load = originalLoad;

const email = "teste@example.com";
const command = {
  id: "r",
  plotId: "norte",
  amount: "00150,50",
  date: "2026-01-03",
  description: " Venda de café ",
};

test("nova tentativa após escrita confirmada apenas pelo armazenamento não duplica a receita", () => {
  failAfterWrite = true;
  assert.throws(
    () => plotRevenueRepository.create(email, command),
    /Confirmação perdida/,
  );
  failAfterWrite = false;
  const revenue = plotRevenueRepository.create(" TESTE@example.com ", command);
  assert.equal(writes, 1);
  assert.deepEqual(plotRevenueRepository.list(email, "norte"), [revenue]);
  assert.equal(revenue.amount, "150.5");
  assert.equal(revenue.date, "2026-01-03T00:00:00.000Z");
  assert.equal(revenue.description, "Venda de café");
  assert.ok(Number.isFinite(Date.parse(revenue.createdAt)));
  assert.throws(
    () => plotRevenueRepository.create(email, { ...command, amount: "1" }),
    /identificador da receita/,
  );
});

test("a receita fica restrita ao perfil e ao talhão, com valor e data validados", () => {
  const other = "outra@example.com";
  plotRevenueRepository.create(other, { ...command, plotId: "sul" });
  assert.equal(plotRevenueRepository.list(other, "sul").length, 1);
  assert.deepEqual(plotRevenueRepository.list(other, "norte"), []);
  assert.deepEqual(plotRevenueRepository.list(email, "sul"), []);
  assert.throws(
    () => plotRevenueRepository.create(other, command),
    /não está disponível/,
  );
  for (const amount of ["0", "-1", "1,001"]) {
    assert.throws(() =>
      plotRevenueRepository.create(email, { ...command, id: "bad", amount }),
    );
  }
  assert.throws(
    () =>
      plotRevenueRepository.create(email, {
        ...command,
        id: "future",
        date: "9999-01-01",
      }),
    /hoje ou anterior/,
  );
});

test("versão desconhecida impede leitura ou escrita sem apagar dados", () => {
  const key = "revenues:teste%40example.com";
  const raw = JSON.stringify({ schemaVersion: 2, revenues: [] });
  const current = documents.get(key);
  documents.set(key, raw);
  assert.throws(
    () => plotRevenueRepository.list(email, "norte"),
    /versão não suportada/,
  );
  assert.throws(
    () => plotRevenueRepository.create(email, command),
    /versão não suportada/,
  );
  assert.equal(documents.get(key), raw);
  documents.set(key, current);
});

function recordedActivity(id, cost, executionDate, status = "completed") {
  return {
    activity: { id, plotId: "norte", category: "Irrigação", status },
    launch: {
      kind: "standalone",
      executionDate,
      costs: cost === undefined ? undefined : { total: cost, supplies: [] },
    },
  };
}

test("histórico combina dias e relatório preserva centavos, saldo negativo e custo ausente", () => {
  const entries = buildPlotHistory(
    [
      recordedActivity("zero", "0", "2026-01-01"),
      recordedActivity("small", "0.20", "2026-01-03"),
      recordedActivity("large", "9007199254740993.30", "2026-01-01"),
      recordedActivity("missing", undefined, undefined),
      recordedActivity("cancelled", "1000", undefined, "cancelled"),
    ],
    [{ ...command, amount: "9007199254740993.49", date: "2026-01-04" }],
  );
  assert.deepEqual(
    entries.map(({ id }) => id),
    ["r", "small", "large", "zero", "cancelled", "missing"],
  );
  const report = buildPlotReport(entries);
  assert.equal(report.revenue, "9007199254740993.49");
  assert.equal(report.expenses, "9007199254740993.50");
  assert.equal(report.balance, "-0.01");
  assert.equal(formatCost(report.balance), "-R$ 0,01");
  assert.equal(report.hasRecordedAmounts, true);
  assert.equal(report.missingCosts, 1);
  assert.deepEqual(
    report.expensesByCategory,
    [{ category: "Irrigação", cost: "9007199254740993.50" }],
  );
  assert.equal(
    buildPlotReport(entries.filter(({ id }) => id === "zero"))
      .hasRecordedAmounts,
    true,
  );
  assert.equal(
    buildPlotReport(entries.filter(({ id }) => id === "missing"))
      .hasRecordedAmounts,
    false,
  );
});

test("agrupa as despesas por categoria, incluindo todas as atividades", () => {
  const entries = buildPlotHistory([
    recordedActivity("older", "2", "2026-01-01"),
    recordedActivity("recent", "2", "2026-01-03"),
    ...["1", "3", "4", "5"].map((cost) =>
      recordedActivity(cost, cost, "2026-01-02"),
    ),
  ]);
  assert.deepEqual(
    buildPlotReport(entries).expensesByCategory,
    [{ category: "Irrigação", cost: "17.00" }],
  );
});
