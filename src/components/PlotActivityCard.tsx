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
}: {
  activity: CalendarActivity;
  localDay: string;
  plotName?: string;
  onPress?: () => void;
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

  const content = (
    <View style={styles.card}>
      <Text variant="titleMedium">{activity.category}</Text>
      {plotName && <Text>Talhão: {plotName}</Text>}
      <View style={styles.status}>
        <MaterialDesignIcons
          name={icon}
          size={24}
          color={color}
          accessible={false}
        />
        <Text style={[styles.statusText, { color }]}>{status}</Text>
      </View>
      <Text>{dateLabel}</Text>
      {notes && <Text>{notes}</Text>}
      {onPress && <Text style={styles.action}>Lançar execução</Text>}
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
        notes,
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
    gap: tokens.space.sm,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    borderColor: tokens.color.border,
    backgroundColor: tokens.color.surface,
  },
  status: { flexDirection: "row", alignItems: "center", gap: tokens.space.sm },
  statusText: { flexShrink: 1 },
  action: { color: tokens.color.primary },
  touchable: { borderRadius: tokens.radius.card, overflow: "hidden" },
});
