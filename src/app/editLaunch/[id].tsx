import {
  router,
  Stack,
  useLocalSearchParams,
  usePreventRemove,
} from "expo-router";
import { randomUUID } from "expo-crypto";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
} from "react-native";
import { Text } from "react-native-paper";
import { DateField } from "../../components/DateField";
import { DiscardChangesModal } from "../../components/DiscardChangesModal";
import { FormButton, FormField } from "../../components/FormControls";
import { LaunchCostsEditor } from "../../components/LaunchCostsEditor";
import { PlotScreen } from "../../components/PlotScreen";
import { SelectField } from "../../components/SelectField";
import { ACTIVITY_CATEGORIES } from "../../domain/activity";
import type { UsedSupply } from "../../domain/activityCost";
import type { ActivityLaunch, PlotActivity } from "../../domain/plotActivity";
import type { Supply } from "../../domain/supply";
import { plotActivityRepository } from "../../repositories/plotActivityRepository";
import { supplyRepository } from "../../repositories/supplyRepository";
import { tokens } from "../../theme/theme";
import { useLocalCalendarDay } from "../../utilities/useLocalCalendarDay";
import { usePlotData } from "../../utilities/usePlotData";

type Data = {
  email: string;
  activity: PlotActivity;
  launch: ActivityLaunch;
  supplies: Supply[];
};

export default function EditLaunchScreen() {
  const { id, launchId } = useLocalSearchParams<{
    id: string;
    launchId?: string;
  }>();
  const read = useCallback(
    (email: string, plotId: string): Data | undefined => {
      const entry = plotActivityRepository
        .listHistory(email, plotId)
        .find(({ launch }) => launch?.id === launchId);
      if (!entry?.launch) return undefined;
      return {
        email,
        activity: entry.activity,
        launch: entry.launch,
        supplies: supplyRepository.list(email),
      };
    },
    [launchId],
  );
  const { data, load } = usePlotData(id, read, launchId);
  return (
    <>
      <Stack.Screen options={{ title: "Editar lançamento" }} />
      <PlotScreen
        status={data.status}
        label="o lançamento"
        missingMessage="Este lançamento não está disponível."
        onRetry={load}
      >
        {data.status === "ready" && (
          <LaunchForm
            key={JSON.stringify([data.value.email, id, launchId])}
            plotId={id}
            plotName={data.name}
            data={data.value}
          />
        )}
      </PlotScreen>
    </>
  );
}

function LaunchForm({
  plotId,
  plotName,
  data,
}: {
  plotId: string;
  plotName: string;
  data: Data;
}) {
  const today = useLocalCalendarDay();
  const headerHeight = useHeaderHeight();
  const [date, setDate] = useState(data.launch.executionDate.slice(0, 10));
  const [labor, setLabor] = useState(data.launch.costs?.laborCost ?? "");
  const [category, setCategory] = useState(data.activity.category);
  const [used, setUsed] = useState<UsedSupply[]>([
    ...(data.launch.costs?.supplies ?? []),
  ]);
  const [confirmedUnits, setConfirmedUnits] = useState<Record<string, string>>(
    {},
  );
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [discard, setDiscard] = useState(false);
  const saveLock = useRef(false);
  const operationId = useRef(randomUUID());
  const pendingRemoval = useRef<(() => void) | null>(null);
  const [initial] = useState(() =>
    JSON.stringify({ date, labor, used, category }),
  );
  const dirty = JSON.stringify({ date, labor, used, category }) !== initial;
  const disablePrevention = usePreventRemove(
    dirty && !leaving,
    ({ repeat }) => {
      pendingRemoval.current = repeat;
      Keyboard.dismiss();
      setDiscard(true);
    },
  );
  function save() {
    if (saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    try {
      plotActivityRepository.updateLaunch(data.email, {
        plotId,
        launchId: data.launch.id,
        executionDate: date,
        laborCost: labor || undefined,
        supplies: used,
        expected: data.launch,
        operationId: operationId.current,
        category,
        confirmedUnits,
        expectedSupplies: used.map((item) => ({
          id: item.supplyId,
          supply:
            data.supplies.find((supply) => supply.id === item.supplyId) ?? null,
        })),
      });
      setLeaving(true);
      disablePrevention();
      Keyboard.dismiss();
      router.dismissTo({ pathname: "/plot/[id]", params: { id: plotId } });
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar o lançamento.",
      );
      setSaving(false);
      saveLock.current = false;
    }
  }

  return (
    <>
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <FormField
            id="edit-launch-plot"
            label="Talhão"
            value={plotName}
            editable={false}
          />
          {data.launch.kind === "planned" ? (
            <FormField
              id="edit-launch-category"
              label="Categoria"
              value={category}
              editable={false}
            />
          ) : (
            <SelectField
              label="Categoria"
              title="Selecionar categoria"
              value={category}
              options={ACTIVITY_CATEGORIES.map((value) => ({
                value,
                label: value,
              }))}
              disabled={saving}
              onChange={(value) => {
                operationId.current = randomUUID();
                setCategory(value);
              }}
            />
          )}
          {feedback ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {feedback}
            </Text>
          ) : null}
          <DateField
            label="Data de execução"
            value={date}
            maxDate={today}
            disabled={saving}
            onChange={(value) => {
              operationId.current = randomUUID();
              setDate(value);
            }}
          />
          <LaunchCostsEditor
            labor={labor}
            used={used}
            supplies={data.supplies}
            confirmedUnits={confirmedUnits}
            disabled={saving}
            onLaborChange={(value) => {
              if (value !== labor) {
                operationId.current = randomUUID();
                setLabor(value);
              }
            }}
            onUsedChange={(value) => {
              if (JSON.stringify(value) !== JSON.stringify(used)) {
                operationId.current = randomUUID();
                setUsed(value);
              }
            }}
            onConfirmUnit={(id, unit) => {
              operationId.current = randomUUID();
              setConfirmedUnits((previous) => ({ ...previous, [id]: unit }));
            }}
          />
          <FormButton
            label={saving ? "Salvando…" : "Salvar alterações"}
            onPress={save}
            loading={saving}
          />
        </ScrollView>
      </KeyboardAvoidingView>
      <DiscardChangesModal
        visible={discard}
        onContinue={() => {
          pendingRemoval.current = null;
          setDiscard(false);
        }}
        onDiscard={() => {
          const repeat = pendingRemoval.current;
          pendingRemoval.current = null;
          setDiscard(false);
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
