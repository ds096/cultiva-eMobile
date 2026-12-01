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
const { getCalendarMonth } = require("../src/domain/calendar.ts");
const { calculateSupplyCost, calculateLaunchCosts } = require("../src/domain/activityCost.ts");
const { supplyRepository } = require("../src/repositories/supplyRepository.ts");
const { localCalendarDay } = require("../src/utilities/activityDateInput.ts");
const { onRemindersChanged } = require("../src/utilities/reminderEvents.ts");
Module._load = originalLoad;

function setup(email) {
  const plot = plotRepository.create(email, {
    name: "Talhão norte",
    area: 1,
    crops: [{ name: "Café", quantity: 20 }],
  });
  const plan = planRepository.createWithActivities(email, { name: "Manejo" }, [
    {
      category: "Poda e manejo das plantas",
      plannedDate: "2026-11-10",
      notes: "Começar pelo corredor central",
    },
    { category: "Irrigação", plannedDate: "2026-11-11" },
    { category: "Colheita e pós-colheita" },
  ]);
  const command = {
    id: "importacao-1",
    plotId: plot.id,
    planId: plan.id,
    selection: [
      { planActivityId: plan.activities[0].id, plannedDate: "2026-11-20" },
      { planActivityId: plan.activities[1].id, plannedDate: "2026-11-11" },
    ],
  };
  return { plot, plan, command };
}

function activityWrites() {
  return writes.filter((id) => id === activityStore).length;
}

test("falha de atualização de lembretes não impede salvar atividade", () => {
  const email = "falha-lembrete@example.com";
  const plot = plotRepository.create(email, { name: "Norte", area: 1, crops: [{ name: "Café", quantity: 1 }] });
  const unsubscribe = onRemindersChanged(() => { throw new Error("Falha de lembrete"); });
  try {
    repo.createPlanned(email, { id: "manual", plotId: plot.id, input: { category: "Outros", plannedDate: "2026-12-01", notify: true } });
    assert.equal(repo.list(email, plot.id).length, 1);
  } finally {
    unsubscribe();
  }
});

test("edição usa custo atual do insumo esgotado e preserva revisão e repetição", () => {
  const email = "editar-lancamento@example.com";
  const plot = plotRepository.create(email, { name: "Sul", area: 1, crops: [{ name: "Café", quantity: 1 }] });
  const supply = supplyRepository.create(email, { name: "Adubo", quantity: "10", unit: "kg", totalCost: "20", purchaseDate: "2026-01-01" });
  repo.launch(email, { id: "launch-edit", kind: "standalone", plotId: plot.id, category: "Irrigação",
    executionDate: localCalendarDay(new Date()), laborCost: "5", supplies: [{ supplyId: supply.id, quantity: "2" }] });
  const old = repo.listHistory(email, plot.id)[0].launch;
  supplyRepository.update(email, supply.id, { ...supply, totalCost: "200", exhausted: true });
  const command = { plotId: plot.id, launchId: old.id, expected: old, operationId: "edit-1", category: "Outros",
    executionDate: old.executionDate, laborCost: "7", supplies: [{ ...old.costs.supplies[0], quantity: "3,0" }] };
  const updated = repo.updateLaunch(email, command);
  assert.equal(updated.costs.total, "67.00");
  assert.equal(updated.costs.supplies[0].acquiredCost, "200");
  assert.equal(updated.revisions[0].costs.total, "9.00");
  assert.equal(updated.revisions[0].category, "Irrigação");
  assert.equal(repo.listHistory(email, plot.id)[0].activity.category, "Outros");
  assert.equal(repo.updateLaunch(email, command).revisions.length, 1);
  assert.throws(() => repo.updateLaunch(email, { ...command, operationId: "edit-2" }), /foi alterado/);
  assert.throws(() => repo.updateLaunch("outro@example.com", command), /talhão/);
  const retry = { ...command, expected: repo.listHistory(email, plot.id)[0].launch, operationId: "edit-retry", laborCost: "8" };
  shouldFail = true;
  assert.throws(() => repo.updateLaunch(email, retry), /Falha na gravação/);
  shouldFail = false;
  assert.equal(repo.listHistory(email, plot.id)[0].launch.revisions.length, 1);
  failAfterCommit = true;
  assert.throws(() => repo.updateLaunch(email, retry), /Confirmação perdida/);
  failAfterCommit = false;
  assert.equal(repo.updateLaunch(email, retry).revisions.length, 2);
});

