// @ts-nocheck: simula os componentes e o estado sem acessar dados do aparelho.
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const ts = require("typescript");
let states, cursor, effects, saved;
const component = (name) => Object.assign(() => null, { displayName: name });
const DiscardChangesModal = component("DiscardChangesModal"),
  CardActions = component("CardActions"),
  FormField = component("FormField"),
  FormButton = component("FormButton"),
  SelectField = component("SelectField"),
  FieldTrigger = component("FieldTrigger"),
  FieldModal = component("FieldModal");
const supply = (id, name) => ({
  id,
  name,
  quantity: "10",
  totalCost: "100",
  unit: "kg",
  createdAt: "2026-01-01T12:00:00Z",
  exhausted: false,
});
const supplies = [{ ...supply("a", "Adubo"), purchaseDate: "2030-02-28T00:00:00.000Z" }, supply("b", "Calcário")];
const jsx = {
  jsx: (type, props) => ({ type, props }),
  jsxs: (type, props) => ({ type, props }),
  Fragment: "Fragment",
};
const react = {
  useState(initial) {
    const i = cursor++;
    if (!(i in states))
      states[i] = typeof initial === "function" ? initial() : initial;
    return [
      states[i],
      (value) => {
        states[i] = typeof value === "function" ? value(states[i]) : value;
      },
    ];
  },
  useRef(initial) {
    const i = cursor++;
    return (states[i] ??= { current: initial });
  },
  useEffect(fn) {
    if (!effects.length) effects.push(fn);
  },
};
const original = Module._load;
Module._load = function (request, ...args) {
  if (request === "react") return react;
  if (request === "react/jsx-runtime") return jsx;
  if (request === "react-native")
    return {
      Keyboard: { dismiss() {} },
      StyleSheet: { create: (x) => x },
      KeyboardAvoidingView: "KeyboardAvoidingView",
      ScrollView: "ScrollView",
      View: "View",
    };
  if (request === "react-native-paper")
    return { Text: "Text", TouchableRipple: "TouchableRipple", Switch: "Switch" };
  if (request === "@react-native-vector-icons/material-design-icons")
    return { MaterialDesignIcons: component("Icon") };
  if (request === "expo-crypto") return { randomUUID: () => "launch-id" };
  if (request === "expo-router") return { usePreventRemove: () => () => {} };
  if (request === "expo-router/react-navigation")
    return { useHeaderHeight: () => 0 };
  if (request.endsWith("/repositories/supplyRepository"))
    return { supplyRepository: { list: () => supplies } };
  if (request.endsWith("/utilities/useLocalCalendarDay"))
    return { useLocalCalendarDay: () => "2026-01-01" };
  if (request === "./FormControls") return { CardActions, FormField, FormButton };
  if (request === "./SelectField")
    return { SelectField, FieldTrigger, FieldModal };
  if (request === "./DateField") return { DateField: component("DateField") };
  if (request === "./DiscardChangesModal")
    return { DiscardChangesModal };
  if (request.endsWith("/theme/theme"))
    return { tokens: { color: {}, space: {}, radius: {}, size: {} } };
  return original.call(this, request, ...args);
};
require.extensions[".ts"] = require.extensions[".tsx"] = (mod, filename) =>
  mod._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    filename,
  );
