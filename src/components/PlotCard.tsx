import { View, StyleSheet } from "react-native";
import { Text } from "react-native-paper";
import type { Plot } from "../domain/plot";
import { getCurrentRevision } from "../domain/plot";
import { tokens } from "../theme/theme";
import { FormButton } from "./FormControls";

type PlotCardProps = {
  plot: Plot;
  onPressDetails: (id: string) => void;
  onPressPlanning: (id: string) => void;
};

export function PlotCard({ plot, onPressDetails, onPressPlanning }: PlotCardProps) {
  const currentData = getCurrentRevision(plot).data;

  return (
    <View style={styles.card}>
      <Text variant="titleMedium">{currentData.name}</Text>
      <Text variant="labelMedium">Culturas</Text>
      {currentData.crops.map((crop, index) => (
        <View key={index}>
          <Text>
            {crop.name} — {crop.quantity.toLocaleString("pt-BR")}{" "}
            {crop.quantity === 1 ? "planta" : "plantas"}
          </Text>
        </View>
      ))}
      <View style={styles.actions}>
        <FormButton
          label="Ver detalhes"
          variant="secondary"
          onPress={() => onPressDetails(plot.id)}
          accessibilityLabel={`Ver detalhes do talhão ${currentData.name}`}
        />
        <FormButton
          label="Ver planejamento"
          onPress={() => onPressPlanning(plot.id)}
          accessibilityLabel={`Ver planejamento do talhão ${currentData.name}`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.primary,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
    gap: tokens.space.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: tokens.space.sm,
  },
});
