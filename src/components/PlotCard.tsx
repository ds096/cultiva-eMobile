import { View, StyleSheet } from "react-native";
import { Text } from "react-native-paper";
import type { Plot } from "../domain/plot";
import { getCurrentRevision } from "../domain/plot";
import { tokens } from "../theme/theme";
import { CardActions, EditIconButton, FormButton } from "./FormControls";

type PlotCardProps = {
  plot: Plot;
  onPressDetails: (id: string) => void;
  onPressPlanning: (id: string) => void;
  onPressRevenue: (id: string) => void;
  onPressReport: (id: string) => void;
  onPressEdit: (id: string) => void;
};

export function PlotCard({
  plot,
  onPressDetails,
  onPressPlanning,
  onPressRevenue,
  onPressReport,
  onPressEdit,
}: PlotCardProps) {
  const currentData = getCurrentRevision(plot).data;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text variant="titleMedium" style={styles.title}>
          {currentData.name}
        </Text>
        <EditIconButton
          label={`Editar talhão ${currentData.name}`}
          onPress={() => onPressEdit(plot.id)}
        />
      </View>
      <Text variant="labelLarge">Culturas:</Text>
      {currentData.crops.map((crop, index) => (
        <View key={index}>
          <Text>
            {crop.name}: {crop.quantity.toLocaleString("pt-BR")}{" "}
            {crop.quantity === 1 ? "planta" : "plantas"}
          </Text>
        </View>
      ))}
      <View style={styles.actions}>
        <CardActions>
          <FormButton
            label="Ver relatórios"
            variant="card"
            onPress={() => onPressReport(plot.id)}
            accessibilityLabel={`Ver relatórios do talhão ${currentData.name}`}
          />
          <FormButton
            label="Histórico"
            variant="card"
            onPress={() => onPressDetails(plot.id)}
            accessibilityLabel={`Histórico do talhão ${currentData.name}`}
          />
        </CardActions>
        <CardActions>
          <FormButton
            label="Lançar resultado"
            variant="card"
            onPress={() => onPressRevenue(plot.id)}
            accessibilityLabel={`Lançar resultado do talhão ${currentData.name}`}
          />
          <FormButton
            label="Planejamento"
            variant="card"
            onPress={() => onPressPlanning(plot.id)}
            accessibilityLabel={`Planejamento do talhão ${currentData.name}`}
          />
        </CardActions>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Aproxima o rótulo do título mantendo a área de toque da edição.
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: -tokens.space.sm,
  },
  title: { flex: 1 },
  actions: { marginTop: tokens.space.xs, gap: tokens.space.sm },
  card: {
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.primary,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
    gap: tokens.space.sm,
  },
});
