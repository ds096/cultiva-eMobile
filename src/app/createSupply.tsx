import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import {
  router,
  Stack,
  useLocalSearchParams,
  usePreventRemove,
} from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  FormButton,
  FormField,
  type FormInput,
} from "../components/FormControls";
import { useProfile } from "../context/ProfileContext";
import {
  normalizeSupplyDecimal,
  normalizeSupplyInput,
  normalizeStoredSupplyInput,
  SUPPLY_UNITS,
  type Supply,
  type SupplyUnit,
} from "../domain/supply";
import { supplyRepository } from "../repositories/supplyRepository";
import { theme, tokens } from "../theme/theme";
import { DateField } from "../components/DateField";
import { DiscardChangesModal } from "../components/DiscardChangesModal";
import { isSupplyDecimalEditingValue } from "../utilities/supplyDecimalInput";
import { SelectField } from "../components/SelectField";

type Field = "name" | "quantity" | "unit" | "totalCost" | "purchaseDate";
type Errors = Partial<Record<Field, string>>;

export default function CreateSupplyScreen() {
  const { email } = useProfile();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [loaded] = useState<{ supply?: Supply; error?: string }>(() => {
    if (!id) return {};
    try {
      const supply = email && supplyRepository.getById(email, id);
      return supply
        ? { supply }
        : { error: "Insumo não encontrado neste perfil." };
    } catch {
      return { error: "Não foi possível carregar o insumo." };
    }
  });
  const initial = loaded.supply;
  const headerHeight = useHeaderHeight();
  const [name, setName] = useState(initial?.name ?? "");
  const [quantity, setQuantity] = useState(initial?.quantity ?? "");
  const [unit, setUnit] = useState<SupplyUnit | "">(initial?.unit ?? "");
  const [totalCost, setTotalCost] = useState(initial?.totalCost ?? "");
  const [purchaseDate, setPurchaseDate] = useState(initial?.purchaseDate ?? "");
  const [exhausted, setExhausted] = useState(initial?.exhausted ?? false);
  const [errors, setErrors] = useState<Errors>({});
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const saveLock = useRef(false);
  const pendingRemoval = useRef<(() => void) | null>(null);
  const [discardVisible, setDiscardVisible] = useState(false);
  const quantityRef = useRef<FormInput>(null);
  const costRef = useRef<FormInput>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [initialForm] = useState(() =>
    JSON.stringify({
      name,
      quantity,
      unit,
      totalCost,
      purchaseDate,
      exhausted,
    }),
  );
  const dirty =
    JSON.stringify({
      name,
      quantity,
      unit,
      totalCost,
      purchaseDate,
      exhausted,
    }) !== initialForm;
  // Protege o rascunho ao voltar pelo cabeçalho ou pelo Android.
  const disablePrevention = usePreventRemove(
    dirty && !leaving,
    ({ repeat }) => {
      // Guarda a navegação solicitada até o usuário confirmar o descarte.
      pendingRemoval.current = repeat;
      Keyboard.dismiss();
      setDiscardVisible(true);
    },
  );

  function clearError(field: Field) {
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    setFeedback("");
  }
  function showError(message: string) {
    setFeedback(message);
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }
  function save() {
    if (saveLock.current) return;
    const next: Errors = {};
    if (!name.trim()) next.name = "Informe o nome do insumo.";
    try {
      normalizeSupplyDecimal(quantity, false);
    } catch {
      next.quantity =
        "Informe uma quantidade maior que zero, com até duas casas decimais.";
    }
    if (!unit) next.unit = "Selecione a unidade de medida.";
    try {
      normalizeSupplyDecimal(totalCost, true);
    } catch {
      next.totalCost =
        "Informe um custo não negativo, com até duas casas decimais.";
    }
    if (!purchaseDate && !id) next.purchaseDate = "Selecione a data da compra.";
    setErrors(next);
    if (Object.keys(next).length || !unit) {
      showError("Revise os campos indicados antes de salvar.");
      return;
    }
    saveLock.current = true;
    setSaving(true);
    try {
      if (!email) throw new Error("Perfil não identificado.");
      // O domínio normaliza as strings antes da escrita do repositório.
      if (id) {
        if (!initial || initial.profileEmail !== email)
          throw new Error("Insumo indisponível.");
        const input = normalizeStoredSupplyInput({
          name,
          quantity,
          unit,
          totalCost,
          purchaseDate: purchaseDate || undefined,
          notes: initial.notes,
        });
        supplyRepository.update(email, id, { ...input, exhausted });
      } else {
        supplyRepository.create(
          email,
          normalizeSupplyInput({
            name,
            quantity,
            unit,
            totalCost,
            purchaseDate,
          }),
        );
      }
    } catch {
      saveLock.current = false;
      setSaving(false);
      showError(
        "Não foi possível salvar o insumo. Seus campos foram mantidos; tente novamente.",
      );
      return;
    }
    setLeaving(true);
    disablePrevention();
    Keyboard.dismiss();
    router.dismissTo("/supplies");
  }

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <Stack.Screen
        options={{ title: id ? "Editar insumo" : "Cadastrar insumo" }}
      />
      {loaded.error ? (
        <Text accessibilityRole="alert">{loaded.error}</Text>
      ) : (
        <>
          <DiscardChangesModal
            visible={discardVisible}
            onContinue={() => {
              pendingRemoval.current = null;
              setDiscardVisible(false);
            }}
            onDiscard={() => {
              const repeat = pendingRemoval.current;
              pendingRemoval.current = null;
              setDiscardVisible(false);
              setLeaving(true);
              repeat?.();
            }}
          />
          <KeyboardAvoidingView
            behavior="padding"
            keyboardVerticalOffset={headerHeight}
            style={styles.flex}
          >
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <View style={styles.form}>
                {feedback ? (
                  <Text
                    variant="bodyLarge"
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                    style={styles.error}
                  >
                    {feedback}
                  </Text>
                ) : null}
                <FormField
                  id="supply-name"
                  label="Nome"
                  value={name}
                  onChangeText={(value) => {
                    setName(value);
                    clearError("name");
                  }}
                  error={errors.name}
                  editable={!saving}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => quantityRef.current?.focus()}
                />
                <FormField
                  id="supply-quantity"
                  inputRef={quantityRef}
                  label="Quantidade"
                  value={quantity}
                  onChangeText={(value) => {
                    if (isSupplyDecimalEditingValue(value)) {
                      setQuantity(value);
                      clearError("quantity");
                    }
                  }}
                  error={errors.quantity}
                  keyboardType="decimal-pad"
                  editable={!saving}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => costRef.current?.focus()}
                />
                <View style={styles.field}>
                  <Text variant="labelLarge">Unidade de medida</Text>
                  <View
                    style={styles.units}
                    accessibilityRole="radiogroup"
                    accessibilityLabel="Unidade de medida"
                  >
                    {SUPPLY_UNITS.map((item) => (
                      <Pressable
                        key={item}
                        onPress={() => {
                          setUnit(item);
                          clearError("unit");
                        }}
                        disabled={saving}
                        accessibilityRole="radio"
                        accessibilityLabel={item}
                        accessibilityState={{
                          checked: unit === item,
                          disabled: saving,
                        }}
                        style={[
                          styles.unit,
                          unit === item && styles.unitSelected,
                        ]}
                      >
                        <Text variant="bodyLarge">{item}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {errors.unit ? (
                    <Text
                      variant="bodyMedium"
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      style={styles.error}
                    >
                      {errors.unit}
                    </Text>
                  ) : null}
                </View>
                <FormField
                  id="supply-cost"
                  inputRef={costRef}
                  label="Custo total da aquisição (R$)"
                  value={totalCost}
                  onChangeText={(value) => {
                    if (isSupplyDecimalEditingValue(value)) {
                      setTotalCost(value);
                      clearError("totalCost");
                    }
                  }}
                  error={errors.totalCost}
                  keyboardType="decimal-pad"
                  editable={!saving}
                  returnKeyType="done"
                  submitBehavior="blurAndSubmit"
                />
                <DateField
                  label="Data da compra"
                  value={purchaseDate}
                  error={errors.purchaseDate}
                  disabled={saving}
                  onChange={(value) => {
                    setPurchaseDate(value);
                    clearError("purchaseDate");
                  }}
                />
                {id && (
                  <SelectField
                    label="Situação"
                    title="Selecionar situação"
                    value={exhausted ? "exhausted" : "available"}
                    options={[
                      { value: "available", label: "Disponível" },
                      { value: "exhausted", label: "Esgotado" },
                    ]}
                    disabled={saving}
                    onChange={(value) => setExhausted(value === "exhausted")}
                  />
                )}
                <FormButton
                  label={saving ? "Salvando insumo..." : "Salvar insumo"}
                  onPress={save}
                  disabled={saving}
                  loading={saving}
                />
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, alignItems: "center", padding: tokens.space.md },
  form: {
    width: "100%",
    maxWidth: tokens.size.formWidth,
    gap: tokens.space.lg,
  },
  field: { gap: tokens.space.sm },
  units: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space.sm },
  unit: {
    minWidth: tokens.size.touch,
    minHeight: tokens.size.touch,
    paddingHorizontal: tokens.space.md,
    paddingVertical: tokens.space.sm,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: tokens.color.controlBorder,
    borderRadius: tokens.radius.input,
    backgroundColor: tokens.color.surface,
  },
  unitSelected: {
    borderColor: tokens.color.primary,
    backgroundColor: tokens.color.successBg,
    borderWidth: 2,
  },
  error: { color: tokens.color.error },
});
