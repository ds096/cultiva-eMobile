import { randomUUID } from "expo-crypto";
import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { usePreventRemove } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Switch, Text, TouchableRipple } from "react-native-paper";
import {
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
  type PlanActivityInput,
} from "../domain/activity";
import { getCurrentRevision, type Plot } from "../domain/plot";
import {
  calculateLaunchCosts,
  formatCost,
  snapshotUsedSupply,
} from "../domain/activityCost";
import { normalizeSupplyDecimal, type Supply } from "../domain/supply";
import { supplyRepository } from "../repositories/supplyRepository";
import { completeMoneyDecimal, isSupplyDecimalEditingValue } from "../utilities/supplyDecimalInput";
import {
  validateExecutionDate,
  type PlotActivity,
} from "../domain/plotActivity";
import type { LaunchActivityCommand } from "../repositories/plotActivityRepository";
import { tokens } from "../theme/theme";
import { formatDate, localCalendarDay } from "../utilities/activityDateInput";
import { useLocalCalendarDay } from "../utilities/useLocalCalendarDay";
import { DateField } from "./DateField";
import { DiscardChangesModal } from "./DiscardChangesModal";
import { CardActions, FormButton, FormField } from "./FormControls";
import { FieldModal, FieldTrigger, SelectField } from "./SelectField";

const categories = ACTIVITY_CATEGORIES.map((label) => ({
  value: label,
  label,
}));
type Field = "plot" | "category" | "date";
type Errors = Partial<Record<Field, string>>;

function quantityError(value: string): string | undefined {
  try {
    normalizeSupplyDecimal(value || "0", true);
    return undefined;
  } catch {
    return "Informe uma quantidade com até duas casas decimais.";
  }
}

export type CalendarActivityMode = "plan" | "standalone" | "planned";
export type CalendarActivityCommand =
  | { kind: "plan"; id: string; plotId: string; input: PlanActivityInput }
  | { kind: "cancel"; activityId: string }
  | LaunchActivityCommand;

type Props = {
  profileEmail: string;
  mode: CalendarActivityMode;
  initialDate?: string;
  plots: Plot[];
  fixedPlotId?: string;
  activity?: PlotActivity;
  onSave: (
    command: CalendarActivityCommand,
  ) =>
    | { status: "saved"; date?: string }
    | { status: "error"; message: string; retrySameCommand?: boolean };
  onSaved: (id: string, date?: string, cancelled?: boolean) => void;
};

