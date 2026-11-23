import { randomUUID } from "expo-crypto";
import { usePreventRemove } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef, useState, type ComponentRef } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "react-native-paper";
import {
  DatePickerModal,
  pt,
  registerTranslation,
} from "react-native-paper-dates";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ACTIVITY_CATEGORIES,
  calculatePlannedEndDate,
  normalizeActivityName,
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
import {
  dateFromDisplay,
  dateToDisplay,
  formatDate,
  localCalendarDay,
  toDomainDate,
} from "../utilities/activityDateInput";
import { DiscardChangesModal } from "./DiscardChangesModal";
import { FormButton, FormField } from "./FormControls";

registerTranslation("pt", pt);

type Option = { value: string; label: string };
type Field = "plot" | "name" | "date" | "duration";
type Errors = Partial<Record<Field, string>>;

export type CalendarActivityMode = "plan" | "standalone" | "planned";
export type CalendarActivityCommand =
  | { kind: "plan"; id: string; plotId: string; input: PlanActivityInput }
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
  onSaved: (id: string, date?: string) => void;
};

function SelectionModal({
  title,
  options,
  value,
  onSelect,
  onDismiss,
}: {
  title: string;
  options: Option[];
  value?: string;
  onSelect: (value: string) => void;
  onDismiss: () => void;
}) {
  return (
    <Modal transparent animationType="fade" onRequestClose={onDismiss}>
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        style={styles.backdrop}
      >
        <View style={styles.modal} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.content}>
            <Text variant="titleLarge" accessibilityRole="header">
              {title}
            </Text>
            {options.map((option) => (
              <FormButton
                key={option.value}
                label={option.label}
                variant={option.value === value ? "primary" : "secondary"}
                accessibilityLabel={
                  option.value === value
                    ? `${option.label}, selecionado`
                    : option.label
                }
                onPress={() => onSelect(option.value)}
              />
            ))}
            <FormButton
              label="Cancelar"
              variant="secondary"
              onPress={onDismiss}
            />
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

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
  const today = localCalendarDay(new Date());
  const [initialDisplayDate] = useState(() => {
    if (planning) return initialDate ? formatDate(initialDate) : "";
    return formatDate(
      mode === "standalone" && initialDate && initialDate <= today
        ? initialDate
        : today,
    );
  });
  const [date, setDate] = useState(initialDisplayDate);
  const [plotId, setPlotId] = useState(
    activity?.plotId ?? (plots.length === 1 ? plots[0].id : ""),
  );
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ActivityCategory>();
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [picker, setPicker] = useState<"plot" | "category" | "date">();
  const [errors, setErrors] = useState<Errors>({});
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);
  const pendingRemoval = useRef<(() => void) | null>(null);
  const pendingSave = useRef<CalendarActivityCommand | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const saveLock = useRef(false);
  const locked = saving || retrying;
  const dirty = Boolean(
    name ||
    category ||
    description ||
    duration ||
    notes ||
    date !== initialDisplayDate ||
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

  function save() {
    if (saveLock.current) return;
    let command = pendingSave.current;
    if (!command) {
      const next: Errors = {};
      let inputName = "";
      let inputDate: string | undefined;
      let durationDays: number | undefined;
      if (!plotName) next.plot = "Selecione o talhão.";
      if (!activity) {
        try {
          inputName = normalizeActivityName(name);
        } catch {
          next.name = "Informe o nome da atividade.";
        }
      }
      try {
        inputDate = toDomainDate(date);
        if (!planning)
          inputDate = validateExecutionDate(inputDate ?? "", today);
      } catch (error) {
        next.date =
          error instanceof Error ? error.message : "Informe uma data válida.";
      }
      if (planning && duration.trim()) {
        durationDays = Number(duration.trim());
        if (
          !/^\d+$/.test(duration.trim()) ||
          !Number.isSafeInteger(durationDays) ||
          durationDays <= 0
        ) {
          next.duration = "Informe uma duração em dias inteiros positivos.";
        } else {
          try {
            calculatePlannedEndDate(inputDate, durationDays);
          } catch {
            next.duration =
              "A data final calculada está fora do intervalo permitido.";
          }
        }
      }
      setErrors(next);
      if (Object.keys(next).length) {
        showError("Revise os campos indicados antes de salvar.");
        return;
      }

      const id = randomUUID();
      if (planning) {
        command = {
          kind: "plan",
          id,
          plotId,
          input: {
            name: inputName,
            description,
            category,
            notes,
            plannedStartDate: inputDate,
            estimatedDurationDays: durationDays,
            notify: false,
          },
        };
      } else if (inputDate) {
        const execution = { id, executionDate: inputDate, notes };
        command = activity
          ? { ...execution, kind: "planned", activityId: activity.id }
          : { ...execution, kind: "standalone", plotId, name: inputName };
      }
    }
    if (!command) return;
    saveLock.current = true;
    setSaving(true);
    const result = onSave(command);
    if (result.status === "error") {
      // Se a confirmação se perdeu após gravar, repete o mesmo ID e os mesmos dados.
      pendingSave.current = result.retrySameCommand ? command : null;
      setRetrying(Boolean(result.retrySameCommand));
      setSaving(false);
      saveLock.current = false;
      showError(result.message);
      return;
    }
    setLeaving(true);
    disablePrevention();
    Keyboard.dismiss();
    onSaved(command.id, result.date);
  }

  function openPicker(target: typeof picker) {
    Keyboard.dismiss();
    setPicker(target);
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
            <View style={styles.group}>
              <Text variant="titleMedium" accessibilityRole="header">
                {activity.name}
              </Text>
              <Text>Talhão: {plotName}</Text>
            </View>
          ) : (
            <>
              <View style={styles.group}>
                <Text variant="labelLarge">Talhão</Text>
                <FormButton
                  label={plotName ?? "Selecionar talhão"}
                  accessibilityLabel={
                    plotName ? `Talhão: ${plotName}` : "Selecionar talhão"
                  }
                  variant="secondary"
                  disabled={locked}
                  onPress={() => openPicker("plot")}
                />
                {errors.plot && (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {errors.plot}
                  </Text>
                )}
              </View>
              <FormField
                id="calendar-activity-name"
                label="Nome da atividade"
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  updateField("name");
                }}
                error={errors.name}
                editable={!locked}
              />
            </>
          )}
          {planning && (
            <>
              <View style={styles.group}>
                <Text variant="labelLarge">Categoria (opcional)</Text>
                <FormButton
                  label={category ?? "Selecionar categoria"}
                  accessibilityLabel={
                    category ? `Categoria: ${category}` : "Selecionar categoria"
                  }
                  variant="secondary"
                  disabled={locked}
                  onPress={() => openPicker("category")}
                />
              </View>
              <FormField
                id="calendar-activity-description"
                label="Descrição (opcional)"
                value={description}
                onChangeText={(value) => {
                  setDescription(value);
                  updateField();
                }}
                editable={!locked}
              />
            </>
          )}
          <View style={styles.group}>
            <FormField
              id="calendar-activity-date"
              label={planning ? "Data inicial (opcional)" : "Data de execução"}
              placeholder="DD/MM/AAAA"
              value={date}
              onChangeText={(value) => {
                setDate(value);
                updateField("date");
              }}
              error={errors.date}
              editable={!locked}
            />
            <FormButton
              label="Escolher data no calendário"
              variant="secondary"
              disabled={locked}
              onPress={() => openPicker("date")}
            />
          </View>
          {planning && (
            <FormField
              id="calendar-activity-duration"
              label="Duração em dias (opcional)"
              value={duration}
              onChangeText={(value) => {
                setDuration(value);
                updateField("duration");
              }}
              keyboardType="number-pad"
              error={errors.duration}
              editable={!locked}
            />
          )}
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
          <FormButton
            label={
              saving
                ? "Salvando…"
                : retrying
                  ? "Tentar salvar novamente"
                  : planning
                    ? "Salvar planejamento"
                    : "Salvar lançamento"
            }
            onPress={save}
            loading={saving}
          />
        </ScrollView>
      </KeyboardAvoidingView>
      {picker === "plot" && (
        <SelectionModal
          title="Selecionar talhão"
          options={plotOptions}
          value={plotId}
          onSelect={(value) => {
            setPlotId(value);
            updateField("plot");
            setPicker(undefined);
          }}
          onDismiss={() => setPicker(undefined)}
        />
      )}
      {picker === "category" && (
        <SelectionModal
          title="Selecionar categoria"
          options={[
            { value: "", label: "Sem categoria" },
            ...ACTIVITY_CATEGORIES.map((label) => ({ value: label, label })),
          ]}
          value={category ?? ""}
          onSelect={(value) => {
            setCategory(ACTIVITY_CATEGORIES.find((item) => item === value));
            updateField();
            setPicker(undefined);
          }}
          onDismiss={() => setPicker(undefined)}
        />
      )}
      {picker === "date" && (
        <DatePickerModal
          locale="pt"
          mode="single"
          visible
          date={dateFromDisplay(date)}
          allowEditing={false}
          startYear={100}
          endYear={planning ? 9999 : Number(today.slice(0, 4))}
          validRange={planning ? undefined : { endDate: new Date() }}
          onDismiss={() => setPicker(undefined)}
          onConfirm={({ date: chosen }) => {
            if (chosen) {
              setDate(dateToDisplay(chosen));
              updateField("date");
            }
            setPicker(undefined);
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: tokens.space.md, gap: tokens.space.md },
  group: { gap: tokens.space.sm },
  error: { color: tokens.color.error },
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: tokens.space.md,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  modal: {
    width: "100%",
    maxWidth: tokens.size.formWidth,
    maxHeight: "85%",
    alignSelf: "center",
    backgroundColor: tokens.color.surface,
    borderRadius: tokens.radius.card,
  },
});
