import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { FormButton } from "../../components/FormControls";
import { PlotActivityCard } from "../../components/PlotActivityCard";
import { useProfile } from "../../context/ProfileContext";
import { getCurrentRevision } from "../../domain/plot";
import {
  orderPlotActivities,
  type PlotActivity,
} from "../../domain/plotActivity";
import { plotActivityRepository } from "../../repositories/plotActivityRepository";
import { plotRepository } from "../../repositories/plotRepository";
import { tokens } from "../../theme/theme";
import { useLocalCalendarDay } from "../../utilities/useLocalCalendarDay";

type LoadState =
  | { status: "loading" | "error" | "missing" }
  | {
      status: "ready";
      email: string;
      id: string;
      name: string;
      activities: PlotActivity[];
    };

export default function PlotPlanningScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { email } = useProfile();
  const [data, setData] = useState<LoadState>({ status: "loading" });
  const load = useCallback(() => {
    if (!email) return;
    try {
      const plot = plotRepository.findById(email, id);
      setData(
        plot
          ? {
              status: "ready",
              email,
              id,
              name: getCurrentRevision(plot).data.name,
              activities: orderPlotActivities(
                plotActivityRepository
                  .list(email, id)
                  .filter(({ status }) => status === "open"),
              ),
            }
          : { status: "missing" },
      );
    } catch {
      setData({ status: "error" });
    }
  }, [email, id]);

  // Ao voltar do formulário, recarrega as cópias e recalcula a situação exibida.
  useFocusEffect(load);
  const localDay = useLocalCalendarDay();

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <Stack.Screen
        options={{
          title:
            data.status === "ready" && data.email === email && data.id === id
              ? `Planejamento: ${data.name}`
              : "Planejamento do talhão",
        }}
      />
      {data.status === "ready" && data.email === email && data.id === id ? (
        <FlatList
          data={data.activities}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.action}>
                <FormButton
                  label="Planejar"
                  icon="plus"
                  onPress={() =>
                    router.push({
                      pathname: "/activityForm",
                      params: { mode: "plan", plotId: id },
                    })
                  }
                />
              </View>
              <View style={styles.action}>
                <FormButton
                  label="Importar"
                  onPress={() =>
                    router.push({
                      pathname: "/importActivities",
                      params: { plotId: id },
                    })
                  }
                />
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text>Este talhão não tem atividades pendentes.</Text>
          }
          renderItem={({ item }) => (
            <PlotActivityCard
              activity={item}
              localDay={localDay}
              statusOnRight
              onPress={() =>
                router.push({
                  pathname: "/activityForm",
                  params: { mode: "planned", activityId: item.id },
                })
              }
            />
          )}
        />
      ) : (
        <View style={styles.content}>
          {data.status === "missing" ? (
            <Text accessibilityRole="alert">
              Este talhão não está mais disponível.
            </Text>
          ) : data.status === "error" ? (
            <>
              <Text accessibilityRole="alert">
                Não foi possível carregar o planejamento.
              </Text>
              <FormButton label="Tentar novamente" onPress={load} />
            </>
          ) : (
            <ActivityIndicator accessibilityLabel="Carregando planejamento do talhão" />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.color.background },
  content: { padding: tokens.space.md, gap: tokens.space.md },
  header: { flexDirection: "row", gap: tokens.space.sm },
  action: { flex: 1, minWidth: 0 },
});