export function CalendarActivityForm({
  profileEmail,
  mode,
  initialDate,
  plots,
  fixedPlotId,
  activity,
  onSave,
  onSaved,
}: Props) {
  const planning = mode === "plan";
  const headerHeight = useHeaderHeight();
  const today = useLocalCalendarDay();
  const [initialValue] = useState(() =>
    planning
      ? initialDate
      : mode === "standalone" && initialDate && initialDate <= today
        ? initialDate
        : today,
  );
  const [date, setDate] = useState(initialValue);
  const [plotId, setPlotId] = useState(
    activity?.plotId ?? fixedPlotId ?? (plots.length === 1 ? plots[0].id : ""),
  );
  const [category, setCategory] = useState<ActivityCategory>();
  const [notes, setNotes] = useState("");
  const [notify, setNotify] = useState(true);
  const [laborCost, setLaborCost] = useState("");
  const [supplyState, setSupplyState] = useState<{
    status: "loading" | "error" | "ready";
    supplies: Supply[];
  }>({ status: "loading", supplies: [] });
  const [usedSupplies, setUsedSupplies] = useState<
    { supply: Supply; quantity: string }[]
  >([]);
  const [supplyModalOpen, setSupplyModalOpen] = useState(false);
  const [draftSupplyIds, setDraftSupplyIds] = useState<string[]>([]);
  const [costError, setCostError] = useState("");
  function loadSupplies() {
    try {
      setSupplyState({
        status: "ready",
        supplies: supplyRepository
          .list(profileEmail)
          .filter((item) => !item.exhausted),
      });
    } catch {
      setSupplyState({ status: "error", supplies: [] });
    }
  }
  useEffect(() => {
    let active = true;
    if (!planning) {
      // A leitura pode migrar dados locais; não deve ocorrer durante a renderização.
      Promise.resolve().then(() => {
        if (!active) return;
        try {
          const supplies = supplyRepository
            .list(profileEmail)
            .filter((item) => !item.exhausted);
          if (active) setSupplyState({ status: "ready", supplies });
        } catch {
          if (active) setSupplyState({ status: "error", supplies: [] });
        }
      });
    }
    return () => {
      active = false;
    };
  }, [profileEmail, planning]);
  const [errors, setErrors] = useState<Errors>({});
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingKind, setSavingKind] = useState<CalendarActivityCommand["kind"]>();
  const [retryKind, setRetryKind] = useState<CalendarActivityCommand["kind"]>();
  const retrying = retryKind !== undefined;
  const [leaving, setLeaving] = useState(false);
  const [cancelVisible, setCancelVisible] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);
  const pendingRemoval = useRef<(() => void) | null>(null);
  const pendingSave = useRef<CalendarActivityCommand | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const saveLock = useRef(false);
  const locked = saving || retrying;
  const dirty = Boolean(
    category ||
    (planning && !notify) ||
    notes ||
    laborCost ||
    usedSupplies.length ||
    date?.slice(0, 10) !== initialValue?.slice(0, 10) ||
    (plots.length > 1 && !activity && !fixedPlotId && plotId) ||
    retrying,
  );
  const plotOptions = plots.map((plot) => ({
    value: plot.id,
    label: getCurrentRevision(plot).data.name,
  }));
  const plotName = plotOptions.find(({ value }) => value === plotId)?.label;
  let total: string | undefined;
  try {
    total = calculateLaunchCosts(
      laborCost,
      usedSupplies.map(({ supply, quantity }) =>
        snapshotUsedSupply(supply, quantity || "0"),
      ),
    ).total;
  } catch {
    // Enquanto o valor é digitado, o total não deve parecer válido.
  }

  function confirmSupplies() {
    // Preserva quantidades das aquisições que continuam selecionadas.
    setUsedSupplies((previous) =>
      supplyState.supplies
        .filter((supply) => draftSupplyIds.includes(supply.id))
        .map(
          (supply) =>
            previous.find((item) => item.supply.id === supply.id) ?? {
              supply,
              quantity: "",
            },
        ),
    );
    setSupplyModalOpen(false);
    setCostError("");
  }
  const disablePrevention = usePreventRemove(
    dirty && !leaving,
    ({ repeat }) => {
      pendingRemoval.current = repeat;
      Keyboard.dismiss();
      setDiscardVisible(true);
    },
  );

  function updateField(field?: Field) {
    if (field) setErrors((previous) => ({ ...previous, [field]: undefined }));
    setFeedback("");
  }

  function showError(message: string) {
    Keyboard.dismiss();
    setFeedback(message);
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  function save(cancel = false) {
    if (saveLock.current) return;
    let command = pendingSave.current;
    if (!command && cancel && activity) {
      command = { kind: "cancel", activityId: activity.id };
    }
    if (!command) {
      const next: Errors = {};
      if (!plotName) next.plot = "Selecione o talhão.";
      if (!activity && !category) next.category = "Selecione a categoria.";
      if (!date) {
        next.date = "Selecione a data.";
      } else if (!planning) {
        try {
          validateExecutionDate(date, localCalendarDay(new Date()));
        } catch (error) {
          next.date =
            error instanceof Error ? error.message : "Informe uma data válida.";
        }
      }
      setErrors(next);
      if (!planning && total === undefined) {
        setCostError("Informe custos e quantidades válidos.");
        showError("Revise os custos antes de salvar.");
        return;
      }
      if (Object.keys(next).length || !date) {
        showError("Revise os campos indicados antes de salvar.");
        return;
      }

      const id = randomUUID();
      if (planning && category) {
        command = {
          kind: "plan",
          id,
          plotId,
          input: { category, notes, plannedDate: date, notify },
        };
      } else if (activity) {
        command = {
          kind: "planned",
          id,
          executionDate: date,
          activityId: activity.id,
          laborCost: laborCost || undefined,
          supplies: usedSupplies.map(({ supply, quantity }) => ({
            supplyId: supply.id,
            quantity: quantity || "0",
          })),
        };
      } else if (category) {
        command = {
          kind: "standalone",
          id,
          executionDate: date,
          plotId,
          category,
          laborCost: laborCost || undefined,
          supplies: usedSupplies.map(({ supply, quantity }) => ({
            supplyId: supply.id,
            quantity: quantity || "0",
          })),
        };
      }
    }
    if (!command) return;
    saveLock.current = true;
    // O indicador acompanha a operação iniciada, inclusive em nova tentativa.
    setSavingKind(command.kind);
    setSaving(true);
    const result = onSave(command);
    if (result.status === "error") {
      // Se a confirmação se perdeu após gravar, repete o mesmo ID e os mesmos dados.
      pendingSave.current = result.retrySameCommand ? command : null;
      setRetryKind(result.retrySameCommand ? command.kind : undefined);
      setSaving(false);
      setSavingKind(undefined);
      saveLock.current = false;
      showError(result.message);
      return;
    }
    setLeaving(true);
    disablePrevention();
    Keyboard.dismiss();
    if (command.kind === "cancel") onSaved(command.activityId, undefined, true);
    else onSaved(command.id, result.date);
  }

  return (
    <>
      <DiscardChangesModal
        visible={discardVisible}
        onContinue={() => {
          pendingRemoval.current = null;
          setDiscardVisible(false);
        }}
        onDiscard={() => {
          setDiscardVisible(false);
          setLeaving(true);
          pendingRemoval.current?.();
          pendingRemoval.current = null;
        }}
      />
      <DiscardChangesModal
        visible={cancelVisible}
        title="Cancelar atividade?"
        message="A atividade deixará de aparecer no calendário e no planejamento do talhão."
        continueLabel="Manter atividade"
        confirmLabel="Cancelar atividade"
        onContinue={() => setCancelVisible(false)}
        onDiscard={() => {
          setCancelVisible(false);
          save(true);
        }}
      />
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
          {feedback && (
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.error}
            >
              {feedback}
            </Text>
          )}
          {activity ? (
            <>
              <FormField
                id="calendar-activity-plot"
                label="Talhão"
                value={plotName}
                editable={false}
              />
              <FormField
                id="calendar-activity-category"
                label="Categoria"
                value={activity.category}
                editable={false}
              />
            </>
          ) : (
            <>
              {fixedPlotId ? (
                <Text variant="titleMedium">{plotName}</Text>
              ) : (
                <SelectField
                  label="Talhão"
                  title="Selecionar talhão"
                  options={plotOptions}
                  value={plotId}
                  error={errors.plot}
                  disabled={locked}
                  onChange={(value) => {
                    setPlotId(value);
                    updateField("plot");
                  }}
                />
              )}
              <SelectField
                label="Categoria"
                title="Selecionar categoria"
                options={categories}
                value={category}
                error={errors.category}
                disabled={locked}
                onChange={(value) => {
                  setCategory(value);
                  updateField("category");
                }}
              />
            </>
          )}
          <DateField
            label={planning ? "Data" : "Data de execução"}
            value={date}
            error={errors.date}
            disabled={locked}
            maxDate={planning ? undefined : today}
            onChange={(value) => {
              setDate(value);
              updateField("date");
            }}
          />
          {planning && (
            <FormField
              id="calendar-activity-notes"
              label="Observações (opcional)"
              value={notes}
              onChangeText={(value) => {
                setNotes(value);
                updateField();
              }}
              editable={!locked}
            />
          )}
          {planning && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: tokens.space.sm }}>
              <Text style={{ flex: 1 }}>Receber notificação</Text>
              <Switch accessibilityLabel="Receber notificação para esta atividade"
                value={notify} disabled={locked} onValueChange={setNotify} />
            </View>
          )}
          {!planning && (
            <View style={styles.costs}>
              <Text variant="titleMedium" accessibilityRole="header">
                Custos da atividade
              </Text>
              <FormField
                id="activity-labor-cost"
                label="Mão de obra (R$)"
                value={laborCost}
                keyboardType="decimal-pad"
                editable={!locked}
                onBlur={() => setLaborCost((value) => completeMoneyDecimal(value))}
                onChangeText={(value) => {
                  if (isSupplyDecimalEditingValue(value)) {
                    setLaborCost(value);
                    setCostError("");
                  }
                }}
              />
              {supplyState.status === "loading" && (
                <Text>Carregando insumos…</Text>
              )}
              {supplyState.status === "error" && (
                <>
                  <Text>
                    Não foi possível carregar os insumos. Você pode tentar
                    novamente ou salvar sem insumos.
                  </Text>
                  <FormButton
                    label="Tentar carregar insumos"
                    variant="secondary"
                    onPress={loadSupplies}
                    disabled={locked}
                  />
                </>
              )}
              {supplyState.status === "ready" && (
                <FieldTrigger
                  label="Insumos utilizados"
                  placeholder="Selecionar insumos"
                  value={
                    usedSupplies.length
                      ? `${usedSupplies.length} ${usedSupplies.length === 1 ? "insumo selecionado" : "insumos selecionados"}`
                      : undefined
                  }
                  icon="chevron-down"
                  expanded={supplyModalOpen}
                  disabled={locked || !supplyState.supplies.length}
                  onPress={() => {
                    Keyboard.dismiss();
                    setDraftSupplyIds(
                      usedSupplies.map(({ supply }) => supply.id),
                    );
                    setSupplyModalOpen(true);
                  }}
                />
              )}
              {supplyState.status === "ready" &&
                !supplyState.supplies.length && (
                  <Text>Nenhum insumo disponível.</Text>
                )}
              {supplyModalOpen && (
                <FieldModal onClose={() => setSupplyModalOpen(false)}>
                  <Text variant="titleLarge" accessibilityRole="header">
                    Selecionar insumos
                  </Text>
                  <ScrollView
                    style={styles.modalScroll}
                    contentContainerStyle={styles.modalOptions}
                  >
                    {supplyState.supplies.map((supply) => {
                      const selected = draftSupplyIds.includes(supply.id);
                      const label = `${supply.name} — ${supply.quantity.replace(".", ",")} ${supply.unit} — ${formatCost(supply.totalCost)} — ${supply.purchaseDate ? `Compra: ${formatDate(supply.purchaseDate)}` : "Data de compra não informada"}`;
                      return (
                        <TouchableRipple
                          key={supply.id}
                          accessibilityRole="checkbox"
                          accessibilityLabel={label}
                          accessibilityState={{ checked: selected }}
                          onPress={() =>
                            setDraftSupplyIds((ids) =>
                              selected
                                ? ids.filter((id) => id !== supply.id)
                                : [...ids, supply.id],
                            )
                          }
                          style={[styles.option, selected && styles.optionSelected]}
                        >
                          <View style={styles.optionContent}>
                            <Text style={styles.optionLabel}>{label}</Text>
                            <MaterialDesignIcons
                              name={
                                selected
                                  ? "checkbox-marked"
                                  : "checkbox-blank-outline"
                              }
                              size={24}
                              color={tokens.color.primary}
                              accessible={false}
                            />
                          </View>
                        </TouchableRipple>
                      );
                    })}
                  </ScrollView>
                  <View style={styles.modalActions}>
                    <View style={styles.modalAction}>
                      <FormButton
                        label="Cancelar"
                        variant="secondary"
                        onPress={() => setSupplyModalOpen(false)}
                      />
                    </View>
                    <View style={styles.modalAction}>
                      <FormButton label="Confirmar" onPress={confirmSupplies} />
                    </View>
                  </View>
                </FieldModal>
              )}
              {usedSupplies.map(({ supply, quantity }) => (
                <View key={supply.id} style={styles.supplyItem}>
                  <Text variant="titleMedium">{supply.name}</Text>
                  <Text style={styles.secondary}>
                    Aquisição: {supply.quantity.replace(".", ",")} {supply.unit}{" "}
                    · {formatCost(supply.totalCost)} ·{" "}
                    {supply.purchaseDate
                      ? `Compra: ${formatDate(supply.purchaseDate)}`
                      : "Data de compra não informada"}
                  </Text>
                  <FormField
                    id={`used-supply-${supply.id}`}
                    label={`Quantidade utilizada (${supply.unit})`}
                    value={quantity}
                    error={costError ? quantityError(quantity) : undefined}
                    keyboardType="decimal-pad"
                    editable={!locked}
                    onChangeText={(value) => {
                      if (isSupplyDecimalEditingValue(value)) {
                        setUsedSupplies((items) =>
                          items.map((item) =>
                            item.supply.id === supply.id
                              ? { ...item, quantity: value }
                              : item,
                          ),
                        );
                        setCostError("");
                      }
                    }}
                  />
                </View>
              ))}
              {costError ? (
                <Text style={styles.error} accessibilityRole="alert">
                  {costError}
                </Text>
              ) : null}
              <View style={styles.total}>
                <Text variant="labelLarge">Custo total da atividade</Text>
                <Text variant="titleLarge">
                  {total === undefined ? "—" : formatCost(total)}
                </Text>
              </View>
            </View>
          )}
          {activity ? (
            <CardActions>
              <FormButton
                label={saving && savingKind === "cancel" ? "Cancelando…" : retryKind === "cancel" ? "Tentar cancelar novamente" : "Cancelar atividade"}
                variant="remove"
                disabled={saving || (retrying && retryKind !== "cancel")}
                loading={saving && savingKind === "cancel"}
                onPress={() => {
                  if (retryKind === "cancel") {
                    save(true);
                    return;
                  }
                  Keyboard.dismiss();
                  setCancelVisible(true);
                }}
              />
              <FormButton
                label={saving && savingKind !== "cancel" ? "Salvando…" : retrying && retryKind !== "cancel" ? "Tentar salvar novamente" : "Salvar lançamento"}
                onPress={() => save()}
                disabled={saving || retryKind === "cancel"}
                loading={saving && savingKind !== "cancel"}
              />
            </CardActions>
          ) : (
            <FormButton
              label={saving ? "Salvando…" : retrying ? "Tentar salvar novamente" : planning ? "Salvar planejamento" : "Salvar lançamento"}
              onPress={() => save()}
              loading={saving}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: tokens.space.md, gap: tokens.space.md },
  error: { color: tokens.color.error },
  costs: {
    gap: tokens.space.md,
    backgroundColor: tokens.color.surface,
    borderWidth: 1,
    borderColor: tokens.color.controlBorder,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
  },
  secondary: { color: tokens.color.textSecondary },
  modalScroll: { flexShrink: 1, flexGrow: 0 },
  modalOptions: { gap: tokens.space.sm },
  option: {
    borderWidth: 1,
    borderColor: tokens.color.border,
    borderRadius: tokens.radius.input,
  },
  // A borda reforça a seleção sem substituir o ícone e o estado acessível.
  optionSelected: {
    borderColor: tokens.color.controlBorder,
    backgroundColor: tokens.color.surfaceMuted,
  },
  modalActions: { flexDirection: "row", gap: tokens.space.sm },
  modalAction: { flex: 1, minWidth: 0 },
  optionContent: {
    minHeight: tokens.size.touch,
    padding: tokens.space.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
  },
  optionLabel: { flex: 1 },
  total: {
    gap: tokens.space.xs,
    padding: tokens.space.md,
    backgroundColor: tokens.color.surfaceMuted,
    borderRadius: tokens.radius.input,
  },
  // O contorno agrupa os dados sem alterar o fundo do formulário.
  supplyItem: {
    gap: tokens.space.sm,
    padding: tokens.space.md,
    borderWidth: 1,
    borderColor: tokens.color.controlBorder,
    borderRadius: tokens.radius.card,
  },
});
