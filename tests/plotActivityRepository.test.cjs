// @ts-nocheck: usa mocks do carregador do Node e entradas inválidas de propósito.
// Usa armazenamentos locais simulados, sem gravar nos perfis do aplicativo.
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const ts = require("typescript");

const stores = new Map();
const activityStore = "cultiva-e-atividades-talhao";
const writes = [];
let sequence = 0;
let shouldFail = false;
let failAfterCommit = false;
const originalLoad = Module._load;
Module._load = function (request, ...args) {
  if (request === "expo-crypto") {
    return { randomUUID: () => `id-${++sequence}` };
  }
  if (request === "react-native-mmkv") {
    return {
      createMMKV: ({ id }) => {
        const values = new Map();
        stores.set(id, values);
        return {
          getString: (key) => values.get(key),
          set: (key, value) => {
            if (id === activityStore && shouldFail)
              throw Error("Falha na gravação");
            values.set(key, value);
            writes.push(id);
            if (id === activityStore && failAfterCommit)
              throw Error("Confirmação perdida");
          },
        };
      },
    };
  }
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
  plotActivityRepository: repo,
} = require("../src/repositories/plotActivityRepository.ts");
const { planRepository } = require("../src/repositories/planRepository.ts");
const { plotRepository } = require("../src/repositories/plotRepository.ts");
const { getPlotActivityStatus } = require("../src/domain/plotActivity.ts");
Module._load = originalLoad;

function setup(email) {
  const plot = plotRepository.create(email, {
    name: "Talhão norte",
    area: 1,
    crops: [{ name: "Café", quantity: 20 }],
  });
  const plan = planRepository.createWithActivities(email, { name: "Manejo" }, [
    {
      name: "Poda",
      description: "Podar os ramos secos",
      category: "Poda e manejo das plantas",
      plannedStartDate: "2026-11-10",
      estimatedDurationDays: 3,
      notes: "Começar pelo corredor central",
      notify: true,
    },
    { name: "Irrigação", plannedStartDate: "2026-11-11", notify: false },
    { name: "Colheita", notify: false },
  ]);
  const command = {
    id: "importacao-1",
    plotId: plot.id,
    planId: plan.id,
    selection: [
      { planActivityId: plan.activities[0].id, plannedStartDate: "2026-11-20" },
      { planActivityId: plan.activities[1].id },
    ],
  };
  return { plot, plan, command };
}

function activityWrites() {
  return writes.filter((id) => id === activityStore).length;
}

test("importa uma seleção, ajusta ou limpa datas e preserva cópias após alterações no plano", () => {
  const email = "origem@example.com";
  const { plot, plan, command } = setup(email);
  const before = activityWrites();
  const receipt = repo.importFromPlan(" ORIGEM@example.com ", command);
  assert.deepEqual(receipt, { id: command.id, plotId: plot.id, count: 2 });
  assert.equal(activityWrites(), before + 1);
  const copies = repo.list(email, plot.id);
  assert.deepEqual(
    copies.map((copy) => copy.name),
    ["Poda", "Irrigação"],
  );
  assert.notEqual(copies[0].id, plan.activities[0].id);
  const { id: _id, ...first } = copies[0];
  assert.deepEqual(first, {
    name: "Poda",
    description: "Podar os ramos secos",
    category: "Poda e manejo das plantas",
    plannedStartDate: "2026-11-20T00:00:00.000Z",
    estimatedDurationDays: 3,
    notes: "Começar pelo corredor central",
    notify: true,
    plotId: plot.id,
    status: "open",
    origin: {
      planId: plan.id,
      planActivityId: plan.activities[0].id,
      importId: command.id,
    },
  });
  assert.equal(copies[1].plannedStartDate, undefined);
  assert.equal(
    planRepository.getById(email, plan.id).activities[0].plannedStartDate,
    "2026-11-10T00:00:00.000Z",
  );
  planRepository.updateActivity(email, plan.id, plan.activities[0].id, {
    name: "Renomeada",
    notify: false,
  });
  planRepository.removeActivity(email, plan.id, plan.activities[1].id);
  planRepository.remove(email, plan.id);
  assert.deepEqual(repo.list(email, plot.id), copies);
  assert.deepEqual(repo.importFromPlan(email, command), receipt);
  assert.equal(activityWrites(), before + 1);
});

