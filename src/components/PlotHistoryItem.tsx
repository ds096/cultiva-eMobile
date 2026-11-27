import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import { calculateLaunchCosts, formatCost } from "../domain/activityCost";
import type { HistoryEntry } from "../domain/plotHistory";
import { tokens } from "../theme/theme";
import { formatDate } from "../utilities/activityDateInput";

export function PlotHistoryItem({
  entry,
  last,
  onShowDetails,
}: {
  entry: HistoryEntry;
  last: boolean;
  onShowDetails: () => void;
}) {
  const { activity, launch, status, date } = entry;
  const cancelled = status === "Cancelada";
  const late = status === "Realizada em atraso";
  const color = cancelled
    ? tokens.color.textSecondary
    : late
      ? tokens.color.warning
      : tokens.color.success;
  const icon = cancelled
    ? "cancel"
    : late
      ? "clock-outline"
      : "check-circle-outline";
  const notes = launch?.notes;
  const activityNotes = activity.notes ?? activity.description;
  // Soma os custos preservados em centavos, sem usar ponto flutuante.
  const supplyCost = calculateLaunchCosts(
    undefined,
    launch?.costs?.supplies ?? [],
  ).total;
  return (
    <View style={styles.row}>
      <View style={styles.rail}>
        <MaterialDesignIcons
          name={icon}
          size={24}
          color={color}
          accessible
          accessibilityLabel={`Situação: ${status}`}
        />
        {!last && <View style={styles.line} />}
      </View>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text variant="titleMedium" style={styles.cardTitle}>
            {activity.category}
          </Text>
          <Pressable
            onPress={onShowDetails}
            accessibilityRole="button"
            accessibilityLabel={`Ver detalhes: ${activity.category}, ${status}`}
            style={styles.detailsButton}
          >
            <MaterialDesignIcons
              name="eye-outline"
              size={24}
              color={tokens.color.primary}
              accessible={false}
            />
          </Pressable>
        </View>
        <Text>
          {date
            ? `${cancelled ? "Cancelada em" : "Realizada em"}: ${formatDate(date)}`
            : cancelled
              ? "Data de cancelamento não informada"
              : "Data de execução não informada"}
        </Text>
        {activityNotes && <Text>Observação da atividade: {activityNotes}</Text>}
        {notes && <Text>Observação do lançamento: {notes}</Text>}
        {!cancelled && (
          <View style={styles.costs}>
            <Text variant="labelLarge">
              Custo total: {formatCost(launch?.costs?.total ?? "0")}
            </Text>
            <Text>
              Mão de obra: {formatCost(launch?.costs?.laborCost ?? "0")}
            </Text>
            <Text>Custo com insumos: {formatCost(supplyCost)}</Text>
            {!launch?.costs && (
              <Text>Custos não informados; considerados zero.</Text>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", gap: tokens.space.sm },
  rail: { width: 24, alignItems: "center", paddingTop: tokens.space.md },
  line: {
    width: 1,
    flex: 1,
    backgroundColor: tokens.color.border,
    marginTop: tokens.space.xs,
  },
  card: {
    flex: 1,
    minWidth: 0,
    padding: tokens.space.md,
    marginBottom: tokens.space.md,
    gap: tokens.space.sm,
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.border,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
  },
  cardTitle: { flex: 1 },
  detailsButton: {
    width: tokens.size.touch,
    minHeight: tokens.size.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  costs: {
    gap: tokens.space.sm,
    borderTopWidth: 1,
    borderTopColor: tokens.color.border,
    paddingTop: tokens.space.sm,
  },
});
