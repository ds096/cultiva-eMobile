// @ts-nocheck: verifica a apresentação sem abrir interface nativa.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const old = Module._load;
Module._load = function(request, ...args) {
  if (request === 'react/jsx-runtime') return jsx;
  if (request === 'react-native') return { StyleSheet: { create: x => x }, View: 'View', ScrollView: 'ScrollView' };
  if (request === 'react-native-paper') return { Text: 'Text' };
  if (request.endsWith('/theme/theme')) return { tokens: { color: {}, space: {}, radius: {} } };
  return old.call(this, request, ...args);
};
require.extensions['.ts'] = require.extensions['.tsx'] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
const { PlotHistoryDetails } = require('../src/components/PlotHistoryDetails.tsx');
Module._load = old;
function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const child of node) { const item = find(child, predicate); if (item) return item; } return; }
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}
function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  return textOf(node.props?.children);
}
test('detalhes exibem situação, datas, observações e insumos preservados', () => {
  const entry = { status: 'Realizada em atraso', date: '2026-01-03', activity: { category: 'Irrigação', plannedDate: '2026-01-01', notes: 'Anotação' }, launch: { notes: 'Execução', costs: { total: '5.50', supplies: [{ supplyId: 's', name: 'Adubo', quantity: '2.5', unit: 'kg', acquiredQuantity: '5', acquiredCost: '11', cost: '5.50' }] } } };
  const tree = PlotHistoryDetails({ entry });
  const text = textOf(tree);
  for (const term of ['Realizada em atraso', '03/01/2026', '01/01/2026', 'Anotação', 'Execução', 'Adubo', '2,5', 'R$ 5,50']) assert.ok(text.includes(term), term);
  assert.match(text, /Mão de obra:\s+R\$ 0,00/);
  assert.doesNotMatch(text, /Quantidade adquirida|Custo da aquisição|R\$ 11,00/);
  assert.equal(find(tree, n => n.props.accessibilityRole === 'button'), undefined);
});
test('cancelamento e custos ausentes não inventam informações', () => {
  const cancelled = textOf(PlotHistoryDetails({ entry: { status: 'Cancelada', activity: { category: 'Outros' } } }));
  assert.match(cancelled, /Cancelada/);
  assert.doesNotMatch(cancelled, /Data da execução|Custos da atividade/);
  const legacy = textOf(PlotHistoryDetails({ entry: { status: 'Realizada', activity: { category: 'Outros' } } }));
  assert.match(legacy, /Custo total:\s+R\$ 0,00/);
  assert.match(legacy, /Mão de obra:\s+R\$ 0,00/);
  assert.match(legacy, /Custo com insumos:\s+R\$ 0,00/);
  assert.doesNotMatch(legacy, /Data prevista|Observação|Insumos utilizados/);
});

test('detalhes da receita exibem valor, data e descrição', () => {
  const output = textOf(PlotHistoryDetails({ entry: {
    kind: 'revenue', date: '2026-01-03', revenue: { amount: '150.5', description: 'Venda de café' },
  } }));
  assert.match(output, /R\$ 150,50/);
  assert.match(output, /03\/01\/2026/);
  assert.match(output, /Venda de café/);
});
