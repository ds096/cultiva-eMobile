// @ts-nocheck: usa o compilador TypeScript para testar o domínio isoladamente.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, filename);
const { buildPlotHistory } = require('../src/domain/plotHistory.ts');
const activity = (id, status, plannedDate, cancelledDate) => ({ id, plotId: 'p', category: 'Irrigação', status, plannedDate, cancelledDate });
const launch = (kind, executionDate) => ({ id: 'l', activityId: 'a', kind, executionDate });
test('histórico distingue atraso e ordena datas reais sem inventar datas antigas', () => {
  const result = buildPlotHistory([
    { activity: activity('old', 'cancelled', '2020-01-01') },
    { activity: activity('late', 'completed', '2026-01-01'), launch: launch('planned', '2026-01-02') },
    { activity: activity('cancel', 'cancelled', '2020-01-01', '2026-01-03') },
    { activity: activity('same', 'completed', '2026-01-01'), launch: launch('planned', '2026-01-01') },
    { activity: activity('standalone', 'completed'), launch: launch('standalone', '2026-01-01') },
    { activity: activity('missing', 'completed') },
  ]);
  assert.deepEqual(result.map(item => item.activity.id), ['cancel', 'late', 'same', 'standalone', 'missing', 'old']);
  assert.equal(result.find(item => item.activity.id === 'late').status, 'Realizada em atraso');
  assert.equal(result.find(item => item.activity.id === 'same').status, 'Realizada');
  assert.equal(result.find(item => item.activity.id === 'standalone').status, 'Realizada');
  assert.equal(result.find(item => item.activity.id === 'old').date, undefined);
});