test("mantém o dia de vencimento em aberto e deriva atraso pelo dia local", () => {
  const email = "prazo@example.com";
  const { plot, command } = setup(email);
  repo.importFromPlan(email, command);
  const [dated, undated] = repo.list(email, plot.id);
  assert.equal(getPlotActivityStatus(dated, "2026-11-23"), "Em aberto");
  assert.equal(getPlotActivityStatus(dated, "2026-11-24"), "Atrasada");
  assert.equal(getPlotActivityStatus(undated, "2099-11-24"), "Em aberto");
  assert.equal(
    getPlotActivityStatus({ ...dated, status: "completed" }, "2099-11-24"),
    "Concluída",
  );
});

test("valida o lote inteiro e isola planos, talhões e importações por perfil", () => {
  const email = "validacao@example.com";
  const otherEmail = "outro@example.com";
  const { plot, plan, command } = setup(email);
  const other = setup(otherEmail);
  const before = activityWrites();
  const invalidSelections = [
    [],
    [command.selection[0], command.selection[0]],
    [command.selection[0], { planActivityId: "removida" }],
    [
      command.selection[0],
      { ...command.selection[1], plannedStartDate: "2026-02-30" },
    ],
    [{ ...command.selection[0], plannedStartDate: "9999-12-31" }],
  ];
  for (const selection of invalidSelections) {
    assert.throws(() => repo.importFromPlan(email, { ...command, selection }));
  }
  assert.throws(() => repo.importFromPlan(otherEmail, command), /talhão/);
  assert.throws(
    () =>
      repo.importFromPlan(otherEmail, { ...command, plotId: other.plot.id }),
    /plano/,
  );
  planRepository.removeActivity(email, plan.id, plan.activities[1].id);
  assert.throws(
    () => repo.importFromPlan(email, command),
    /Atualize a seleção/,
  );
  assert.equal(activityWrites(), before);
  assert.deepEqual(repo.list(email, plot.id), []);
  repo.importFromPlan(otherEmail, other.command);
  assert.deepEqual(repo.list(email, other.plot.id), []);
});

test("repete com segurança após falha e cria novas cópias em uma confirmação intencional", () => {
  const email = "tentativa@example.com";
  const { plot, command } = setup(email);
  const before = activityWrites();
  shouldFail = true;
  try {
    assert.throws(
      () => repo.importFromPlan(email, command),
      /Falha na gravação/,
    );
  } finally {
    shouldFail = false;
  }
  assert.deepEqual(repo.list(email, plot.id), []);
  assert.equal(activityWrites(), before);
  failAfterCommit = true;
  try {
    assert.throws(
      () => repo.importFromPlan(email, command),
      /Confirmação perdida/,
    );
  } finally {
    failAfterCommit = false;
  }
  assert.equal(repo.importFromPlan(email, command).count, 2);
  assert.equal(activityWrites(), before + 1);
  repo.importFromPlan(email, { ...command, id: "importacao-2" });
  const copies = repo.list(email, plot.id);
  assert.equal(new Set(copies.map(({ id }) => id)).size, 4);
  assert.equal(
    copies.filter(({ origin }) => origin.importId === "importacao-2").length,
    2,
  );
  assert.equal(activityWrites(), before + 2);
});

test("preserva o documento quando o formato armazenado é desconhecido", () => {
  const email = "documento@example.com";
  const { plot, command } = setup(email);
  const key = `plot-activities:${encodeURIComponent(email)}`;
  repo.list(email, plot.id);
  const values = stores.get(activityStore);
  const original = JSON.stringify({ schemaVersion: 99 });
  values.set(key, original);
  assert.throws(() => repo.list(email, plot.id), /Documento/);
  assert.throws(() => repo.importFromPlan(email, command), /Documento/);
  assert.equal(values.get(key), original);
});
