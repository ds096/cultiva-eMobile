import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { StyleSheet, View } from "react-native";
import { Text, TouchableRipple } from "react-native-paper";
import { formatCost } from "../domain/activityCost";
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
  const revenue = entry.kind === "revenue";
  const cancelled = !revenue && entry.status === "Cancelada";
  const late = !revenue && entry.status === "Realizada em atraso";
  const title = revenue ? "Receita" : entry.activity.category;
  const amount = revenue ? entry.revenue.amount : entry.launch?.costs?.total;
  const value = amount === undefined ? "Não informado" : formatCost(amount);
  const amountLabel = revenue
    ? value
    : cancelled
      ? undefined
      : `Custo total: ${value}`;
  const status = revenue ? undefined : entry.status;
  const date = entry.date
    ? formatDate(entry.date)
    : cancelled
      ? "Data de cancelamento não informada"
      : "Data de execução não informada";
  const icon = revenue
    ? "cash-plus"
    : cancelled
      ? "cancel"
      : late
        ? "clock-outline"
        : "check-circle-outline";
  const color = cancelled
    ? tokens.color.textSecondary
    : late
      ? tokens.color.warning
      : tokens.color.success;

  return (
    <View style={styles.row}>
      <View style={styles.rail} importantForAccessibility="no-hide-descendants">
        <MaterialDesignIcons
          name={icon}
          size={24}
          color={color}
          accessible={false}
        />
        {!last && <View style={styles.line} />}
      </View>
      {/* O card inteiro é o alvo de toque e tem um único anúncio no TalkBack. */}
      <TouchableRipple
        onPress={onShowDetails}
        accessibilityRole="button"
        accessibilityLabel={[title, status, date, amountLabel]
          .filter(Boolean)
          .join(", ")}
        accessibilityHint="Abre os detalhes do registro."
        style={styles.card}
      >
        <View style={styles.cardContent}>
          <View style={styles.summary}>
            <Text variant="titleMedium">{title}</Text>
            {status && (
              <Text variant="labelLarge" style={{ color }}>
                {status}
              </Text>
            )}
            <Text>{date}</Text>
            {amountLabel && <Text variant="labelLarge">{amountLabel}</Text>}
          </View>
          <MaterialDesignIcons
            name="chevron-right"
            size={24}
            color={tokens.color.primary}
            accessible={false}
          />
        </View>
      </TouchableRipple>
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
    marginBottom: tokens.space.md,
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.border,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    overflow: "hidden",
  },
  cardContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
    minHeight: tokens.size.touch,
    padding: tokens.space.md,
  },
  summary: { flex: 1, minWidth: 0, gap: tokens.space.xs },
});
