// Testa o contrato sem acessar dados reais nem exigir o módulo nativo no Node.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');

const values = new Map();
let writes = 0;
let failWrite = false;
let sequence = 0;
const originalLoad = Module._load;
Module._load = function (request, ...args) {
  if (request === 'expo-crypto') return { randomUUID: () => `id-${++sequence}` };
  if (request === 'react-native-mmkv') return { createMMKV: () => ({
    getString: (key) => values.get(key),
    set: (key, value) => { if (failWrite) throw Error('falha'); writes++; values.set(key, value); },
  }) };
  return originalLoad.call(this, request, ...args);
};
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, filename);
};
const { planRepository: repo } = require('../src/repositories/planRepository.ts');
const { validateCalendarDate, ACTIVITY_CATEGORIES } = require('../src/domain/activity.ts');
Module._load = originalLoad;

test('valida dias, bissextos e anos extremos sem deslocar a data', () => {
  assert.equal(validateCalendarDate('2026-11-25'), '2026-11-25T00:00:00.000Z');
  assert.equal(validateCalendarDate('2026-11-26T00:00:00.000Z'), '2026-11-26T00:00:00.000Z');
  assert.throws(() => validateCalendarDate('2026-11-26T12:00:00.000Z'));
  assert.equal(validateCalendarDate('2024-02-29'), '2024-02-29T00:00:00.000Z');
  assert.equal(validateCalendarDate('0001-12-31'), '0001-12-31T00:00:00.000Z');
  assert.equal(validateCalendarDate('9999-12-31'), '9999-12-31T00:00:00.000Z');
  assert.equal(validateCalendarDate(undefined), undefined);
  assert.throws(() => validateCalendarDate('2026-02-29'));
  assert.equal(ACTIVITY_CATEGORIES.length, 8);
});

test('criação conjunta valida antes de uma escrita e preserva operações existentes', () => {
  const email = ' TESTE@example.com ';
  const input = { name: ' Manejo ', description: ' teste ' };
  const before = writes;
  // @ts-expect-error: simula dados não tipados para exercitar a validação do repositório.
  assert.throws(() => repo.createWithActivities(email, input, [{ category: 'Irrigação' }, { category: ' ' }]));
  assert.equal(writes, before);
  assert.deepEqual(repo.list(email), []);
  // @ts-expect-error: simula dados não tipados para exercitar a validação do repositório.
  const plan = repo.createWithActivities(email, input, [{ category: ' Poda e manejo das plantas ', plannedDate: '2026-11-10' }]);
  assert.equal(writes, before + 1);
  assert.equal(plan.activities[0].category, 'Poda e manejo das plantas');
  assert.equal(plan.activities[0].plannedDate, '2026-11-10T00:00:00.000Z');
  assert.equal(JSON.parse(values.get('plans:teste%40example.com')).schemaVersion, 3);
  assert.deepEqual(repo.getById(email, plan.id), plan);
  assert.deepEqual(repo.list('outro@example.com'), []);
  assert.throws(() => repo.createWithActivities(email, input, []));
  // @ts-expect-error: simula dados não tipados para exercitar a validação do repositório.
  assert.throws(() => repo.createWithActivities(email, { name: 'Outro' }, [{ category: 'Personalizada' }]));
  assert.equal(writes, before + 1);
  const empty = repo.create(email, { name: 'Vazio' });
  assert.deepEqual(empty.activities, []);
  const updated = repo.update(email, plan.id, { name: 'Alterado' });
  assert.deepEqual(updated.activities, plan.activities);
  const activity = repo.addActivity(email, plan.id, { category: 'Colheita e pós-colheita' });
  repo.updateActivity(email, plan.id, activity.id, { category: 'Plantio e replantio' });
  repo.removeActivity(email, plan.id, activity.id);
  repo.remove(email, empty.id);
  assert.equal(repo.list(email).length, 1);
});

test('migra datas antigas somente após validar todo o documento', () => {
  const email = 'migracao@example.com';
  const key = 'plans:migracao%40example.com';
  const document = { schemaVersion: 1, plans: [{ id: 'p1', profileEmail: email, name: 'Plano', createdAt: '2026-01-01T00:00:00.000Z', activities: [{ id: 'a1', name: 'Poda', notify: false, plannedStartDate: '2026-11-10', estimatedDurationDays: 3, description: 'Depois da colheita' }] }] };
  values.set(key, JSON.stringify(document));
  assert.equal(repo.list(email)[0].activities[0].plannedDate, '2026-11-10T00:00:00.000Z');
  assert.equal(JSON.parse(values.get(key)).schemaVersion, 3);
  const [storedActivity] = JSON.parse(values.get(key)).plans[0].activities;
  assert.equal(storedActivity.name, 'Poda');
  assert.equal(storedActivity.description, 'Depois da colheita');
  assert.equal(storedActivity.estimatedDurationDays, 3);
  assert.equal(storedActivity.category, 'Outros');
  document.plans[0].activities[0].plannedStartDate = '2026-02-30';
  const invalid = JSON.stringify(document);
  values.set(key, invalid);
  assert.throws(() => repo.list(email));
  assert.equal(values.get(key), invalid);
  document.plans[0].activities[0].plannedStartDate = '2026-11-10';
  const original = JSON.stringify(document);
  values.set(key, original);
  failWrite = true;
  try { assert.throws(() => repo.list(email), /migrar/); }
  finally { failWrite = false; }
  assert.equal(values.get(key), original);
});

test('falhas de leitura ou escrita não substituem o documento salvo', () => {
  const key = 'plans:falha%40example.com';
  values.set(key, '{inválido');
  assert.throws(() => repo.createWithActivities('falha@example.com', { name: 'X' }, []));
  assert.equal(values.get(key), '{inválido');
  const email = 'teste@example.com';
  const existing = values.get('plans:teste%40example.com');
  failWrite = true;
  try { assert.throws(() => repo.createWithActivities(email, { name: 'Falha' }, [])); }
  finally { failWrite = false; }
  assert.equal(values.get('plans:teste%40example.com'), existing);
});
