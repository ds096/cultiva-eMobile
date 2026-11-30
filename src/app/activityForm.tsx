import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  CalendarActivityForm,
  type CalendarActivityCommand,
} from "../components/CalendarActivityForm";
import { FormButton } from "../components/FormControls";
import { useProfile } from "../context/ProfileContext";
import { validateCalendarDate } from "../domain/activity";
import type { Plot } from "../domain/plot";
import type { PlotActivity } from "../domain/plotActivity";
import {
  plotActivityRepository,
  PlotActivitySaveError,
} from "../repositories/plotActivityRepository";
import { plotRepository } from "../repositories/plotRepository";
import { tokens } from "../theme/theme";

type LoadState =
  | { status: "loading" }
  | { status: "error" | "unavailable"; key: string; message: string }
  | { status: "ready"; key: string; plots: Plot[]; activity?: PlotActivity };

function getInitialDate(value?: string): string | undefined {
  try {
    return validateCalendarDate(value)?.slice(0, 10);
  } catch {
    return undefined;
  }
}

export default function ActivityFormScreen() {
  const { email } = useProfile();
  const { mode, date, activityId, plotId } = useLocalSearchParams<{
    mode?: string;
    date?: string;
    activityId?: string;
    plotId?: string;
  }>();
  const fixedPlotId = mode === "plan" ? plotId : undefined;
  const key = JSON.stringify([email, mode, activityId, date, fixedPlotId]);
  const [data, setData] = useState<LoadState>({ status: "loading" });
  const load = useCallback(() => {
    if (!email) return;
    if (mode !== "plan" && mode !== "planned" && mode !== "standalone") {
      setData({
        status: "unavailable",
        key,
        message: "Abra a atividade pelo calendário.",
      });
      return;
    }
    try {
      const plots = plotRepository.list(email);
      const activity =
        mode === "planned"
          ? plotActivityRepository
              .listByProfile(email)
              .find(({ id }) => id === activityId)
          : undefined;
      if (
        fixedPlotId !== undefined &&
        !plots.some(({ id }) => id === fixedPlotId)
      ) {
        setData({
          status: "unavailable",
          key,
          message: "Este talhão não está disponível neste perfil.",
        });
      } else if (
        mode === "planned" &&
        (!activity || !plots.some(({ id }) => id === activity.plotId))
      ) {
        setData({
          status: "unavailable",
          key,
          message: "A atividade não está disponível neste perfil.",
        });
      } else if (activity && activity.status !== "open") {
        setData({
          status: "unavailable",
          key,
          message:
            activity.status === "cancelled"
              ? "Esta atividade foi cancelada."
              : "Esta atividade já foi concluída.",
        });
      } else if (!plots.length) {
        setData({
          status: "unavailable",
          key,
          message: "Cadastre um talhão para registrar atividades.",
        });
      } else {
        setData({ status: "ready", key, plots, activity });
      }
    } catch {
      setData({
        status: "error",
        key,
        message: "Não foi possível carregar os dados da atividade.",
      });
    }
  }, [email, key, mode, activityId, fixedPlotId]);
  useFocusEffect(load);

  function save(command: CalendarActivityCommand) {
    if (!email)
      return { status: "error" as const, message: "Selecione um perfil." };
    try {
      if (command.kind === "plan") {
        const activity = plotActivityRepository.createPlanned(email, command);
        return { status: "saved" as const, date: activity.plannedDate };
      }
      if (command.kind === "cancel") {
        plotActivityRepository.cancel(email, command.activityId);
        return { status: "saved" as const };
      }
      const launch = plotActivityRepository.launch(email, command);
      return {
        status: "saved" as const,
        date: launch.kind === "standalone" ? launch.executionDate : undefined,
      };
    } catch (error) {
      if (error instanceof PlotActivitySaveError) {
        return { status: "error" as const, message: error.message };
      }
      return {
        status: "error" as const,
        message:
          "Não foi possível confirmar o salvamento. Tente salvar novamente.",
        retrySameCommand: true,
      };
    }
  }

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <Stack.Screen
        options={{
          title: mode === "plan" ? "Planejar atividade" : "Lançar atividade",
        }}
      />
      {data.status === "loading" || data.key !== key ? (
        <View style={styles.content}>
          <ActivityIndicator accessibilityLabel="Carregando atividade" />
        </View>
      ) : data.status === "ready" &&
        (mode === "plan" || mode === "planned" || mode === "standalone") ? (
        <CalendarActivityForm
          key={key}
          profileEmail={email ?? ""}
          mode={mode}
          initialDate={getInitialDate(date)}
          plots={data.plots}
          fixedPlotId={fixedPlotId}
          activity={data.activity}
          onSave={save}
          onSaved={(savedId, savedDate, cancelled) => {
            // O planejamento do talhão recarrega a lista ao recuperar o foco.
            if (fixedPlotId) {
              router.dismissTo({
                pathname: "/plotPlanning/[id]",
                params: { id: fixedPlotId },
              });
              return;
            }
            router.dismissTo({
              pathname: "/calendar",
              params: {
                savedDate,
                savedId,
                feedback: cancelled ? "Atividade cancelada." : undefined,
              },
            });
          }}
        />
      ) : data.status !== "ready" ? (
        <View style={styles.content}>
          <Text accessibilityRole="alert">{data.message}</Text>
          {data.status === "error" && (
            <FormButton label="Tentar novamente" onPress={load} />
          )}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.color.background },
  content: { padding: tokens.space.md, gap: tokens.space.md },
});
