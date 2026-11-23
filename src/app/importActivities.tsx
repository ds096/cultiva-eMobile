import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { FormButton } from "../components/FormControls";
import { ImportActivitiesForm } from "../components/ImportActivitiesForm";
import { useProfile } from "../context/ProfileContext";
import type { Plan } from "../domain/plan";
import type { Plot } from "../domain/plot";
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
  const [refresh, setRefresh] = useState(0);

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

  function reload() {
    // A atualização explícita reinicia a seleção com os cadastros atuais.
    setRefresh((value) => value + 1);
    load();
  }

  function importActivities(command: ImportPlotActivitiesCommand) {
    if (!email) {
      return { message: "Selecione um perfil para importar as atividades." };
    }
    try {
      const receipt = plotActivityRepository.importFromPlan(email, command);
      const destination = {
        pathname: "/plotPlanning/[id]" as const,
        params: { id: receipt.plotId },
      };
      // Reaproveita a tela de planejamento se ela abriu o formulário.
      if (plotId) router.dismissTo(destination);
      else router.replace(destination);
    } catch (error) {
      return error instanceof PlotActivityImportError
        ? { message: error.message, refreshSelection: true }
        : {
            message:
              "Não foi possível importar as atividades. Tente novamente.",
          };
    }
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
            <FormButton label="Tentar novamente" onPress={reload} />
          </>
        ) : data.status === "ready" && data.email === email ? (
          <ImportActivitiesForm
            key={`${email}:${planId ?? ""}:${plotId ?? ""}:${refresh}`}
            plans={data.plans}
            plots={data.plots}
            fixedPlanId={planId}
            fixedPlotId={plotId}
            onImport={importActivities}
            onReload={reload}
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
