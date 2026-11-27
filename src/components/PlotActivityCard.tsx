import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { StyleSheet, View } from "react-native";
import { Text, TouchableRipple } from "react-native-paper";
import {
  getPlotActivityStatus,
  type CalendarActivity,
} from "../domain/plotActivity";
import { tokens } from "../theme/theme";
import { formatDate } from "../utilities/activityDateInput";

const indicators = {
  "Em aberto": { icon: "calendar-outline", color: tokens.color.textSecondary },
  Atrasada: { icon: "clock-outline", color: tokens.color.warning },
  Cancelada: { icon: "cancel", color: tokens.color.textSecondary },
  Concluída: { icon: "check-circle-outline", color: tokens.color.success },
} as const;

export function PlotActivityCard({
  activity,
  localDay,
  plotName,
  onPress,
  statusOnRight = false,
}: {
  activity: CalendarActivity;
  localDay: string;
  plotName?: string;
  onPress?: () => void;
  statusOnRight?: boolean;
}) {
  const status = getPlotActivityStatus(activity, localDay);
  const { icon, color } = indicators[status];
  const notes = activity.notes ?? activity.description;
  let dateLabel = "Sem data prevista";
  if (activity.standaloneExecutionDate) {
    dateLabel = `Realizada em ${formatDate(activity.standaloneExecutionDate)}`;
  } else if (activity.plannedDate) {
    dateLabel = `Data prevista: ${formatDate(activity.plannedDate)}`;
  }

  const statusIndicator = (
    <View style={statusOnRight ? styles.statusVertical : styles.status}>
      <MaterialDesignIcons
        name={icon}
        size={24}
        color={color}
        accessible={false}
      />
      <Text
        style={[styles.statusText, statusOnRight && styles.statusCentered, { color }]}
      >
        {status}
      </Text>
    </View>
  );
  const content = (
    <View style={[styles.card, statusOnRight && styles.cardRow]}>
      {/* A coluna de conteúdo pode quebrar linhas sem encobrir a situação. */}
      <View style={styles.content}>
        <Text variant="titleMedium">{activity.category}</Text>
        {plotName && <Text>Talhão: {plotName}</Text>}
        <View style={styles.details}>
          {!statusOnRight && statusIndicator}
          <Text style={styles.date}>{dateLabel}</Text>
        </View>
        {notes && <Text>Observação: {notes}</Text>}
      </View>
      {statusOnRight && statusIndicator}
    </View>
  );
  return onPress ? (
    <TouchableRipple
      accessibilityRole="button"
      accessibilityLabel={[
        activity.category,
        plotName,
        status,
        dateLabel,
        notes && `Observação: ${notes}`,
        "Lançar execução",
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
      style={styles.touchable}
    >
      {content}
    </TouchableRipple>
  ) : (
    content
  );
}

const styles = StyleSheet.create({
  card: {
    padding: tokens.space.md,
    gap: tokens.space.xs,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    borderColor: tokens.color.border,
    backgroundColor: tokens.color.surface,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
  },
  content: { flex: 1, gap: tokens.space.xs },
  details: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.space.md,
    rowGap: tokens.space.xs,
  },
  date: { flexShrink: 1 },
  status: { flexDirection: "row", alignItems: "center", gap: tokens.space.sm },
  statusVertical: {
    alignItems: "center",
    flexShrink: 1,
    maxWidth: "40%",
    gap: tokens.space.xs,
  },
  statusText: { flexShrink: 1 },
  statusCentered: { textAlign: "center" },
  touchable: { borderRadius: tokens.radius.card, overflow: "hidden" },
});
