import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { FormButton } from "../components/FormControls";
import { ImportActivitiesForm } from "../components/ImportActivitiesForm";
import { useProfile } from "../context/ProfileContext";
import type { Plan } from "../domain/plan";
import { getCurrentRevision, type Plot } from "../domain/plot";
import { planRepository } from "../repositories/planRepository";
import {
  PlotActivityImportError,
  plotActivityRepository,
  type ImportPlotActivitiesCommand,
} from "../repositories/plotActivityRepository";
import { plotRepository } from "../repositories/plotRepository";
import { tokens } from "../theme/theme";

type LoadState =
  | { status: "loading" | "error" }
  | { status: "ready"; email: string; plans: Plan[]; plots: Plot[] };

export default function ImportActivitiesScreen() {
  const { email } = useProfile();
  const { planId, plotId } = useLocalSearchParams<{
    planId?: string;
    plotId?: string;
  }>();
  const [data, setData] = useState<LoadState>({ status: "loading" });

  const load = useCallback(() => {
    if (!email) return;
    try {
      setData({
        status: "ready",
        email,
        plans: planRepository.list(email),
        plots: plotRepository.list(email),
      });
    } catch {
      setData({ status: "error" });
    }
  }, [email]);

  useFocusEffect(load);

  function importActivities(command: ImportPlotActivitiesCommand) {
    if (!email) {
      return {
        status: "error" as const,
        error: { message: "Selecione um perfil para importar as atividades." },
      };
    }
    try {
      const receipt = plotActivityRepository.importFromPlan(email, command);
      return { status: "imported" as const, receipt };
    } catch (error) {
      return {
        status: "error" as const,
        error:
          error instanceof PlotActivityImportError
            ? { message: error.message, refreshSelection: true }
            : {
                message:
                  "Não foi possível importar as atividades. Tente novamente.",
              },
      };
    }
  }

  function openCalendar(
    receipt: ReturnType<typeof plotActivityRepository.importFromPlan>,
  ) {
    const plot =
      data.status === "ready"
        ? data.plots.find(({ id }) => id === receipt.plotId)
        : undefined;
    const plotName = plot
      ? getCurrentRevision(plot).data.name
      : "talhão selecionado";
    const count =
      receipt.count === 1
        ? "1 atividade importada"
        : `${receipt.count} atividades importadas`;
    router.dismissTo({
      pathname: "/calendar",
      params: {
        savedId: receipt.id,
        savedDate: receipt.firstDate,
        feedback: `${count} para ${plotName}.`,
      },
    });
  }

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {data.status === "error" ? (
          <>
            <Text accessibilityRole="alert">
              Não foi possível carregar os planos e talhões.
            </Text>
            <FormButton label="Tentar novamente" onPress={load} />
          </>
        ) : data.status === "ready" && data.email === email ? (
          <ImportActivitiesForm
            key={`${email}:${planId ?? ""}:${plotId ?? ""}`}
            plans={data.plans}
            plots={data.plots}
            initialPlanId={planId}
            initialPlotId={plotId}
            onImport={importActivities}
            onImported={openCalendar}
            onReload={load}
          />
        ) : (
          <ActivityIndicator accessibilityLabel="Carregando planos e talhões" />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.color.background },
  content: { padding: tokens.space.md, gap: tokens.space.lg },
});
