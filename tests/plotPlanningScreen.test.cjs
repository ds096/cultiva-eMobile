// Verifica título, ordenação e navegação sem acessar dados reais.
// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
let state, cursor, callback, navigation, saved, params;
const component = name => Object.assign(() => null, { displayName: name });
const PlotActivityCard = component('PlotActivityCard');
const Screen = component('Stack.Screen');
const CalendarActivityForm = component('CalendarActivityForm');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const list = [
  { id: 'b', plotId: 'plot', category: 'Outros', plannedDate: '2026-12-01T00:00:00.000Z', status: 'open' },
  { id: 'a', plotId: 'plot', category: 'Irrigação', plannedDate: '2026-11-01T00:00:00.000Z', status: 'open' },
  { id: 'done', plotId: 'plot', category: 'Outros', plannedDate: '2026-10-01T00:00:00.000Z', status: 'completed' },
  { id: 'no-date', plotId: 'plot', category: 'Outros', status: 'open' },
];
const original = Module._load;
Module._load = function(request, ...args) {
  if (request === 'react') return { useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = value; }]; }, useCallback: fn => fn };
  if (request === 'react/jsx-runtime') return jsx;
  if (request === 'expo-router') {
    const navigate = value => { navigation = value; };
    return { router: { push: navigate, dismissTo: navigate }, Stack: { Screen }, useFocusEffect: fn => { callback = fn; }, useLocalSearchParams: () => params };
  }
  if (request === 'react-native') return { FlatList: 'FlatList', View: 'View', StyleSheet: { create: x => x } };
  if (request === 'react-native-paper') return { Text: 'Text', ActivityIndicator: 'ActivityIndicator' };
  if (request === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
  if (request.endsWith('/components/FormControls')) return { FormButton: component('FormButton') };
  if (request.endsWith('/components/PlotActivityCard')) return { PlotActivityCard };
  if (request.endsWith('/components/CalendarActivityForm')) return { CalendarActivityForm };
  if (request.endsWith('/context/ProfileContext')) return { useProfile: () => ({ email: 'teste@example.com' }) };
  if (request.endsWith('/repositories/plotRepository')) {
    const plot = { id: 'plot', revisions: [{ data: { name: 'Talhão Norte' } }] };
    return { plotRepository: { findById: () => plot, list: () => [plot] } };
  }
  if (request.endsWith('/repositories/plotActivityRepository')) return { plotActivityRepository: { list: () => list, createPlanned: (email, command) => {
    saved = { email, command };
    return { plannedDate: command.input.plannedDate };
  } } };
  if (request.endsWith('/utilities/useLocalCalendarDay')) return { useLocalCalendarDay: () => '2026-11-01' };
  if (request.endsWith('/theme/theme')) return { tokens: { color: {}, space: {} } };
  return original.call(this, request, ...args);
};
require.extensions['.ts'] = require.extensions['.tsx'] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
const PlotPlanning = require('../src/app/plotPlanning/[id].tsx').default;
const ActivityFormScreen = require('../src/app/activityForm.tsx').default;
Module._load = original;
function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const child of node) { const item = find(child, predicate); if (item) return item; } return; }
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}
test('título usa o talhão, ordena datas e abre lançamento da atividade', () => {
  state = []; cursor = 0; navigation = undefined;
  params = { id: 'plot' };
  PlotPlanning(); callback(); cursor = 0;
  const tree = PlotPlanning();
  assert.equal(find(tree, n => n.type === Screen).props.options.title, 'Planejamento: Talhão Norte');
  const flat = find(tree, n => n.type === 'FlatList');
  assert.deepEqual(flat.props.data.map(item => item.id), ['a', 'b', 'no-date']);
  const card = flat.props.renderItem({ item: flat.props.data[0] });
  assert.equal(card.type, PlotActivityCard);
  card.props.onPress();
  assert.deepEqual(navigation, { pathname: '/activityForm', params: { mode: 'planned', activityId: 'a' } });
  find(flat.props.ListHeaderComponent, n => n.props?.label === 'Planejar').props.onPress();
  assert.deepEqual(navigation, { pathname: '/activityForm', params: { mode: 'plan', plotId: 'plot' } });
});

test('formulário avulso prende o talhão e retorna ao planejamento após salvar', () => {
  state = []; cursor = 0; navigation = undefined;
  params = { mode: 'plan', plotId: 'plot' };
  ActivityFormScreen(); callback(); cursor = 0;
  const form = find(ActivityFormScreen(), n => n.type === CalendarActivityForm);
  assert.equal(form.props.fixedPlotId, 'plot');
  const command = { kind: 'plan', id: 'new', plotId: 'plot', input: { category: 'Irrigação', plannedDate: '2026-11-09' } };
  const result = form.props.onSave(command);
  assert.equal(result.status, 'saved');
  assert.deepEqual(saved, { email: 'teste@example.com', command });
  form.props.onSaved(command.id, result.date);
  assert.deepEqual(navigation, { pathname: '/plotPlanning/[id]', params: { id: 'plot' } });
});
