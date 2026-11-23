import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { FormButton } from "../../components/FormControls";
import {
  PlotCalendar,
  type PlotCalendarData,
} from "../../components/PlotCalendar";
import { useProfile } from "../../context/ProfileContext";
import { getCurrentRevision } from "../../domain/plot";
import { plotActivityRepository } from "../../repositories/plotActivityRepository";
import { plotRepository } from "../../repositories/plotRepository";
import { tokens } from "../../theme/theme";
import { validatePlannedStartDate } from "../../domain/activity";

type LoadState =
  | { status: "loading" }
  | { status: "error"; email: string }
  | ({ status: "ready"; email: string } & PlotCalendarData);

export default function CalendarScreen() {
  const { email } = useProfile();
  const { savedDate, savedId } = useLocalSearchParams<{
    savedDate?: string;
    savedId?: string;
  }>();
  let focusDate: string | undefined;
  try {
    focusDate = validatePlannedStartDate(savedDate)?.slice(0, 10);
  } catch {
    // Parâmetros externos inválidos não alteram o mês exibido.
  }
  const [data, setData] = useState<LoadState>({ status: "loading" });
  const load = useCallback(() => {
    if (!email) return;
    try {
      const plotNames = new Map(
        plotRepository
          .list(email)
          .map((plot) => [plot.id, getCurrentRevision(plot).data.name]),
      );
      // Uma leitura por perfil evita reabrir o mesmo documento para cada talhão.
      const activities = plotActivityRepository
        .listForCalendar(email)
        .flatMap((activity) => {
          const plotName = plotNames.get(activity.plotId);
          return plotName === undefined ? [] : [{ ...activity, plotName }];
        });
      setData({
        status: "ready",
        email,
        hasPlots: plotNames.size > 0,
        activities,
      });
    } catch {
      setData({ status: "error", email });
    }
  }, [email]);

  useFocusEffect(load);

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {data.status === "loading" || data.email !== email ? (
          <ActivityIndicator accessibilityLabel="Carregando calendário" />
        ) : data.status === "error" ? (
          <>
            <Text accessibilityRole="alert">
              Não foi possível carregar o calendário.
            </Text>
            <FormButton label="Tentar novamente" onPress={load} />
          </>
        ) : (
          <PlotCalendar
            key={data.email}
            hasPlots={data.hasPlots}
            activities={data.activities}
            savedDate={focusDate}
            savedId={savedId}
            onPlan={(date) =>
              router.navigate({
                pathname: "/activityForm",
                params: { mode: "plan", ...(date && { date }) },
              })
            }
            onLaunch={(date) =>
              router.navigate({
                pathname: "/activityForm",
                params: { mode: "standalone", ...(date && { date }) },
              })
            }
            onLaunchPlanned={(activityId) =>
              router.navigate({
                pathname: "/activityForm",
                params: { mode: "planned", activityId },
              })
            }
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.color.background },
  content: { padding: tokens.space.md, gap: tokens.space.lg },
});