test("edição exige confirmação para unidade alterada e preserva insumo ausente", () => {
  const email = "unidade-edit@example.com";
  const plot = plotRepository.create(email, { name: "Sul", area: 1, crops: [{ name: "Café", quantity: 1 }] });
  const supply = supplyRepository.create(email, { name: "Adubo", quantity: "10", unit: "kg", totalCost: "20", purchaseDate: "2026-01-01" });
  repo.launch(email, { id: "launch-unit", kind: "standalone", plotId: plot.id, category: "Irrigação",
    executionDate: localCalendarDay(new Date()), supplies: [{ supplyId: supply.id, quantity: "2" }] });
  const previous = repo.listHistory(email, plot.id)[0].launch;
  supplyRepository.update(email, supply.id, { ...supply, unit: "g", quantity: "100", totalCost: "50", exhausted: true });
  const command = { plotId: plot.id, launchId: previous.id, expected: previous, operationId: "unit-1",
    category: "Irrigação", executionDate: previous.executionDate, supplies: previous.costs.supplies };
  assert.throws(() => repo.updateLaunch(email, command), /Confirme a quantidade/);
  const updated = repo.updateLaunch(email, { ...command, confirmedUnits: { [supply.id]: "g" } });
  assert.equal(updated.costs.total, "1.00");
  assert.equal(updated.costs.supplies[0].unit, "g");
  assert.equal(updated.revisions[0].costs.supplies[0].unit, "kg");
  const store = stores.get("cultiva-e-insumos");
  store.delete(`supplies:${encodeURIComponent(email)}`);
  const old = repo.listHistory(email, plot.id)[0].launch;
  const fallback = repo.updateLaunch(email, { ...command, operationId: "unit-2", expected: old,
    laborCost: "1", supplies: old.costs.supplies });
  assert.equal(fallback.costs.total, "2.00");
  assert.equal(fallback.costs.supplies[0].acquiredCost, "50");
});

test("editar apenas a data recalcula o insumo e detecta alteração posterior do cadastro", () => {
  const email = "atualiza-custo@example.com";
  const plot = plotRepository.create(email, { name: "Norte", area: 1, crops: [{ name: "Café", quantity: 1 }] });
  const supply = supplyRepository.create(email, { name: "Adubo", quantity: "10", unit: "kg", totalCost: "10", purchaseDate: "2026-01-01" });
  repo.launch(email, { id: "launch-date", kind: "standalone", plotId: plot.id, category: "Outros",
    executionDate: "2026-01-01", supplies: [{ supplyId: supply.id, quantity: "2" }] });
  const previous = repo.listHistory(email, plot.id)[0].launch;
  const current = supplyRepository.update(email, supply.id, { ...supply, totalCost: "20", exhausted: false });
  const loaded = supplyRepository.getById(email, supply.id);
  const command = { plotId: plot.id, launchId: previous.id, expected: previous, operationId: "date-1",
    category: "Outros", executionDate: "2026-01-02", supplies: previous.costs.supplies,
    expectedSupplies: [{ id: supply.id, supply: loaded }] };
  const edited = repo.updateLaunch(email, command);
  assert.equal(edited.costs.total, "4.00");
  assert.equal(edited.revisions[0].costs.total, "2.00");
  const next = { ...command, expected: repo.listHistory(email, plot.id)[0].launch, operationId: "date-2" };
  supplyRepository.update(email, supply.id, { ...current, totalCost: "30", exhausted: false });
  assert.throws(() => repo.updateLaunch(email, next), /insumo foi alterado/);
});

