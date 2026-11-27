// @ts-nocheck: verifica a apresentação sem abrir interface nativa.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const FieldModal = 'FieldModal', FormButton = 'FormButton';
const old = Module._load;
Module._load = function(request, ...args) {
  if (request === 'react/jsx-runtime') return jsx;
  if (request === 'react-native') return { StyleSheet: { create: x => x }, View: 'View', ScrollView: 'ScrollView' };
  if (request === 'react-native-paper') return { Text: 'Text' };
  if (request === './SelectField') return { FieldModal };
  if (request === './FormControls') return { FormButton };
  if (request.endsWith('/theme/theme')) return { tokens: { color: {}, space: {}, radius: {} } };
  return old.call(this, request, ...args);
};
require.extensions['.ts'] = require.extensions['.tsx'] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
const { PlotHistoryDetailsModal } = require('../src/components/PlotHistoryDetailsModal.tsx');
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
test('modal exibe situação, datas, insumos e custos e permite fechar', () => {
  let closed = 0;
  const entry = { status: 'Realizada em atraso', date: '2026-01-03', activity: { category: 'Irrigação', plannedDate: '2026-01-01', notes: 'Anotação' }, launch: { notes: 'Execução', costs: { total: '5.50', supplies: [{ supplyId: 's', name: 'Adubo', quantity: '2.5', unit: 'kg', acquiredQuantity: '5', acquiredCost: '11', cost: '5.50' }] } } };
  const tree = PlotHistoryDetailsModal({ entry, onClose: () => closed++ });
  const text = textOf(tree);
  for (const term of ['Realizada em atraso', '03/01/2026', '01/01/2026', 'Anotação', 'Execução', 'Adubo', '2,5', 'R$ 5,50', 'R$ 11,00', 'R$ 0,00']) assert.ok(text.includes(term), term);
  find(tree, n => n.type === FormButton && n.props.label === 'Fechar').props.onPress();
  assert.equal(closed, 1);
  tree.props.onClose();
  assert.equal(closed, 2);
});
test('cancelamento e custos ausentes não inventam informações', () => {
  const cancelled = textOf(PlotHistoryDetailsModal({ entry: { status: 'Cancelada', activity: { category: 'Outros' } }, onClose() {} }));
  assert.match(cancelled, /Cancelada/);
  assert.doesNotMatch(cancelled, /Data da execução|Custos da atividade/);
  const legacy = textOf(PlotHistoryDetailsModal({ entry: { status: 'Realizada', activity: { category: 'Outros' } }, onClose() {} }));
  assert.match(legacy, /Custos não informados; considerados zero/);
  assert.match(legacy, /R\$ 0,00/);
  assert.doesNotMatch(legacy, /Data prevista|Observação|Insumos utilizados/);
});
