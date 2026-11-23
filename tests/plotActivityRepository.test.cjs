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
const { localCalendarDay } = require("../src/utilities/activityDateInput.ts");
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
  const legacy = JSON.stringify({ schemaVersion: 1, activities, imports });
  const key = `plot-activities:${encodeURIComponent(email)}`;
  const values = stores.get(activityStore);
  values.set(key, legacy);
  assert.equal(repo.listByProfile(email)[0].origin.importId, receipt.id);
  assert.equal(values.get(key), legacy);
  assert.deepEqual(repo.importFromPlan(email, command), receipt);
  assert.equal(values.get(key), legacy);

  const planned = repo.createPlanned(email, {
    id: "planejamento-v2",
    plotId: plot.id,
    input: { name: "  Replantio  ", notify: false },
  });
  assert.equal(planned.name, "Replantio");
  assert.equal(planned.status, "open");
  assert.equal(planned.origin, undefined);
  assert.equal(planned.plannedStartDate, undefined);
  const updated = storedActivities(email);
  assert.equal(updated.schemaVersion, 2);
  assert.deepEqual(updated.activities.slice(0, activities.length), activities);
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
    input: { name: "Poda", plannedStartDate: "2024-02-28", notify: false },
  };
  assert.throws(() => repo.createPlanned(other, plan), /talhão/);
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
  const [calendarActivity] = repo.listForCalendar(email);
  assert.equal(calendarActivity.status, "completed");
  assert.equal(calendarActivity.plannedStartDate, "2024-02-28T00:00:00.000Z");
  assert.equal(calendarActivity.standaloneExecutionDate, undefined);
  const february = getCalendarMonth(
    "2024-02",
    [calendarActivity],
    localCalendarDay(new Date()),
  );
  assert.deepEqual(february.days[27].activities, [calendarActivity]);
  assert.deepEqual(february.days[28].activities, []);
});

test("o avulso aparece no dia realizado e falhas de escrita não criam duplicatas", () => {
  const email = "execucao-avulsa@example.com";
  const { plot } = setup(email);
  const before = activityWrites();
  const command = {
    id: "execucao-avulsa-1",
    kind: "standalone",
    plotId: plot.id,
    name: "Irrigação",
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
  assert.deepEqual(february.monthActivities, activities);
  assert.deepEqual(february.days[28].activities, activities);
  assert.deepEqual(
    getCalendarMonth("2024-03", activities, localDay).monthActivities,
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
