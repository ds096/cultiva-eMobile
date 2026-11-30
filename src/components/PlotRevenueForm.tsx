import { randomUUID } from "expo-crypto";
import { usePreventRemove } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef, useState, type ComponentRef } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
} from "react-native";
import { Text } from "react-native-paper";
import {
  normalizeRevenueAmount,
  normalizeRevenueDate,
  type PlotRevenueInput,
} from "../domain/plotRevenue";
import { tokens } from "../theme/theme";
import { localCalendarDay } from "../utilities/activityDateInput";
import {
  formatMoneyTyping,
} from "../utilities/supplyDecimalInput";
import { useLocalCalendarDay } from "../utilities/useLocalCalendarDay";
import { DateField } from "./DateField";
import { DiscardChangesModal } from "./DiscardChangesModal";
import { FormButton, FormField } from "./FormControls";

type RevenueCommand = PlotRevenueInput & { id: string };
type SaveResult =
  | { saved: true }
  | { saved: false; message: string; retrySameCommand?: boolean };

export function PlotRevenueForm({
  plotName,
  onSave,
  onSaved,
}: {
  plotName: string;
  onSave: (command: RevenueCommand) => SaveResult;
  onSaved: () => void;
}) {
  const today = useLocalCalendarDay();
  const headerHeight = useHeaderHeight();
  const [initialDate] = useState(today);
  const [date, setDate] = useState(initialDate);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({});
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);
  const pendingRemoval = useRef<(() => void) | null>(null);
  const pendingSave = useRef<RevenueCommand | null>(null);
  const saveLock = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const locked = saving || retrying;
  const dirty = Boolean(
    amount || description || date !== initialDate || retrying,
  );
  const disablePrevention = usePreventRemove(
    dirty && !leaving,
    ({ repeat }) => {
      pendingRemoval.current = repeat;
      Keyboard.dismiss();
      setDiscardVisible(true);
    },
  );

  function save() {
    if (saveLock.current) return;
    let command = pendingSave.current;
    if (!command) {
      const nextErrors: typeof errors = {};
      let normalizedAmount: string | undefined;
      let normalizedDate: string | undefined;
      try {
        normalizedAmount = normalizeRevenueAmount(amount);
      } catch {
        nextErrors.amount =
          "Informe um valor maior que zero com até duas casas decimais.";
      }
      try {
        normalizedDate = normalizeRevenueDate(
          date,
          localCalendarDay(new Date()),
        );
      } catch (error) {
        nextErrors.date =
          error instanceof Error ? error.message : "Informe uma data válida.";
      }
      setErrors(nextErrors);
      if (!normalizedAmount || !normalizedDate) {
        Keyboard.dismiss();
        scroll.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      command = {
        id: randomUUID(),
        amount: normalizedAmount,
        date: normalizedDate,
        description,
      };
    }
    saveLock.current = true;
    setSaving(true);
    Keyboard.dismiss();
    const result = onSave(command);
    if (!result.saved) {
      // O reenvio usa os mesmos dados se a confirmação da escrita for perdida.
      pendingSave.current = result.retrySameCommand ? command : null;
      setRetrying(Boolean(result.retrySameCommand));
      setFeedback(result.message);
      setSaving(false);
      saveLock.current = false;
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setLeaving(true);
    disablePrevention();
    onSaved();
  }

  return (
    <>
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
        style={styles.flex}
      >
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text variant="titleLarge" accessibilityRole="header">
            {plotName}
          </Text>
          {feedback && (
            <Text accessibilityRole="alert" style={styles.error}>
              {feedback}
            </Text>
          )}
          <FormField
            id="plot-revenue-amount"
            label="Valor da receita (R$)"
            keyboardType="decimal-pad"
            value={amount}
            error={errors.amount}
            editable={!locked}
            onChangeText={(value) => {
              setAmount((previous) => formatMoneyTyping(value, previous));
              setErrors((previous) => ({ ...previous, amount: undefined }));
              setFeedback("");
            }}
          />
          <DateField
            label="Data da receita"
            value={date}
            error={errors.date}
            maxDate={today}
            disabled={locked}
            onChange={(value) => {
              setDate(value.slice(0, 10));
              setErrors((previous) => ({ ...previous, date: undefined }));
              setFeedback("");
            }}
          />
          <FormField
            id="plot-revenue-description"
            label="Descrição (opcional)"
            value={description}
            editable={!locked}
            onChangeText={(value) => {
              setDescription(value);
              setFeedback("");
            }}
          />
          <FormButton
            label={
              saving
                ? "Salvando receita…"
                : retrying
                  ? "Tentar salvar novamente"
                  : "Salvar receita"
            }
            onPress={save}
            loading={saving}
          />
        </ScrollView>
      </KeyboardAvoidingView>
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
          repeat?.();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: tokens.space.md, gap: tokens.space.md },
  error: { color: tokens.color.error },
});
