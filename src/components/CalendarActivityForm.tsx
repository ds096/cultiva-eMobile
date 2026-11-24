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
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
  type PlanActivityInput,
} from "../domain/activity";
import { getCurrentRevision, type Plot } from "../domain/plot";
import {
  validateExecutionDate,
  type PlotActivity,
} from "../domain/plotActivity";
import type { LaunchActivityCommand } from "../repositories/plotActivityRepository";
import { tokens } from "../theme/theme";
import { localCalendarDay } from "../utilities/activityDateInput";
import { useLocalCalendarDay } from "../utilities/useLocalCalendarDay";
import { DateField } from "./DateField";
import { DiscardChangesModal } from "./DiscardChangesModal";
import { FormButton, FormField } from "./FormControls";
import { SelectField } from "./SelectField";

const categories = ACTIVITY_CATEGORIES.map((label) => ({
  value: label,
  label,
}));
type Field = "plot" | "category" | "date";
type Errors = Partial<Record<Field, string>>;

export type CalendarActivityMode = "plan" | "standalone" | "planned";
export type CalendarActivityCommand =
  | { kind: "plan"; id: string; plotId: string; input: PlanActivityInput }
  | { kind: "cancel"; activityId: string }
  | LaunchActivityCommand;

type Props = {
  mode: CalendarActivityMode;
  initialDate?: string;
  plots: Plot[];
  activity?: PlotActivity;
  onSave: (
    command: CalendarActivityCommand,
  ) =>
    | { status: "saved"; date?: string }
    | { status: "error"; message: string; retrySameCommand?: boolean };
  onSaved: (id: string, date?: string, cancelled?: boolean) => void;
};

export function CalendarActivityForm({
  mode,
  initialDate,
  plots,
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
    activity?.plotId ?? (plots.length === 1 ? plots[0].id : ""),
  );
  const [category, setCategory] = useState<ActivityCategory>();
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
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
    notes ||
    date?.slice(0, 10) !== initialValue?.slice(0, 10) ||
    (plots.length > 1 && !activity && plotId) ||
    retrying,
  );
  const plotOptions = plots.map((plot) => ({
    value: plot.id,
    label: getCurrentRevision(plot).data.name,
  }));
  const plotName = plotOptions.find(({ value }) => value === plotId)?.label;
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
          input: { category, notes, plannedDate: date },
        };
      } else if (activity) {
        command = {
          kind: "planned",
          id,
          executionDate: date,
          notes,
          activityId: activity.id,
        };
      } else if (category) {
        command = {
          kind: "standalone",
          id,
          executionDate: date,
          notes,
          plotId,
          category,
        };
      }
    }
    if (!command) return;
    saveLock.current = true;
    setSaving(true);
    const result = onSave(command);
    if (result.status === "error") {
      // Se a confirmação se perdeu após gravar, repete o mesmo ID e os mesmos dados.
      pendingSave.current = result.retrySameCommand ? command : null;
      setRetryKind(result.retrySameCommand ? command.kind : undefined);
      setSaving(false);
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
        message={
          retrying
            ? "O salvamento ainda não foi confirmado."
            : "A atividade ainda não foi salva."
        }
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
          {activity && (
            <FormButton
              label="Cancelar atividade"
              variant="remove"
              disabled={locked}
              onPress={() => {
                Keyboard.dismiss();
                setCancelVisible(true);
              }}
            />
          )}
          <FormButton
            label={
              saving
                ? "Salvando…"
                : retrying
                  ? retryKind === "cancel"
                    ? "Tentar cancelar novamente"
                    : "Tentar salvar novamente"
                  : planning
                    ? "Salvar planejamento"
                    : "Salvar lançamento"
            }
            onPress={() => save()}
            loading={saving}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: tokens.space.md, gap: tokens.space.md },
  error: { color: tokens.color.error },
});
