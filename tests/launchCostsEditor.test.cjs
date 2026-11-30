// @ts-nocheck: exercita a seleção sem acesso a dados reais ou ao Android.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const ts = require("typescript");

let state, cursor;
const component = (name) => Object.assign(() => null, { displayName: name });
const FormButton = component("FormButton");
const FormField = component("FormField");
const FieldModal = component("FieldModal");
const FieldTrigger = component("FieldTrigger");
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
const original = Module._load;
Module._load = function (request, ...args) {
  if (request === "react") return { useState(initial) {
    const index = cursor++;
    if (!(index in state)) state[index] = initial;
    return [state[index], (value) => { state[index] = typeof value === "function" ? value(state[index]) : value; }];
  } };
  if (request === "react/jsx-runtime") return jsx;
  if (request === "react-native") return { Keyboard: { dismiss() {} }, ScrollView: "ScrollView", View: "View", StyleSheet: { create: (value) => value } };
  if (request === "react-native-paper") return { Text: "Text", TouchableRipple: "TouchableRipple" };
  if (request === "@react-native-vector-icons/material-design-icons") return { MaterialDesignIcons: "Icon" };
  if (request === "./FormControls") return { FormButton, FormField };
  if (request === "./SelectField") return { FieldModal, FieldTrigger };
  if (request.endsWith("/theme/theme")) return { tokens: { color: {}, space: {}, radius: {}, size: {} } };
  return original.call(this, request, ...args);
};
require.extensions[".ts"] = require.extensions[".tsx"] = (module, filename) =>
  module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
const { LaunchCostsEditor } = require("../src/components/LaunchCostsEditor.tsx");
Module._load = original;

function find(node, predicate) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) { const found = find(child, predicate); if (found) return found; }
    return;
  }
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}
function textOf(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  return textOf(node.props?.children);
}

test("seleção mantém insumo esgotado e exige confirmação quando a unidade muda", () => {
  state = []; cursor = 0;
  const used = [{ supplyId: "old", name: "Adubo", unit: "kg", acquiredQuantity: "10", acquiredCost: "20", quantity: "2", cost: "4.00" }];
  const supplies = [
    { id: "old", name: "Adubo", unit: "g", quantity: "100", totalCost: "50", exhausted: true },
    { id: "new", name: "Calcário", unit: "kg", quantity: "10", totalCost: "10", exhausted: false },
  ];
  let changed, confirmed;
  const props = { labor: "", used, supplies, confirmedUnits: {}, disabled: false,
    onLaborChange() {}, onUsedChange: (value) => { changed = value; }, onConfirmUnit: (...value) => { confirmed = value; } };
  const render = () => { cursor = 0; return LaunchCostsEditor(props); };
  let tree = render();
  assert.match(textOf(tree), /R\$ 1,00/);
  assert.match(textOf(tree), /unidade mudou de\s+kg\s+para\s+g/);
  find(tree, (node) => node.type === FormButton && node.props.label === "Confirmar quantidade em g").props.onPress();
  assert.deepEqual(confirmed, ["old", "g"]);
  find(tree, (node) => node.type === FieldTrigger).props.onPress();
  tree = render();
  const modal = find(tree, (node) => node.type === FieldModal);
  find(modal, (node) => node.type === "TouchableRipple" && node.props.accessibilityLabel.startsWith("Calcário")).props.onPress();
  tree = render();
  find(tree, (node) => node.type === FormButton && node.props.label === "Confirmar").props.onPress();
  assert.deepEqual(changed.map((item) => item.supplyId), ["old", "new"]);
});