test("edição do talhão acrescenta revisão e mantém dados anteriores e isolamento", () => {
  const email = "edicao-talhao@example.com";
  const original = plotRepository.create(email, {
    name: "Norte", area: 2, crops: [{ name: "Café", quantity: 3 }],
    location: { latitude: -20, longitude: -40 },
  });
  const edited = plotRepository.update(email, original.id, {
    ...original.revisions[0].data, name: "Sul",
  });
  assert.equal(edited.revisions.length, 2);
  assert.equal(edited.revisions[0].data.name, "Norte");
  assert.equal(edited.revisions[1].version, 2);
  const reloaded = plotRepository.findById(email, original.id);
  assert.equal(reloaded.revisions[1].data.name, "Sul");
  assert.deepEqual(reloaded.revisions[1].data.location, { latitude: -20, longitude: -40 });
  assert.throws(() => plotRepository.update("outro@example.com", original.id, edited.revisions[1].data));
});

test("importa uma seleção, ajusta datas e preserva cópias após alterações no plano", () => {
  const email = "origem@example.com";
  const { plot, plan, command } = setup(email);
  const before = activityWrites();
  const receipt = repo.importFromPlan(" ORIGEM@example.com ", command);
  assert.deepEqual(receipt, { id: command.id, plotId: plot.id, count: 2, firstDate: "2026-11-11T00:00:00.000Z" });
  assert.equal(activityWrites(), before + 1);
  const copies = repo.list(email, plot.id);
  assert.deepEqual(
    copies.map((copy) => copy.category),
    ["Poda e manejo das plantas", "Irrigação"],
  );
  assert.notEqual(copies[0].id, plan.activities[0].id);
  const { id: _id, ...first } = copies[0];
  assert.deepEqual(first, {
    category: "Poda e manejo das plantas",
    plannedDate: "2026-11-20T00:00:00.000Z",
    notes: "Começar pelo corredor central",
    plotId: plot.id,
    status: "open",
    origin: {
      planId: plan.id,
      planActivityId: plan.activities[0].id,
      importId: command.id,
    },
  });
  assert.equal(copies[1].plannedDate, "2026-11-11T00:00:00.000Z");
  assert.equal(
    planRepository.getById(email, plan.id).activities[0].plannedDate,
    "2026-11-10T00:00:00.000Z",
  );
  planRepository.updateActivity(email, plan.id, plan.activities[0].id, {
    category: "Monitoramento e análises",
  });
  planRepository.removeActivity(email, plan.id, plan.activities[1].id);
  planRepository.remove(email, plan.id);
  assert.deepEqual(repo.list(email, plot.id), copies);
  assert.deepEqual(repo.importFromPlan(email, command), receipt);
  assert.equal(activityWrites(), before + 1);
});

test("importação mantém a escolha individual de lembrete do plano", () => {
  const email = "lembretes-importados@example.com";
  const plot = plotRepository.create(email, { name: "Norte", area: 1, crops: [{ name: "Café", quantity: 1 }] });
  const plan = planRepository.createWithActivities(email, { name: "Plano" }, [
    { category: "Irrigação", notify: true }, { category: "Outros", notify: false },
  ]);
  repo.importFromPlan(email, { id: "importar-lembretes", plotId: plot.id, planId: plan.id,
    selection: plan.activities.map((activity) => ({ planActivityId: activity.id, plannedDate: "2027-01-01" })) });
  assert.deepEqual(repo.list(email, plot.id).map((item) => item.notify), [true, false]);
});