const {
  CalendarActivityForm,
} = require("../src/components/CalendarActivityForm.tsx");
Module._load = original;
function find(node, predicate) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, predicate);
      if (found) return found;
    }
    return;
  }
  if (predicate(node)) return node;
  for (const child of [].concat(node.props?.children ?? [])) {
    const found = find(child, predicate);
    if (found) return found;
  }
}
const props = {
  mode: "standalone",
  profileEmail: "test@example.com",
  plots: [{ id: "plot", revisions: [{ data: { name: "Talhão" } }] }],
  onSave: (command) => {
    saved = command;
    return { status: "saved" };
  },
  onSaved() {},
};
function render() {
  cursor = 0;
  return CalendarActivityForm(props);
}
test("modal seleciona e remove insumos preservando quantidades", async () => {
  states = [];
  cursor = 0;
  effects = [];
  saved = undefined;
  let tree = render();
  effects[0]();
  await Promise.resolve();
  tree = render();
  find(
    tree,
    (n) => n.type === SelectField && n.props.label === "Categoria",
  ).props.onChange("Irrigação");
  find(
    tree,
    (n) => n.type === FieldTrigger && n.props.label === "Insumos utilizados",
  ).props.onPress();
  tree = render();
  assert.match(find(tree, (n) => n.type === "TouchableRipple" && n.props.accessibilityLabel.startsWith("Adubo")).props.accessibilityLabel, /Compra: 28\/02\/2030/);
  assert.match(find(tree, (n) => n.type === "TouchableRipple" && n.props.accessibilityLabel.startsWith("Calcário")).props.accessibilityLabel, /Data de compra não informada/);
  find(
    tree,
    (n) =>
      n.type === "TouchableRipple" &&
      n.props.accessibilityLabel.startsWith("Adubo"),
  ).props.onPress();
  tree = render();
  assert.equal(find(tree, (n) => n.type === "TouchableRipple" && n.props.accessibilityLabel.startsWith("Adubo")).props.accessibilityState.checked, true);
  assert.ok(find(tree, (n) => n.type === "TouchableRipple" && n.props.accessibilityLabel.startsWith("Adubo")).props.style[1]);
  find(
    tree,
    (n) =>
      n.type === "TouchableRipple" &&
      n.props.accessibilityLabel.startsWith("Calcário"),
  ).props.onPress();
  tree = render();
  assert.equal(
    find(tree, (n) => n.type === FormField && n.props.id === "used-supply-a"),
    undefined,
  );
  find(
    tree,
    (n) => n.type === FormButton && n.props.label === "Confirmar",
  ).props.onPress();
  tree = render();
  assert.ok(
    find(tree, (n) => n.type === FormField && n.props.id === "used-supply-b"),
  );
  find(
    tree,
    (n) => n.type === FormField && n.props.id === "used-supply-a",
  ).props.onChangeText("2");
  tree = render();
  find(
    tree,
    (n) => n.type === FieldTrigger && n.props.label === "Insumos utilizados",
  ).props.onPress();
  tree = render();
  find(
    tree,
    (n) =>
      n.type === "TouchableRipple" &&
      n.props.accessibilityLabel.startsWith("Adubo"),
  ).props.onPress();
  tree = render();
  find(
    tree,
    (n) => n.type === FormButton && n.props.label === "Cancelar",
  ).props.onPress();
  tree = render();
  assert.equal(
    find(tree, (n) => n.type === FormField && n.props.id === "used-supply-a")
      .props.value,
    "2",
  );
  assert.equal(find(tree, (n) => n.type === FormButton && n.props.label === "Remover insumo"), undefined);
  find(tree, (n) => n.type === FieldTrigger && n.props.label === "Insumos utilizados").props.onPress();
  tree = render();
  find(tree, (n) => n.type === "TouchableRipple" && n.props.accessibilityLabel.startsWith("Calcário")).props.onPress();
  tree = render();
  find(tree, (n) => n.type === FormButton && n.props.label === "Confirmar").props.onPress();
  tree = render();
  assert.equal(find(tree, (n) => n.type === FormField && n.props.id === "used-supply-b"), undefined);
  assert.equal(find(tree, (n) => n.type === FormField && n.props.id === "used-supply-a").props.value, "2");
  find(
    tree,
    (n) => n.type === FormButton && n.props.label === "Salvar lançamento",
  ).props.onPress();
  assert.deepEqual(saved.supplies, [
    { supplyId: "a", quantity: "2" },
  ]);
});

test("observações permanecem disponíveis ao planejar", () => {
  states = [];
  cursor = 0;
  effects = [];
  const tree = CalendarActivityForm({ ...props, mode: "plan" });
  assert.ok(
    find(
      tree,
      (n) => n.type === FormField && n.props.id === "calendar-activity-notes",
    ),
  );
});

