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
  if (request === 'react-native-paper') return { Text: 'Text', TouchableRipple: 'TouchableRipple' };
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
test('cartão resume o lançamento e identifica atraso', () => {
  const entry = { status: 'Realizada em atraso', date: '2026-01-03', activity: { id: 'a', category: 'Irrigação', plannedDate: '2026-01-01' }, launch: { costs: { total: '15.50', laborCost: '10', supplies: [{ supplyId: 's', name: 'Adubo', quantity: '2.5', unit: 'kg', acquiredQuantity: '5', acquiredCost: '11', cost: '5.50' }] } } };
  const output = textOf(PlotHistoryItem({ entry, last: true }));
  for (const value of ['03/01/2026', 'R$ 15,50', 'Realizada em atraso']) assert.ok(output.includes(value), value);
  assert.doesNotMatch(output, /Quantidade:|Data prevista|01\/01\/2026|Adubo|Insumos utilizados:|R\$ 10,00|R\$ 5,50/);
});
test('cartões antigos informam ausência sem inventar custo ou data', () => {
  const cancelled = textOf(PlotHistoryItem({ entry: { status: 'Cancelada', activity: { category: 'Outros' } }, last: false }));
  assert.match(cancelled, /Data de cancelamento não informada/);
  assert.doesNotMatch(cancelled, /Custo total/);
  const completed = textOf(PlotHistoryItem({ entry: { status: 'Realizada', activity: { category: 'Outros' } }, last: true }));
  assert.match(completed, /Custo total: Não informado/);
  assert.doesNotMatch(completed, /R\$ 0,00/);
});

test('cartão mostra custo zero quando registrado', () => {
  const entry = { status: 'Realizada', activity: { category: 'Outros' }, launch: { costs: { total: '0.00', supplies: [] } } };
  assert.match(textOf(PlotHistoryItem({ entry, last: true })), /Custo total: R\$ 0,00/);
});

test('receita usa ícone de entrada e mostra valor com data', () => {
  const entry = { kind: 'revenue', date: '2026-01-03', revenue: { amount: '150.5' } };
  const tree = PlotHistoryItem({ entry, last: true });
  assert.equal(find(tree, node => node.type === 'Icon').props.name, 'cash-plus');
  const output = textOf(tree);
  assert.match(output, /Receita.*03\/01\/2026.*R\$ 150,50/);
  assert.doesNotMatch(output, /Custo/);
});

function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const child of node) { const item = find(child, predicate); if (item) return item; } return; }
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}

test('card inteiro abre detalhes e identifica a situação para acessibilidade', () => {
  let called = 0;
  const tree = PlotHistoryItem({ entry: { status: 'Cancelada', activity: { category: 'Outros' } }, last: true, onShowDetails: () => called++ });
  const button = find(tree, node => node.props?.accessibilityRole === 'button');
  assert.equal(button.type, 'TouchableRipple');
  assert.match(button.props.accessibilityLabel, /Outros, Cancelada/);
  assert.equal(button.props.accessibilityHint, 'Abre os detalhes do registro.');
  assert.equal(find(tree, node => node.props?.name === 'eye-outline'), undefined);
  button.props.onPress();
  assert.equal(called, 1);
});
