// @ts-nocheck: simula componentes e armazenamento sem usar dados reais.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
let state, cursor, focus, error, missing;
const component = name => Object.assign(() => null, { displayName: name });
const PlotHistoryItem = component('PlotHistoryItem'), PlotHistoryDetailsModal = component('PlotHistoryDetailsModal'), FormButton = component('FormButton'), Screen = component('Screen');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const original = Module._load;
Module._load = function(request, ...args) {
  if (request === 'react') return { useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = value; }]; }, useCallback: fn => fn };
  if (request === 'react/jsx-runtime') return jsx;
  if (request === 'expo-router') return { Stack: { Screen }, useFocusEffect: fn => { focus = fn; }, useLocalSearchParams: () => ({ id: 'p' }) };
  if (request === 'react-native') return { FlatList: 'FlatList', View: 'View', StyleSheet: { create: x => x } };
  if (request === 'react-native-paper') return { Text: 'Text', ActivityIndicator: 'ActivityIndicator' };
  if (request === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
  if (request.endsWith('/components/FormControls')) return { FormButton };
  if (request.endsWith('/components/PlotHistoryDetailsModal')) return { PlotHistoryDetailsModal };
  if (request.endsWith('/components/PlotHistoryItem')) return { PlotHistoryItem };
  if (request.endsWith('/context/ProfileContext')) return { useProfile: () => ({ email: 'teste@example.com' }) };
  if (request.endsWith('/repositories/plotRepository')) return { plotRepository: { findById: () => missing ? undefined : ({ revisions: [{ data: { name: 'Talhão norte' } }] }) } };
  if (request.endsWith('/repositories/plotActivityRepository')) return { plotActivityRepository: { listHistory: () => { if (error) throw Error('falha'); return [{ activity: { id: 'a', plotId: 'p', category: 'Outros', status: 'cancelled' } }]; } } };
  if (request.endsWith('/theme/theme')) return { tokens: { color: {}, space: {} } };
  return original.call(this, request, ...args);
};
require.extensions['.ts'] = require.extensions['.tsx'] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
const HistoryScreen = require('../src/app/plot/[id].tsx').default;
Module._load = original;
function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const child of node) { const result = find(child, predicate); if (result) return result; } return; }
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}
function render() { cursor = 0; return HistoryScreen(); }
test('tela carrega talhão e cartões sem permitir edição', () => {
  state = []; error = false; missing = false; render(); focus();
  const tree = render();
  const list = find(tree, n => n.type === 'FlatList');
  assert.equal(find(tree, n => n.type === Screen).props.options.title, 'Histórico: Talhão norte');
  const card = list.props.renderItem({ item: list.props.data[0], index: 0 });
  assert.equal(card.type, PlotHistoryItem);
  assert.equal(card.props.entry.status, 'Cancelada');
  assert.equal(card.props.last, true);
  card.props.onShowDetails();
  const withModal = render();
  const modal = find(withModal, n => n.type === PlotHistoryDetailsModal);
  assert.equal(modal.props.entry.status, 'Cancelada');
  modal.props.onClose();
  assert.equal(find(render(), n => n.type === PlotHistoryDetailsModal), undefined);
});
test('tela oferece nova tentativa ao falhar e informa talhão ausente', () => {
  state = []; error = true; missing = false; let initial = render();
  assert.equal(find(initial, n => n.type === Screen).props.options.title, 'Histórico do talhão');
  focus();
  let tree = render();
  const retry = find(tree, n => n.type === FormButton && n.props.label === 'Tentar novamente');
  assert.ok(retry);
  error = false; retry.props.onPress();
  assert.ok(find(render(), n => n.type === 'FlatList'));
  state = []; missing = true; render(); focus(); tree = render();
  assert.ok(find(tree, n => n.type === 'Text' && n.props.children === 'Este talhão não está mais disponível.'));
});
