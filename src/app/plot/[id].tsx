import { useCallback, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { FormButton } from "../../components/FormControls";
import { PlotHistoryDetailsModal } from "../../components/PlotHistoryDetailsModal";
import { PlotHistoryItem } from "../../components/PlotHistoryItem";
import { useProfile } from "../../context/ProfileContext";
import { getCurrentRevision } from "../../domain/plot";
import { buildPlotHistory, type HistoryEntry } from "../../domain/plotHistory";
import { plotActivityRepository } from "../../repositories/plotActivityRepository";
import { plotRepository } from "../../repositories/plotRepository";
import { tokens } from "../../theme/theme";

type State =
  | { status: "loading" | "error" | "missing" }
  | {
      status: "ready";
      email: string;
      id: string;
      name: string;
      entries: HistoryEntry[];
    };

export default function PlotHistoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { email } = useProfile();
  const [state, setState] = useState<State>({ status: "loading" });
  const [selected, setSelected] = useState<{ entry: HistoryEntry; email: string; plotId: string } | null>(null);
  const load = useCallback(() => {
    if (!email || !id) {
      setState({ status: "missing" });
      return;
    }
    try {
      const plot = plotRepository.findById(email, id);
      if (!plot) {
        setState({ status: "missing" });
        return;
      }
      const entries = buildPlotHistory(
        plotActivityRepository.listHistory(email, id),
      );
      setState({
        status: "ready",
        email,
        id,
        name: getCurrentRevision(plot).data.name,
        entries,
      });
    } catch {
      setState({ status: "error" });
    }
  }, [email, id]);
  // Atualiza o histórico sempre que a tela volta a receber foco.
  useFocusEffect(load);
  const ready =
    state.status === "ready" && state.email === email && state.id === id;
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <Stack.Screen
        options={{
          title: ready ? `Histórico: ${state.name}` : "Histórico do talhão",
        }}
      />
      {ready && selected && selected.email === email && selected.plotId === id && (
        <PlotHistoryDetailsModal
          entry={selected.entry}
          onClose={() => setSelected(null)}
        />
      )}
      {ready ? (
        <FlatList
          data={state.entries}
          keyExtractor={(item) => item.activity.id}
          contentContainerStyle={styles.content}
          ListEmptyComponent={
            <Text>As atividades realizadas e canceladas aparecerão aqui.</Text>
          }
          renderItem={({ item, index }) => (
            <PlotHistoryItem
              entry={item}
              last={index === state.entries.length - 1}
              onShowDetails={() => setSelected({ entry: item, email: state.email, plotId: state.id })}
            />
          )}
        />
      ) : (
        <View style={styles.content}>
          {state.status === "error" ? (
            <>
              <Text accessibilityRole="alert">
                Não foi possível carregar o histórico do talhão.
              </Text>
              <FormButton label="Tentar novamente" onPress={load} />
            </>
          ) : state.status === "missing" ? (
            <Text accessibilityRole="alert">
              Este talhão não está mais disponível.
            </Text>
          ) : (
            <ActivityIndicator accessibilityLabel="Carregando histórico do talhão" />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.color.background },
  content: { padding: tokens.space.md, gap: tokens.space.md },
});
