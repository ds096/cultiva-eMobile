// @ts-nocheck: usa mocks do Node para testar sem dados reais.
// Usa MMKV simulado para testar gravação conjunta sem dados reais.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
const values = new Map();
let count = 0, writes = 0, fail = false;
const load = Module._load;
Module._load = function(request, ...args) {
  if (request === 'expo-crypto') return { randomUUID: () => `uuid-${++count}` };
  if (request === 'react-native-mmkv') return { createMMKV: () => ({ getString: key => values.get(key), set: (key, value) => { if (fail) throw Error('falha'); values.set(key, value); writes++; } }) };
  return load.call(this, request, ...args);
};
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, filename);
const { planRepository: repo } = require('../src/repositories/planRepository.ts');
Module._load = load;

test('edição conjunta preserva IDs e campos legados, aceita remoção e grava uma vez', () => {
  const email = 'edicao@example.com', key = 'plans:edicao%40example.com';
  values.set(key, JSON.stringify({ schemaVersion: 3, plans: [{ id: 'p', profileEmail: email, name: 'Anterior', description: 'Antiga', createdAt: '2026-01-01T00:00:00.000Z', activities: [{ id: 'a', category: 'Outros', name: 'Legado', description: 'Descrição antiga', plannedDate: '2026-01-02T00:00:00.000Z', notes: 'Remover', notify: false }, { id: 'b', category: 'Irrigação' }] }] }));
  const before = writes;
  const plan = repo.updateWithActivities(email, 'p', { name: 'Novo', description: '' }, [{ id: 'a', category: 'Irrigação', plannedDate: '2026-01-02', notes: '', notify: false }, { category: 'Outros', notify: true }]);
  assert.equal(writes, before + 1);
  assert.equal(plan.createdAt, '2026-01-01T00:00:00.000Z');
  assert.equal(plan.description, undefined);
  assert.equal(plan.activities[0].id, 'a');
  assert.equal(plan.activities[0].name, 'Legado');
  assert.equal(plan.activities[0].description, 'Descrição antiga');
  assert.equal(plan.activities[0].notes, undefined);
  assert.equal(plan.activities[1].id.startsWith('uuid-'), true);
  assert.equal(plan.activities.length, 2);
  assert.equal(repo.getById(email, 'p').activities[0].plannedDate, '2026-01-02T00:00:00.000Z');
  assert.equal(repo.getById('other@example.com', 'p'), undefined);
});

test('edição inválida ou falha de gravação preserva documento original', () => {
  const email = 'erros@example.com', key = 'plans:erros%40example.com';
  const plan = repo.createWithActivities(email, { name: 'Plano' }, [{ category: 'Outros' }]);
  repo.create(email, { name: 'Outro' });
  const original = values.get(key);
  const activity = { ...plan.activities[0] };
  assert.throws(() => repo.updateWithActivities(email, plan.id, { name: 'Outro' }, [activity]));
  assert.throws(() => repo.updateWithActivities(email, plan.id, { name: 'Plano' }, [activity, activity]));
  assert.throws(() => repo.updateWithActivities(email, plan.id, { name: 'Plano' }, [{ id: 'missing', category: 'Outros' }]));
  assert.throws(() => repo.updateWithActivities('other@example.com', plan.id, { name: 'Plano' }, []));
  fail = true;
  try { assert.throws(() => repo.updateWithActivities(email, plan.id, { name: 'Novo' }, [])); }
  finally { fail = false; }
  assert.equal(values.get(key), original);
});
