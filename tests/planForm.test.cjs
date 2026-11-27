// @ts-nocheck: usa mocks do Node para testar sem dados reais.
// Exercita o formulário com estado simulado, sem acessar o perfil real.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
let states, cursor, saved, prevention, alerts;
const component = name => Object.assign(() => null, { displayName: name });
const FormField = component('FormField'), FormButton = component('FormButton'), SelectField = component('SelectField');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const react = {
  useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
  useRef(initial) { const i = cursor++; return (states[i] ??= { current: initial }); },
};
const old = Module._load;
Module._load = function(request, ...args) {
  if (request === 'react') return react;
  if (request === 'react/jsx-runtime') return jsx;
  if (request === 'react-native') return { Alert: { alert: (...args) => { alerts = args; } }, Keyboard: { dismiss() {} }, KeyboardAvoidingView: 'KeyboardAvoidingView', ScrollView: 'ScrollView', StyleSheet: { create: x => x }, View: 'View' };
  if (request === 'react-native-paper') return { Switch: 'Switch', Text: 'Text' };
  if (request === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
  if (request === 'expo-router') return { router: { dismissTo() {} }, usePreventRemove: enabled => { prevention = enabled; return () => {}; } };
  if (request === 'expo-router/react-navigation') return { useHeaderHeight: () => 0 };
  if (request.endsWith('/context/ProfileContext')) return { useProfile: () => ({ email: 'teste@example.com' }) };
  if (request.endsWith('/repositories/planRepository')) return { planRepository: { updateWithActivities: (...args) => { saved = args; }, createWithActivities: (...args) => { saved = args; } } };
  if (request === './FormControls') return { FormField, FormButton };
  if (request === './DiscardChangesModal') return { DiscardChangesModal: component('DiscardChangesModal') };
  if (request === './SelectField') return { SelectField };
  if (request.endsWith('/theme/theme')) return { theme: { colors: {} }, tokens: { color: {}, space: {}, radius: {}, size: {} } };
  return old.call(this, request, ...args);
};
require.extensions['.ts'] = require.extensions['.tsx'] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
const { PlanForm } = require('../src/components/PlanForm.tsx');
Module._load = old;
function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const child of node) { const result = find(child, predicate); if (result) return result; } return; }
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}
const initialPlan = { id: 'plan', profileEmail: 'teste@example.com', name: 'Original', description: 'Descrição', createdAt: '2026-01-01T00:00:00.000Z', activities: [{ id: 'activity', category: 'Irrigação', notes: 'Original', plannedDate: '2026-01-02T00:00:00.000Z', notify: false }] };
const render = () => { cursor = 0; return PlanForm({ initialPlan }); };
test('edita plano e atividade em rascunho e salva mantendo identidade e data', () => {
  states = []; cursor = 0; saved = undefined;
  let tree = render();
  assert.equal(prevention, false);
  find(tree, n => n.type === FormField && n.props.id === 'plan-name').props.onChangeText('Alterado');
  tree = render();
  assert.equal(prevention, true);
  find(tree, n => n.type === FormButton && n.props.label === 'Editar atividade').props.onPress();
  tree = render();
  find(tree, n => n.type === FormField && n.props.id === 'activity-notes').props.onChangeText('');
  tree = render();
  find(tree, n => n.type === FormButton && n.props.label === 'Concluir edição da atividade').props.onPress();
  tree = render();
  assert.equal(saved, undefined);
  find(tree, n => n.type === FormButton && n.props.label === 'Salvar plano').props.onPress();
  assert.equal(saved[1], 'plan');
  assert.equal(saved[2].name, 'Alterado');
  assert.equal(saved[3][0].id, 'activity');
  assert.equal(saved[3][0].notes, undefined);
  assert.equal(saved[3][0].plannedDate, '2026-01-02T00:00:00.000Z');
});

test('remoção confirmada fica no rascunho até salvar', () => {
  states = []; cursor = 0; saved = undefined; alerts = undefined;
  let tree = render();
  find(tree, n => n.type === FormButton && n.props.label === 'Remover atividade').props.onPress();
  assert.equal(saved, undefined);
  alerts[2].find(button => button.text === 'Remover').onPress();
  tree = render();
  assert.equal(prevention, true);
  find(tree, n => n.type === FormButton && n.props.label === 'Salvar plano').props.onPress();
  assert.deepEqual(saved[3], []);
});
