const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
let states = [], cursor = 0, prevention, tree;
const component = (name) => Object.assign(() => null, { displayName: name });
const react = { useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; }, useRef(initial) { const i = cursor++; return states[i] ??= { current: initial }; }, useEffect() {} };
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
const form = { FormField: component('FormField'), FormButton: component('FormButton'), PlotRemoveButton: component('PlotRemoveButton') };
const modal = component('DiscardChangesModal');
const original = Module._load;
Module._load = function(request, ...args) {
 if (request === 'react') return react;
 if (request === 'react/jsx-runtime') return jsx;
 if (request === 'react-native') return { Keyboard: { dismiss() {} }, StyleSheet: { create: x => x }, KeyboardAvoidingView: 'KeyboardAvoidingView', ScrollView: 'ScrollView', View: 'View' };
 if (request === 'react-native-paper') return { Text: 'Text' };
 if (request === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
 if (request === 'expo-router/react-navigation') return { useHeaderHeight: () => 0 };
 if (request === 'expo-router') return { Stack: { Screen: component('Screen') }, useLocalSearchParams: () => ({}), router: { dismissTo() {} }, usePreventRemove: (enabled, callback) => { prevention = { enabled, callback }; return () => {}; } };
 if (request.includes('repositories/plotRepository')) return { plotRepository: {} };
 if (request.includes('context/ProfileContext')) return { useProfile: () => ({ email: 'test@example.com' }) };
 if (request.includes('components/FormControls')) return form;
 if (request.includes('components/DiscardChangesModal')) return { DiscardChangesModal: modal };
 if (request.includes('theme/theme')) return { theme: { colors: {} }, tokens: { color: {}, space: {}, radius: {}, size: {} } };
 return original.call(this, request, ...args);
};
require.extensions['.ts'] = require.extensions['.tsx'] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
const Screen = require('../src/app/createPlot.tsx').default;
Module._load = original;
function render() { cursor = 0; tree = Screen(); }
function find(node, predicate) { if (!node || typeof node !== 'object') return; if (predicate(node)) return node; for (const child of [].concat(node.props?.children ?? [])) { const found = find(child, predicate); if (found) return found; } }
test('edição de talhão impede saída e permite continuar ou descartar', () => {
 states = []; prevention = undefined; render();
 find(tree, n => n.type === form.FormField && n.props.id === 'plot-name').props.onChangeText('Talhão'); render();
 assert.equal(prevention?.enabled, true, 'o retorno deve ser interceptado');
 let repeated = 0; prevention.callback({ repeat: () => repeated++ }); render();
 let dialog = find(tree, n => n.type === modal); assert.equal(dialog.props.visible, true);
 dialog.props.onContinue(); render(); assert.equal(repeated, 0); assert.equal(find(tree, n => n.type === form.FormField && n.props.id === 'plot-name').props.value, 'Talhão');
 prevention.callback({ repeat: () => repeated++ }); render(); dialog = find(tree, n => n.type === modal); dialog.props.onDiscard(); assert.equal(repeated, 1);
});
