// @ts-nocheck: usa relógio e armazenamento simulados para testar lembretes locais.
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const ts = require("typescript");
const original = Module._load;
const scheduled = new Map();
const immediate = [];
let permission = true;
let settings = { enabled: true, notifyAll: true, handled: [] };
let activities = [];
let currentProfile = "a@example.com";
let writes = 0;
let scheduleError = false;
const notifications = {
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationHandler() {},
  async getPermissionsAsync() { return { granted: permission }; },
  async requestPermissionsAsync() { return { granted: permission }; },
  async setNotificationChannelAsync() {},
  async getAllScheduledNotificationsAsync() { return [...scheduled.values()]; },
  async cancelScheduledNotificationAsync(id) { scheduled.delete(id); },
  async scheduleNotificationAsync(request) {
    if (scheduleError) throw new Error("Falha nativa");
    writes++;
    if (request.trigger === null || !("type" in request.trigger)) immediate.push(request);
    else scheduled.set(request.identifier, request);
    return request.identifier;
  },
};
Module._load = function(request, ...args) {
  if (request === "expo-notifications") return notifications;
  if (request === "react-native") return { Platform: { OS: "android" } };
  if (request.endsWith("/repositories/plotRepository")) return { plotRepository: {
    list: () => [{ id: "plot", revisions: [{ data: { name: "Norte" } }] }],
  } };
  if (request.endsWith("/repositories/profileRepository")) return { profileRepository: { get: () => currentProfile } };
  if (request.endsWith("/repositories/plotActivityRepository")) return { plotActivityRepository: {
    listForCalendar: () => activities,
  } };
  if (request.endsWith("/repositories/notificationPreferencesRepository")) return { notificationPreferencesRepository: {
    get: () => ({ ...settings, handled: [...settings.handled] }),
    markHandled: (_email, id) => { if (!settings.handled.includes(id)) settings.handled.push(id); },
    unmarkHandled: (_email, id) => { settings.handled = settings.handled.filter((item) => item !== id); },
  } };
  return original.call(this, request, ...args);
};
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, filename);
const { buildReminders } = require("../src/domain/reminder.ts");
const service = require("../src/services/reminderService.ts");
Module._load = original;

test("calendário de avisos usa dia previsto, repetição de quatro dias e marca individual", () => {
  const activity = { id: "a", plotId: "p", plotName: "Norte", status: "open", category: "Irrigação", plannedDate: "2026-11-01T00:00:00.000Z", notify: true };
  const now = new Date(2026, 10, 2, 12);
  const reminders = buildReminders([activity, { ...activity, id: "b", notify: false }], false, now, 10);
  assert.deepEqual(reminders.map((item) => item.dueDay), ["2026-11-01", "2026-11-05", "2026-11-09"]);
  assert.ok(reminders.every((item) => item.date.getHours() === 8));
  assert.equal(buildReminders([{ ...activity, status: "completed" }], true, now).length, 0);
  const monthEnd = buildReminders([{ ...activity, plannedDate: "2026-11-30" }], true, new Date(2026, 10, 29, 12), 10);
  assert.deepEqual(monthEnd.map((item) => item.dueDay), ["2026-11-30", "2026-12-04", "2026-12-08"]);
});

test("reconciliação evita duplicatas, cancela concluídas e suspende ao sair", async () => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
  activities = [{ id: "a", plotId: "plot", category: "Irrigação", status: "open", plannedDate: day, notify: true }];
  await service.refreshReminders("a@example.com");
  assert.equal(scheduled.size, 8);
  assert.match([...scheduled.values()][0].content.body, /Irrigação no talhão Norte/);
  const firstWrites = writes;
  await service.refreshReminders("a@example.com");
  assert.equal(writes, firstWrites);
  activities = [{ ...activities[0], status: "completed" }];
  await service.refreshReminders("a@example.com");
  assert.equal(scheduled.size, 0);
  activities = [{ ...activities[0], status: "open" }];
  await service.refreshReminders("a@example.com");
  await service.stopReminders();
  assert.equal(scheduled.size, 0);
});

test("preferência individual e permissão bloqueada não agendam avisos indevidos", async () => {
  settings = { enabled: true, notifyAll: false, handled: [] };
  activities = [{ ...activities[0], notify: false }];
  await service.refreshReminders("a@example.com");
  assert.equal(scheduled.size, 0);
  settings.notifyAll = true;
  permission = false;
  await service.refreshReminders("a@example.com");
  assert.equal(scheduled.size, 0);
  assert.match(service.getReminderStatus(), /bloqueadas/);
});

test("ativar depois da data prevista avisa uma vez e informa o atraso", async () => {
  permission = true;
  settings = { enabled: true, notifyAll: true, handled: [] };
  activities = [{ id: "late", plotId: "plot", category: "Irrigação", status: "open",
    plannedDate: "2026-01-01", notify: true }];
  const before = immediate.length;
  await service.refreshReminders("a@example.com");
  assert.equal(immediate.length, before + 1);
  assert.equal(immediate.at(-1).content.title, "Atividade atrasada");
  assert.match(immediate.at(-1).content.body, /01\/01\/2026/);
  await service.refreshReminders("a@example.com");
  assert.equal(immediate.length, before + 1);
  await service.stopReminders();
});

test("trocar de perfil cancela avisos do anterior e erros ficam visíveis para nova tentativa", async () => {
  settings = { enabled: true, notifyAll: true, handled: [] };
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
  activities = [{ id: "new", plotId: "plot", category: "Outros", status: "open", plannedDate: day }];
  await service.refreshReminders("a@example.com");
  currentProfile = "b@example.com";
  await service.refreshReminders("b@example.com");
  assert.ok([...scheduled.values()].every((item) => item.content.data.email === "b@example.com"));
  await service.stopReminders();
  scheduleError = true;
  await service.refreshReminders("b@example.com");
  assert.match(service.getReminderStatus(), /Não foi possível atualizar/);
  scheduleError = false;
  await service.refreshReminders("b@example.com");
  assert.equal(service.getReminderStatus(), "");
  assert.equal(scheduled.size, 8);
  await service.stopReminders();
  currentProfile = null;
  await service.refreshReminders("b@example.com");
  assert.equal(scheduled.size, 0);
});