test("planejamento avulso permite desmarcar lembrete e grava a escolha", () => {
  states = []; cursor = 0; effects = []; saved = undefined;
  const planningProps = { ...props, mode: "plan", initialDate: "2026-01-01" };
  const renderPlanning = () => { cursor = 0; return CalendarActivityForm(planningProps); };
  let tree = renderPlanning();
  find(tree, (node) => node.type === SelectField && node.props.label === "Categoria").props.onChange("Irrigação");
  find(tree, (node) => node.type === "Switch" && node.props.accessibilityLabel === "Receber notificação para esta atividade").props.onValueChange(false);
  tree = renderPlanning();
  find(tree, (node) => node.type === FormButton && node.props.label === "Salvar planejamento").props.onPress();
  assert.equal(saved.kind, "plan");
  assert.equal(saved.input.notify, false);
});

test("mão de obra completa centavos ao sair sem preencher campo vazio", () => {
  states = [];
  cursor = 0;
  effects = [];
  let tree = render();
  const field = () => find(tree, (n) => n.type === FormField && n.props.id === "activity-labor-cost");
  for (const [input, expected] of [["", ""], ["236", "236,00"], ["12,5", "12,50"], ["12.34", "12,34"], [",5", "0,50"], ["0", "0,00"]]) {
    field().props.onChangeText(input);
    tree = render();
    field().props.onBlur();
    tree = render();
    assert.equal(field().props.value, expected);
  }
});

test("ao confirmar cancelamento, o carregamento aparece somente no botão cancelar", () => {
  states = []; cursor = 0; effects = [];
  const activityProps = { ...props, mode: "launch", activity: { id: "activity", plotId: "plot" } };
  const renderActivity = () => { cursor = 0; return CalendarActivityForm(activityProps); };
  let tree = renderActivity();
  find(tree, (n) => n.type === FormButton && n.props.label === "Cancelar atividade").props.onPress();
  tree = renderActivity();
  find(tree, (n) => n.type === DiscardChangesModal && n.props.title === "Cancelar atividade?").props.onDiscard();
  tree = renderActivity();
  const cancel = find(tree, (n) => n.type === FormButton && n.props.label === "Cancelando…");
  const save = find(tree, (n) => n.type === FormButton && n.props.label === "Salvar lançamento");
  assert.equal(cancel?.props.loading, true);
  assert.equal(save?.props.loading, false);
  assert.equal(saved.kind, "cancel");
});

test("nova tentativa de cancelamento permanece no botão cancelar", () => {
  states = []; cursor = 0; effects = [];
  const commands = [];
  const activityProps = { ...props, mode: "launch", activity: { id: "activity", plotId: "plot" }, onSave: (command) => {
    commands.push(command);
    return commands.length === 1 ? { status: "error", retrySameCommand: true, message: "Tente novamente" } : { status: "saved" };
  } };
  const renderActivity = () => { cursor = 0; return CalendarActivityForm(activityProps); };
  let tree = renderActivity();
  find(tree, (n) => n.type === FormButton && n.props.label === "Cancelar atividade").props.onPress();
  tree = renderActivity();
  find(tree, (n) => n.type === DiscardChangesModal && n.props.title === "Cancelar atividade?").props.onDiscard();
  tree = renderActivity();
  assert.equal(find(tree, (n) => n.type === FormButton && n.props.label === "Salvar lançamento").props.disabled, true);
  find(tree, (n) => n.type === FormButton && n.props.label === "Tentar cancelar novamente").props.onPress();
  tree = renderActivity();
  assert.equal(find(tree, (n) => n.type === FormButton && n.props.label === "Cancelando…").props.loading, true);
  assert.deepEqual(commands[0], commands[1]);
});

test("ao salvar lançamento, o carregamento permanece no botão salvar", () => {
  states = []; cursor = 0; effects = [];
  const activityProps = { ...props, mode: "launch", activity: { id: "activity", plotId: "plot" } };
  const renderActivity = () => { cursor = 0; return CalendarActivityForm(activityProps); };
  let tree = renderActivity();
  find(tree, (n) => n.type === FormButton && n.props.label === "Salvar lançamento").props.onPress();
  tree = renderActivity();
  assert.equal(find(tree, (n) => n.type === FormButton && n.props.label === "Salvando…").props.loading, true);
  assert.equal(find(tree, (n) => n.type === FormButton && n.props.label === "Cancelar atividade").props.loading, false);
});
