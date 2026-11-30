import { useCallback, useState } from "react";
import { FlatList, ScrollView, StyleSheet, View } from "react-native";
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { FormButton } from "../../components/FormControls";
import { PlotHistoryItem } from "../../components/PlotHistoryItem";
import { PlotHistoryDetails } from "../../components/PlotHistoryDetails";
import { FieldModal } from "../../components/SelectField";
import { useProfile } from "../../context/ProfileContext";
import { getCurrentRevision } from "../../domain/plot";
import type { HistoryEntry } from "../../domain/plotHistory";
import { listPlotHistory } from "../../repositories/plotHistoryRepository";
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
  const { id } = useLocalSearchParams<{
    id: string;
  }>();
  const { email } = useProfile();
  const [state, setState] = useState<State>({ status: "loading" });
  const [selected, setSelected] = useState<{
    entry: HistoryEntry;
    email: string;
    id: string;
  } | null>(null);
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
      const entries = listPlotHistory(email, id);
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
      {ready && selected && selected.email === email && selected.id === id && (
        <FieldModal onClose={() => setSelected(null)}>
          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalContent}
          >
            <PlotHistoryDetails entry={selected.entry} />
          </ScrollView>
          {selected.entry.kind === "activity" && selected.entry.launch && (
            <FormButton
              label="Editar lançamento"
              variant="secondary"
              onPress={() => {
                if (
                  selected.entry.kind !== "activity" ||
                  !selected.entry.launch
                )
                  return;
                const launchId = selected.entry.launch.id;
                setSelected(null);
                router.push({
                  pathname: "/editLaunch/[id]",
                  params: { id, launchId },
                });
              }}
            />
          )}
          <FormButton label="Fechar" onPress={() => setSelected(null)} />
        </FieldModal>
      )}
      {ready ? (
        <FlatList
          data={state.entries}
          keyExtractor={(item) => `${item.kind}:${item.id}`}
          contentContainerStyle={styles.content}
          ListEmptyComponent={
            <Text>
              Atividades realizadas, cancelamentos e receitas aparecerão aqui.
            </Text>
          }
          renderItem={({ item, index }) => (
            <PlotHistoryItem
              entry={item}
              last={index === state.entries.length - 1}
              onShowDetails={() =>
                setSelected({ entry: item, email: state.email, id: state.id })
              }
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
  modalScroll: { flexShrink: 1 },
  modalContent: { paddingBottom: tokens.space.md },
});
