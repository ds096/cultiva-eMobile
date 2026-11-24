import { randomUUID } from "expo-crypto";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ActivityIndicator, Checkbox, Text } from "react-native-paper";
import type { Plan } from "../domain/plan";
import { getCurrentRevision, type Plot } from "../domain/plot";
import type { ImportPlotActivitiesCommand } from "../repositories/plotActivityRepository";
import { tokens } from "../theme/theme";
import { DateField } from "./DateField";
import { FormButton } from "./FormControls";
import { FieldModal, SelectField } from "./SelectField";

type Draft = { selected: boolean; date?: string };
type ImportError = { message: string; refreshSelection?: boolean };

type Props = {
  plans: Plan[];
  plots: Plot[];
  initialPlanId?: string;
  initialPlotId?: string;
  onImport: (command: ImportPlotActivitiesCommand) => ImportError | undefined;
  onReload: () => void;
};

export function ImportActivitiesForm({
  plans,
  plots,
  initialPlanId,
  initialPlotId,
  onImport,
  onReload,
}: Props) {
  const [planId, setPlanId] = useState(initialPlanId);
  const [plotId, setPlotId] = useState(initialPlotId);
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<ImportError>();
  const operationId = useRef<string | undefined>(undefined);
  const saveLock = useRef(false);
  const pendingImport = useRef<Omit<ImportPlotActivitiesCommand, "id"> | null>(
    null,
  );
  const plan = plans.find(({ id }) => id === planId);
  const plot = plots.find(({ id }) => id === plotId);
  const plotName = plot ? getCurrentRevision(plot).data.name : undefined;
  const rows = (plan?.activities ?? []).map((model) => ({
    model,
    entry: draft[model.id] ?? { selected: true, date: model.plannedDate },
  }));
  const selected = rows.filter(({ entry }) => entry.selected);
  const missing = selected.filter(({ entry }) => !entry.date).length;
  const valid = selected.length > 0 && missing === 0;
  const countLabel =
    selected.length === 1
      ? "1 atividade selecionada"
      : `${selected.length} atividades selecionadas`;

  function changeSelection() {
    // Uma mudança nos dados confirmados representa outra importação.
    operationId.current = undefined;
    setFeedback(undefined);
  }

  function updateDraft(id: string, entry: Draft) {
    changeSelection();
    setDraft((current) => ({ ...current, [id]: entry }));
  }

  function confirm() {
    if (saveLock.current || !valid || !plan || !plot) return;
    saveLock.current = true;
    pendingImport.current = {
      plotId: plot.id,
      planId: plan.id,
      selection: selected.flatMap(({ model, entry }) =>
        entry.date
          ? [{ planActivityId: model.id, plannedDate: entry.date }]
          : [],
      ),
    };
    setSaving(true);
    setFeedback(undefined);
  }

  function importWhenModalIsShown() {
    const command = pendingImport.current;
    if (!command) return;
    // Aguarda o modal aparecer antes da escrita síncrona. A repetição usa o mesmo ID.
    pendingImport.current = null;
    try {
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
    saveLock.current = false;
  }

  const planSelect = (
    <SelectField
      key="plan"
      label="Plano de manejo"
      title="Selecionar plano"
      value={planId}
      options={plans.map(({ id, name }) => ({ value: id, label: name }))}
      disabled={saving || plans.length === 0}
      error={
        planId && !plan ? "Este plano não está mais disponível." : undefined
      }
      onChange={(value) => {
        if (value === planId) return;
        changeSelection();
        setPlanId(value);
        setDraft({});
      }}
    />
  );
  const plotSelect = (
    <SelectField
      key="plot"
      label="Talhão de destino"
      title="Selecionar talhão"
      value={plotId}
      options={plots.map((item) => ({
        value: item.id,
        label: getCurrentRevision(item).data.name,
      }))}
      disabled={saving || plots.length === 0}
      error={
        plotId && !plot ? "Este talhão não está mais disponível." : undefined
      }
      onChange={(value) => {
        if (value === plotId) return;
        changeSelection();
        setPlotId(value);
      }}
    />
  );

  return (
    <>
      {initialPlotId ? [plotSelect, planSelect] : [planSelect, plotSelect]}
      {plans.length === 0 && <Text>Você ainda não tem planos de manejo.</Text>}
      {plots.length === 0 && (
        <Text>Cadastre um talhão para importar atividades.</Text>
      )}
      {plan && (
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">
            Atividades do plano
          </Text>
          {rows.length === 0 && <Text>Este plano não contém atividades.</Text>}
          {rows.map(({ model, entry }, index) => (
            <View key={model.id} style={styles.card}>
              <Checkbox.Item
                label={model.category}
                labelMaxFontSizeMultiplier={0}
                status={entry.selected ? "checked" : "unchecked"}
                onPress={() =>
                  updateDraft(model.id, { ...entry, selected: !entry.selected })
                }
                disabled={saving}
                style={styles.check}
              />
              {(model.notes ?? model.description) && (
                <Text>{model.notes ?? model.description}</Text>
              )}
              {entry.selected && (
                <DateField
                  label="Data"
                  accessibilityLabel={`Data da atividade ${index + 1}: ${model.category}`}
                  value={entry.date}
                  error={
                    entry.date ? undefined : "Selecione a data desta atividade."
                  }
                  disabled={saving}
                  onChange={(date) => updateDraft(model.id, { ...entry, date })}
                />
              )}
            </View>
          ))}
        </View>
      )}
      {feedback && (
        <View style={styles.section}>
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.error}
          >
            {feedback.message}
          </Text>
          {feedback.refreshSelection && (
            <FormButton
              label="Atualizar opções"
              variant="secondary"
              disabled={saving}
              onPress={() => {
                setFeedback(undefined);
                onReload();
              }}
            />
          )}
        </View>
      )}
      {plan && plot && (
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">
            Confirmar importação
          </Text>
          <Text accessibilityLiveRegion="polite">{countLabel}</Text>
          <Text>Plano: {plan.name}</Text>
          <Text>Talhão: {plotName}</Text>
          {missing > 0 && (
            <Text accessibilityLiveRegion="polite">
              {missing === 1
                ? "Falta a data de uma atividade."
                : `Falta a data de ${missing} atividades.`}
            </Text>
          )}
          <FormButton
            label="Confirmar importação"
            onPress={confirm}
            disabled={!valid || saving}
          />
        </View>
      )}
      {saving && (
        <FieldModal onClose={ignoreClose} onShow={importWhenModalIsShown}>
          <ActivityIndicator accessible={false} />
          <Text accessibilityLiveRegion="polite" style={styles.progress}>
            Importando atividades…
          </Text>
        </FieldModal>
      )}
    </>
  );
}

// A escrita local termina antes de liberar o botão Voltar.
function ignoreClose() {}

const styles = StyleSheet.create({
  section: { gap: tokens.space.sm },
  card: {
    gap: tokens.space.sm,
    padding: tokens.space.md,
    backgroundColor: tokens.color.surface,
    borderRadius: tokens.radius.card,
    borderWidth: 1,
    borderColor: tokens.color.border,
  },
  check: { paddingHorizontal: 0 },
  error: { color: tokens.color.error },
  progress: { textAlign: "center" },
});
