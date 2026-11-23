import { randomUUID } from "expo-crypto";
import { useRef, useState } from "react";
import { Keyboard, Modal, StyleSheet, View } from "react-native";
import { ActivityIndicator, Checkbox, Text } from "react-native-paper";
import {
  DatePickerModal,
  pt,
  registerTranslation,
} from "react-native-paper-dates";
import { SafeAreaView } from "react-native-safe-area-context";
import { calculatePlannedEndDate, type PlanActivity } from "../domain/activity";
import type { Plan } from "../domain/plan";
import { getCurrentRevision, type Plot } from "../domain/plot";
import type { ImportPlotActivitiesCommand } from "../repositories/plotActivityRepository";
import { tokens } from "../theme/theme";
import {
  dateFromDisplay,
  dateToDisplay,
  formatDate,
  toDomainDate,
} from "../utilities/activityDateInput";
import { FormButton, FormField } from "./FormControls";

registerTranslation("pt", pt);

type Draft = { selected: boolean; date: string };
type ImportError = { message: string; refreshSelection?: boolean };

type Props = {
  plans: Plan[];
  plots: Plot[];
  fixedPlanId?: string;
  fixedPlotId?: string;
  onImport: (command: ImportPlotActivitiesCommand) => ImportError | undefined;
  onReload: () => void;
};

function checkDate(date: string, duration?: number) {
  try {
    const start = toDomainDate(date);
    return { start, end: calculatePlannedEndDate(start, duration) };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Informe uma data válida.",
    };
  }
}

function plotOptionLabel(plot: Plot): string {
  const { name, area, crops } = getCurrentRevision(plot).data;
  return `${name}\n${area.toLocaleString("pt-BR")} ha · ${crops.map(({ name }) => name).join(", ")}`;
}

