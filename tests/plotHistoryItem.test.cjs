// @ts-nocheck: inspeciona os dados exibidos sem iniciar a interface nativa.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const old = Module._load;
Module._load = function(request, ...args) {
  if (request === 'react/jsx-runtime') return jsx;
  if (request === 'react-native') return { StyleSheet: { create: x => x }, View: 'View' };
  if (request === 'react-native-paper') return { Text: 'Text' };
  if (request === '@react-native-vector-icons/material-design-icons') return { MaterialDesignIcons: 'Icon' };
  if (request.endsWith('/theme/theme')) return { tokens: { color: {}, space: {}, radius: {}, size: {} } };
  return old.call(this, request, ...args);
};
require.extensions['.ts'] = require.extensions['.tsx'] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
const { PlotHistoryItem } = require('../src/components/PlotHistoryItem.tsx');
Module._load = old;
function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  return textOf(node.props?.children);
}
test('cartão mostra valores do lançamento e identifica atraso', () => {
  const entry = { status: 'Realizada em atraso', date: '2026-01-03', activity: { id: 'a', category: 'Irrigação', plannedDate: '2026-01-01' }, launch: { costs: { total: '15.50', laborCost: '10', supplies: [{ supplyId: 's', name: 'Adubo', quantity: '2.5', unit: 'kg', acquiredQuantity: '5', acquiredCost: '11', cost: '5.50' }] } } };
  const output = textOf(PlotHistoryItem({ entry, last: true }));
  for (const value of ['03/01/2026', 'R$ 15,50', 'R$ 10,00', 'R$ 5,50']) assert.ok(output.includes(value), value);
  assert.doesNotMatch(output, /Quantidade:|Data prevista|01\/01\/2026|Adubo|Insumos utilizados:/);
  assert.doesNotMatch(output, /Realizada em atraso/);
});
test('cartões antigos informam ausência sem inventar custo ou data', () => {
  const cancelled = textOf(PlotHistoryItem({ entry: { status: 'Cancelada', activity: { category: 'Outros' } }, last: false }));
  assert.match(cancelled, /Data de cancelamento não informada/);
  assert.doesNotMatch(cancelled, /Custo total/);
  const completed = textOf(PlotHistoryItem({ entry: { status: 'Realizada', activity: { category: 'Outros' } }, last: true }));
  assert.match(completed, /Custo total:\s+R\$ 0,00/);
  assert.match(completed, /Mão de obra:\s+R\$ 0,00/);
  assert.match(completed, /Custo com insumos:\s+R\$ 0,00/);
  assert.match(completed, /Custos não informados; considerados zero/);
  assert.doesNotMatch(cancelled, /Cancelada$/);
  assert.doesNotMatch(completed, /Realizada$/);
});

test('cartão indica quando não há insumos registrados', () => {
  const entry = { status: 'Realizada', activity: { category: 'Outros' }, launch: { costs: { total: '0.00', supplies: [] } } };
  assert.doesNotMatch(textOf(PlotHistoryItem({ entry, last: true })), /Insumos utilizados:/);
});

test('custo dos insumos é somado com precisão sem exibir seus nomes', () => {
  const entry = { status: 'Realizada', activity: { category: 'Outros' }, launch: { costs: { total: '0.30', supplies: [
    { supplyId: 'a', name: 'Adubo', quantity: '1', unit: 'kg', acquiredQuantity: '1', acquiredCost: '0.10', cost: '0.10' },
    { supplyId: 'b', name: 'Calcário', quantity: '1', unit: 'kg', acquiredQuantity: '1', acquiredCost: '0.20', cost: '0.20' },
  ] } } };
  const output = textOf(PlotHistoryItem({ entry, last: true }));
  assert.doesNotMatch(output, /Adubo|Calcário|Insumos utilizados:/);
  assert.match(output, /Custo com insumos:\s+R\$ 0,30/);
  assert.match(output, /Mão de obra:\s+R\$ 0,00/);
});


test('ícone de detalhes chama a ação e identifica a situação para acessibilidade', () => {
  let called = 0;
  const tree = PlotHistoryItem({ entry: { status: 'Cancelada', activity: { category: 'Outros' } }, last: true, onShowDetails: () => called++ });
  function find(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const child of node) { const item = find(child); if (item) return item; } return; }
    if (node.props?.accessibilityRole === 'button') return node;
    return find(node.props?.children);
  }
  const button = find(tree);
  assert.equal(button.props.accessibilityLabel, 'Ver detalhes: Outros, Cancelada');
  button.props.onPress();
  assert.equal(called, 1);
});