test("mantém o dia de vencimento em aberto e deriva atraso pelo dia local", () => {
  const email = "prazo@example.com";
  const { plot, command } = setup(email);
  repo.importFromPlan(email, command);
  const [dated] = repo.list(email, plot.id);
  assert.equal(getPlotActivityStatus(dated, "2026-11-20"), "Em aberto");
  assert.equal(getPlotActivityStatus(dated, "2026-11-21"), "Atrasada");
  assert.equal(getPlotActivityStatus({ ...dated, plannedDate: undefined }, "2099-11-24"), "Em aberto");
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
      { ...command.selection[1], plannedDate: "2026-02-30" },
    ],
    [{ ...command.selection[0], plannedDate: undefined }],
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

function storedActivities(email) {
  return JSON.parse(
    stores
      .get(activityStore)
      .get(`plot-activities:${encodeURIComponent(email)}`),
  );
}

test("lê a versão 1 sem regravar e mantém a origem e os recibos na próxima escrita", () => {
  const email = "migracao@example.com";
  const { plot, command } = setup(email);
  const receipt = repo.importFromPlan(email, command);
  const { activities, imports } = storedActivities(email);
  const legacyActivities = activities.map(({ plannedDate, ...activity }) => ({
    ...activity,
    name: "Título legado",
    notify: false,
    plannedStartDate: plannedDate,
    estimatedDurationDays: 3,
  }));
  const legacy = JSON.stringify({ schemaVersion: 1, activities: legacyActivities, imports });
  const key = `plot-activities:${encodeURIComponent(email)}`;
  const values = stores.get(activityStore);
  values.set(key, legacy);
  assert.equal(repo.listByProfile(email)[0].origin.importId, receipt.id);
  assert.equal(values.get(key), legacy);
  assert.deepEqual(repo.importFromPlan(email, command), receipt);
  assert.equal(values.get(key), legacy);

  const planned = repo.createPlanned(email, {
    id: "planejamento-v3",
    plotId: plot.id,
    input: { category: "Plantio e replantio", plannedDate: "2026-11-25" },
  });
  assert.equal(planned.category, "Plantio e replantio");
  assert.equal(planned.status, "open");
  assert.equal(planned.origin, undefined);
  assert.equal(planned.plannedDate, "2026-11-25T00:00:00.000Z");
  const updated = storedActivities(email);
  assert.equal(updated.schemaVersion, 6);
  assert.equal(updated.activities[0].plannedDate, "2026-11-20T00:00:00.000Z");
  assert.equal(updated.activities[0].estimatedDurationDays, 3);
  assert.equal(updated.activities[0].name, "Título legado");
  assert.deepEqual(updated.imports, imports);
  assert.deepEqual(updated.launches, []);
  assert.deepEqual(repo.importFromPlan(email, command), receipt);
});

test("lança uma atividade planejada uma vez, preserva a previsão e isola os perfis", () => {
  const email = "execucao-planejada@example.com";
  const other = "outro-perfil@example.com";
  const { plot } = setup(email);
  const plan = {
    id: "planejamento-1",
    plotId: plot.id,
    input: { category: "Poda e manejo das plantas", plannedDate: "2024-02-28" },
  };
  assert.throws(() => repo.createPlanned(other, plan), /talhão/);
  assert.throws(() => repo.createPlanned(email, { ...plan, input: { category: "Irrigação" } }), /data/);
  assert.throws(() => repo.createPlanned(email, { ...plan, input: { plannedDate: "2024-02-28" } }), /categoria/);
  const planned = repo.createPlanned(email, plan);
  assert.deepEqual(repo.createPlanned(email, plan), planned);
  const command = {
    id: "execucao-1",
    kind: "planned",
    activityId: planned.id,
    executionDate: "2024-02-29",
    notes: "  Feito pela manhã  ",
  };
  assert.throws(() => repo.launch(other, command), /atividade/);
  const before = activityWrites();
  assert.throws(
    () => repo.launch(email, { ...command, executionDate: "2023-02-29" }),
    /válida/,
  );
  assert.throws(
    () => repo.launch(email, { ...command, executionDate: "" }),
    /data de execução/,
  );
  assert.throws(
    () => repo.launch(email, { ...command, executionDate: "9999-12-31" }),
    /hoje ou anterior/,
  );
  assert.equal(activityWrites(), before);
  assert.equal(repo.list(email, plot.id)[0].status, "open");

  const launch = repo.launch(email, command);
  assert.deepEqual(repo.launch(email, command), launch);
  assert.throws(
    () => repo.launch(email, { ...command, id: "segunda-execucao" }),
    /já foi concluída/,
  );
  assert.equal(activityWrites(), before + 1);
  assert.equal(launch.notes, "Feito pela manhã");
  assert.match(launch.createdAt, /^\d{4}-\d{2}-\d{2}T/);
  const [calendarActivity] = repo.listForCalendar(email);
  assert.equal(calendarActivity.status, "completed");
  assert.equal(calendarActivity.plannedDate, "2024-02-28T00:00:00.000Z");
  assert.equal(calendarActivity.standaloneExecutionDate, undefined);
  const february = getCalendarMonth(
    "2024-02",
    [calendarActivity],
    localCalendarDay(new Date()),
  );
  assert.deepEqual(february.days[27].activities, []);
  assert.deepEqual(february.days[28].activities, []);

  // A primeira versão do lançamento local ainda não gravava o instante de criação.
  const stored = storedActivities(email);
  stored.schemaVersion = 2;
  stored.activities[0].name = "Poda de formação";
  stored.activities[0].notify = false;
  stored.activities[0].plannedStartDate = stored.activities[0].plannedDate;
  delete stored.activities[0].plannedDate;
  delete stored.launches[0].createdAt;
  stores
    .get(activityStore)
    .set(
      `plot-activities:${encodeURIComponent(email)}`,
      JSON.stringify(stored),
    );
  assert.equal(repo.launch(email, command).createdAt, undefined);
  assert.equal(repo.listByProfile(email)[0].status, "completed");
  assert.equal(repo.listByProfile(email)[0].plannedDate, "2024-02-28T00:00:00.000Z");
  assert.throws(() => repo.cancel(email, planned.id), /já foi concluída/);
});

test("o avulso aparece no dia realizado e falhas de escrita não criam duplicatas", () => {
  const email = "execucao-avulsa@example.com";
  const { plot } = setup(email);
  const before = activityWrites();
  const command = {
    id: "execucao-avulsa-1",
    kind: "standalone",
    plotId: plot.id,
    category: "Irrigação",
    notes: "No fim da tarde",
    executionDate: "2024-02-29",
  };
  shouldFail = true;
  try {
    assert.throws(() => repo.launch(email, command), /Falha na gravação/);
    assert.deepEqual(repo.listByProfile(email), []);
  } finally {
    shouldFail = false;
  }
  failAfterCommit = true;
  try {
    assert.throws(() => repo.launch(email, command), /Confirmação perdida/);
  } finally {
    failAfterCommit = false;
  }
  const launch = repo.launch(email, command);
  assert.equal(activityWrites(), before + 1);
  const data = storedActivities(email);
  assert.equal(data.activities.length, 1);
  assert.equal(data.activities[0].status, "completed");
  assert.equal(data.launches.length, 1);
  assert.equal(data.launches[0].id, launch.id);
  assert.equal(data.launches[0].activityId, data.activities[0].id);

  const activities = repo.listForCalendar(email);
  const localDay = localCalendarDay(new Date());
  const february = getCalendarMonth("2024-02", activities, localDay);
  assert.deepEqual(february.days[28].activities, []);
  assert.equal(activities[0].notes, "No fim da tarde");
  assert.deepEqual(
    getCalendarMonth("2024-03", activities, localDay).overdueActivities,
    [],
  );
});

test("uma falha ao concluir pelo card não deixa a atividade concluída sem lançamento", () => {
  const email = "execucao-atomica@example.com";
  const { command } = setup(email);
  repo.importFromPlan(email, command);
  const [activity] = repo.listByProfile(email);
  const launch = {
    id: "execucao-atomica-1",
    kind: "planned",
    activityId: activity.id,
    executionDate: localCalendarDay(new Date()),
  };
  shouldFail = true;
  try {
    assert.throws(() => repo.launch(email, launch), /Falha na gravação/);
    assert.equal(repo.listByProfile(email)[0].status, "open");
    assert.deepEqual(storedActivities(email).launches, []);
  } finally {
    shouldFail = false;
  }
  const receipt = repo.launch(email, launch);
  assert.equal(repo.listByProfile(email)[0].status, "completed");
  assert.deepEqual(repo.launch(email, launch), receipt);
});

test("cancelar preserva a atividade, não cria lançamento e admite repetição", () => {
  const email = "cancelamento@example.com";
  const { command } = setup(email);
  repo.importFromPlan(email, command);
  const [activity] = repo.listByProfile(email);
  assert.throws(() => repo.cancel("outro@example.com", activity.id), /atividade/);
  shouldFail = true;
  try {
    assert.throws(() => repo.cancel(email, activity.id), /Falha na gravação/);
    assert.equal(repo.listByProfile(email)[0].status, "open");
  } finally {
    shouldFail = false;
  }
  const before = activityWrites();
  repo.cancel(email, activity.id);
  repo.cancel(email, activity.id);
  assert.equal(activityWrites(), before + 1);
  assert.deepEqual(repo.listByProfile(email)[0], { ...activity, status: "cancelled", cancelledDate: `${localCalendarDay(new Date())}T00:00:00.000Z` });
  assert.deepEqual(storedActivities(email).launches, []);
  assert.equal(repo.listForCalendar(email).some(({ id }) => id === activity.id), false);
  assert.throws(() => repo.launch(email, {
    id: "lançar-cancelada", kind: "planned", executionDate: "2024-02-29", activityId: activity.id,
  }), /cancelada/);
});

test("calendário prioriza o dia selecionado, mantém atrasos e marca só pendências", () => {
  const activity = (id, plannedDate, status = "open") => ({
    id, plannedDate, status, plotId: "talhao", category: "Irrigação",
  });
  const rows = [
    activity("selecionada", "2026-11-26"),
    activity("dia-25", "2026-11-25"),
    activity("atrasada-anterior", "2026-10-25"),
    activity("atrasada-posterior", "2026-12-25"),
    activity("concluida-dia-25", "2026-11-25", "completed"),
    activity("concluida-selecionada", "2026-11-26", "completed"),
    activity("dia-so-concluido", "2026-11-27", "completed"),
    activity("cancelada", "2026-11-27", "cancelled"),
    activity("futura", "2027-01-25"),
  ];
  const month = getCalendarMonth("2026-11", rows, "2026-12-26", "2026-11-26");
  const ids = (items) => items.map(({ id }) => id);
  assert.deepEqual(ids(month.selectedActivities), ["selecionada"]);
  assert.deepEqual(ids(month.monthActivities), ["dia-25"]);
  assert.deepEqual(ids(month.overdueActivities), ["atrasada-anterior", "atrasada-posterior"]);
  assert.equal(month.days[24].date, "2026-11-25");
  assert.equal(month.days[25].date, "2026-11-26");
  assert.equal(month.days[25].pendingCount, 1);
  assert.equal(month.days[26].pendingCount, 0);
  assert.deepEqual(ids(month.days[26].activities), []);
  const withoutSelection = getCalendarMonth("2026-11", rows, "2026-11-26");
  assert.deepEqual(ids(withoutSelection.selectedActivities), []);
  assert.deepEqual(ids(withoutSelection.monthActivities), ["dia-25", "selecionada"]);
  assert.deepEqual(ids(withoutSelection.overdueActivities), ["atrasada-anterior"]);
});

test("calendário desempata atividades da mesma data por talhão, categoria e id", () => {
  const rows = [
    { id: "z", plotName: "Sul", category: "Irrigação" },
    { id: "b", plotName: "Norte", category: "Poda e manejo das plantas" },
    { id: "c", plotName: "Norte", category: "Irrigação" },
    { id: "a", plotName: "Norte", category: "Irrigação" },
  ].map((row) => ({ ...row, plotId: "talhao", status: "open", plannedDate: "2026-11-26" }));
  const result = getCalendarMonth("2026-11", rows, "2026-11-26", "2026-11-26");
  assert.deepEqual(result.selectedActivities.map(({ id }) => id), ["a", "c", "b", "z"]);
  assert.deepEqual(result.monthActivities, []);
  assert.deepEqual(result.overdueActivities, []);
});

test("custos usam precisão decimal e arredondam cada insumo antes da soma", () => {
  assert.equal(calculateSupplyCost("3", "0.01", "1.5"), "0.01");
  assert.equal(calculateSupplyCost("10", "100", "2"), "20.00");
  assert.equal(calculateSupplyCost("0.01", "12345678901234567890.01", "0.02"), "24691357802469135780.02");
  assert.equal(calculateSupplyCost("1", "1", "0"), "0.00");
  assert.deepEqual(calculateLaunchCosts(undefined, []), { supplies: [], total: "0.00" });
});

test("lançamento preserva custos e insumos após mudanças de situação e repetição", () => {
  const email = "custos@example.com";
  const { plot } = setup(email);
  const supply = supplyRepository.create(email, { name: "Adubo", quantity: "3", unit: "kg", totalCost: "0.01", purchaseDate: "2026-01-01" });
  const command = { id: "custos-1", kind: "standalone", plotId: plot.id, category: "Irrigação", executionDate: localCalendarDay(new Date()), laborCost: "2,50", supplies: [{ supplyId: supply.id, quantity: "1,5" }] };
  const launch = repo.launch(email, command);
  assert.equal(launch.costs.total, "2.51");
  assert.equal(launch.costs.supplies[0].cost, "0.01");
  supplyRepository.markExhausted(email, supply.id);
  assert.deepEqual(repo.launch(email, command), launch);
  assert.equal(storedActivities(email).launches[0].costs.supplies[0].name, "Adubo");
  assert.throws(() => repo.launch(email, { ...command, id: "custos-2" }), /não está disponível/);
  assert.throws(() => repo.launch("outro-perfil@example.com", { ...command, id: "custos-3" }));
});

test("lançamento soma insumos, rejeita duplicatas e preserva dados antigos", () => {
  const email = "custos-multiplos@example.com";
  const { plot } = setup(email);
  const first = supplyRepository.create(email, { name: "A", quantity: "2", unit: "kg", totalCost: "0.01", purchaseDate: "2026-01-01" });
  const second = supplyRepository.create(email, { name: "B", quantity: "2", unit: "L", totalCost: "0.01", purchaseDate: "2026-01-01" });
  const base = { kind: "standalone", plotId: plot.id, category: "Irrigação", executionDate: localCalendarDay(new Date()) };
  const choice = { supplyId: first.id, quantity: "1" };
  assert.throws(() => repo.launch(email, { ...base, id: "duplicado", supplies: [choice, choice] }), /inválido/);
  assert.deepEqual(repo.listByProfile(email), []);
  const saved = repo.launch(email, { ...base, id: "multiplos", supplies: [choice, { supplyId: second.id, quantity: "1" }] });
  assert.equal(saved.costs.total, "0.02");
  const zero = repo.launch(email, { ...base, id: "zero", supplies: [{ supplyId: first.id, quantity: "0" }] });
  assert.equal(zero.costs.supplies[0].quantity, "0");
  assert.equal(zero.costs.total, "0.00");
  const document = storedActivities(email);
  document.schemaVersion = 3;
  delete document.launches[0].costs;
  stores.get(activityStore).set(`plot-activities:${encodeURIComponent(email)}`, JSON.stringify(document));
  assert.equal(repo.listByProfile(email).length, 2);
  assert.equal(repo.launch(email, { ...base, id: "multiplos" }).costs, undefined);
  assert.equal(storedActivities(email).schemaVersion, 3);
});

test("edição conjunta do plano não altera atividades já importadas", () => {
  const email = "edicaoconjunta@example.com";
  const { plot, plan, command } = setup(email);
  repo.importFromPlan(email, command);
  const copies = repo.list(email, plot.id);
  planRepository.updateWithActivities(email, plan.id, { name: "Manejo atualizado" }, [
    { id: plan.activities[0].id, category: "Outros", notes: "Alterada" },
    { category: "Irrigação" },
  ]);
  assert.deepEqual(repo.list(email, plot.id), copies);
});


test("histórico preserva cancelamentos antigos e valida datas antes de gravar", () => {
  const email = "historico-legado@example.com";
  const { plot, command } = setup(email);
  repo.importFromPlan(email, command);
  const doc = storedActivities(email);
  doc.schemaVersion = 4;
  doc.activities[0].status = "cancelled";
  const store = stores.get(activityStore);
  const key = `plot-activities:${encodeURIComponent(email)}`;
  store.set(key, JSON.stringify(doc));
  const history = repo.listHistory(email, plot.id);
  assert.equal(history.length, 1);
  assert.equal(history[0].activity.cancelledDate, undefined);
  assert.equal(storedActivities(email).schemaVersion, 4);
  assert.deepEqual(repo.listHistory("outro@example.com", plot.id), []);
  repo.cancel(email, doc.activities[1].id);
  assert.equal(storedActivities(email).schemaVersion, 6);
  assert.equal(repo.listHistory(email, plot.id)[0].activity.cancelledDate, undefined);
  const saved = storedActivities(email);
  saved.activities[0].cancelledDate = "2026-02-30T00:00:00.000Z";
  const invalid = JSON.stringify(saved);
  store.set(key, invalid);
  assert.throws(() => repo.listHistory(email, plot.id));
  assert.equal(store.get(key), invalid);
});