export function ImportActivitiesForm({
  plans,
  plots,
  fixedPlanId,
  fixedPlotId,
  onImport,
  onReload,
}: Props) {
  const [planId, setPlanId] = useState(fixedPlanId);
  const [plotId, setPlotId] = useState(fixedPlotId);
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [pickerId, setPickerId] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<ImportError>();
  const operationId = useRef<string | undefined>(undefined);
  const saveLock = useRef(false);
  const pendingImport = useRef<Omit<ImportPlotActivitiesCommand, "id"> | null>(
    null,
  );
  const plan = plans.find((item) => item.id === planId);
  const plot = plots.find((item) => item.id === plotId);
  const rows = (plan?.activities ?? []).map((model) => {
    const entry = draft[model.id] ?? {
      selected: true,
      date: model.plannedStartDate ? formatDate(model.plannedStartDate) : "",
    };
    return {
      model,
      entry,
      ...checkDate(entry.date, model.estimatedDurationDays),
    };
  });
  const selected = rows.filter(({ entry }) => entry.selected);
  const valid = selected.length > 0 && selected.every(({ error }) => !error);
  const picker = rows.find(({ model }) => model.id === pickerId);

  function changeConfirmation() {
    // Uma mudança no formulário representa uma nova intenção de importação.
    operationId.current = undefined;
    setFeedback(undefined);
  }

  function updateDraft(model: PlanActivity, entry: Draft) {
    changeConfirmation();
    setDraft((current) => ({ ...current, [model.id]: entry }));
  }

  function confirm() {
    if (saveLock.current || !valid || !plan || !plot) return;
    saveLock.current = true;
    pendingImport.current = {
      plotId: plot.id,
      planId: plan.id,
      selection: selected.map(({ model, start }) => ({
        planActivityId: model.id,
        plannedStartDate: start,
      })),
    };
    Keyboard.dismiss();
    setSaving(true);
    setFeedback(undefined);
  }

  function importWhenModalIsShown() {
    const command = pendingImport.current;
    if (!command) return;
    // Consome o comando uma vez, após o modal aparecer, pois a gravação é síncrona.
    pendingImport.current = null;
    try {
      // Uma tentativa com falha reutiliza a identidade enquanto a seleção não mudar.
      const id = (operationId.current ??= randomUUID());
      const error = onImport({ ...command, id });
      if (!error) return;
      setFeedback(error);
    } catch {
      setFeedback({
        message: "Não foi possível importar as atividades. Tente novamente.",
      });
    } finally {
      setSaving(false);
    }
    // No sucesso, a navegação encerra o formulário antes de outra confirmação.
    saveLock.current = false;
  }

  if ((fixedPlanId && !plan) || (fixedPlotId && !plot)) {
    return (
      <>
        <Text accessibilityRole="alert">
          {fixedPlanId
            ? "Este plano não está mais disponível."
            : "Este talhão não está mais disponível."}
        </Text>
        <FormButton label="Atualizar seleção" onPress={onReload} />
      </>
    );
  }

  const plotName = plot ? getCurrentRevision(plot).data.name : undefined;

  return (
    <>
      <View style={styles.section}>
        <Text variant="titleMedium" accessibilityRole="header">
          {plan ? `Plano de manejo: ${plan.name}` : "Plano de manejo"}
        </Text>
        {plan ? (
          <>
            {!fixedPlanId && (
              <FormButton
                label="Trocar plano"
                variant="secondary"
                disabled={saving}
                onPress={() => {
                  changeConfirmation();
                  setPlanId(undefined);
                  setDraft({});
                }}
              />
            )}
          </>
        ) : plans.length === 0 ? (
          <Text>Você ainda não criou um plano de manejo.</Text>
        ) : (
          plans.map((item) => (
            <FormButton
              key={item.id}
              label={
                item.description
                  ? `${item.name}\n${item.description}`
                  : item.name
              }
              variant="secondary"
              disabled={saving}
              onPress={() => {
                changeConfirmation();
                setPlanId(item.id);
                setDraft({});
              }}
            />
          ))
        )}
      </View>
      <View style={styles.section}>
        <Text variant="titleMedium" accessibilityRole="header">
          {plot ? `Talhão de destino: ${plotName}` : "Talhão de destino"}
        </Text>
        {plot ? (
          <>
            {!fixedPlotId && (
              <FormButton
                label="Trocar talhão"
                variant="secondary"
                disabled={saving}
                onPress={() => {
                  changeConfirmation();
                  setPlotId(undefined);
                }}
              />
            )}
          </>
        ) : plots.length === 0 ? (
          <Text>Você ainda não possui talhões cadastrados.</Text>
        ) : (
          plots.map((item) => (
            <FormButton
              key={item.id}
              label={plotOptionLabel(item)}
              variant="secondary"
              disabled={saving}
              onPress={() => {
                changeConfirmation();
                setPlotId(item.id);
              }}
            />
          ))
        )}
      </View>
      {plan && (
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">
            Atividades do plano
          </Text>
          {rows.length === 0 && <Text>Este plano não contém atividades.</Text>}
          {rows.map(({ model, entry, end, error }) => (
            <View key={model.id} style={styles.card}>
              <Checkbox.Item
                label={model.name}
                labelMaxFontSizeMultiplier={0}
                status={entry.selected ? "checked" : "unchecked"}
                onPress={() =>
                  updateDraft(model, { ...entry, selected: !entry.selected })
                }
                disabled={saving}
                style={styles.check}
              />
              {model.description && <Text>{model.description}</Text>}
              {entry.selected && (
                <>
                  <FormField
                    id={`import-start-${model.id}`}
                    label={`Data inicial`}
                    placeholder="DD/MM/AAAA"
                    value={entry.date}
                    error={error}
                    editable={!saving}
                    onChangeText={(date) =>
                      updateDraft(model, { ...entry, date })
                    }
                  />
                  <View style={styles.actions}>
                    <FormButton
                      label="Escolher data"
                      variant="secondary"
                      accessibilityLabel={`Escolher data inicial de ${model.name}`}
                      disabled={saving}
                      onPress={() => setPickerId(model.id)}
                    />
                    {entry.date !== "" && (
                      <FormButton
                        label="Limpar data"
                        variant="secondary"
                        accessibilityLabel={`Limpar data inicial de ${model.name}`}
                        disabled={saving}
                        onPress={() =>
                          updateDraft(model, { ...entry, date: "" })
                        }
                      />
                    )}
                  </View>
                  {end && <Text>Término previsto em {formatDate(end)}</Text>}
                </>
              )}
            </View>
          ))}
        </View>
      )}
      {feedback && (
        <View style={styles.section}>
          <Text accessibilityRole="alert" style={styles.error}>
            {feedback.message}
          </Text>
          {feedback.refreshSelection && (
            <FormButton
              label="Atualizar seleção"
              variant="secondary"
              disabled={saving}
              onPress={onReload}
            />
          )}
        </View>
      )}
      {plan && plot && (
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">
            Confirmar importação
          </Text>
          <Text accessibilityLiveRegion="polite">
            {selected.length === 1
              ? "1 atividade selecionada"
              : `${selected.length} atividades selecionadas`}{" "}
            do plano {plan.name} para o talhão {plotName}.
          </Text>
          <FormButton
            label="Confirmar importação"
            onPress={confirm}
            disabled={!valid || saving}
          />
        </View>
      )}
      <Modal
        transparent
        visible={saving}
        onShow={importWhenModalIsShown}
        // O botão Voltar aguarda o resultado da operação local.
        onRequestClose={() => {}}
      >
        <SafeAreaView
          edges={["top", "right", "bottom", "left"]}
          style={styles.progressBackdrop}
        >
          <View style={styles.progressCard} accessibilityViewIsModal>
            <ActivityIndicator accessible={false} />
            <Text
              variant="bodyLarge"
              accessibilityLiveRegion="polite"
              style={styles.progressMessage}
            >
              Importando atividades…
            </Text>
          </View>
        </SafeAreaView>
      </Modal>
      {picker && (
        <DatePickerModal
          locale="pt"
          mode="single"
          visible
          date={
            picker.start ? dateFromDisplay(picker.entry.date.trim()) : undefined
          }
          allowEditing={false}
          startYear={100}
          endYear={9999}
          onDismiss={() => setPickerId(undefined)}
          onConfirm={({ date }) => {
            if (date) {
              updateDraft(picker.model, {
                ...picker.entry,
                date: dateToDisplay(date),
              });
            }
            setPickerId(undefined);
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: tokens.space.sm },
  card: {
    gap: tokens.space.sm,
    padding: tokens.space.md,
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.border,
    borderRadius: tokens.radius.card,
    borderWidth: 1,
  },
  check: { minHeight: tokens.size.touch, paddingHorizontal: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space.sm },
  error: { color: tokens.color.error },
  progressBackdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: tokens.space.md,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  progressCard: {
    width: "100%",
    maxWidth: tokens.size.formWidth,
    gap: tokens.space.md,
    padding: tokens.space.lg,
    backgroundColor: tokens.color.surface,
    borderRadius: tokens.radius.card,
  },
  progressMessage: { textAlign: "center" },
});
