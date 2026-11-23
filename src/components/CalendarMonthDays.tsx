import { useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Text, TouchableRipple } from "react-native-paper";
import type { CalendarDay } from "../domain/calendar";
import { tokens } from "../theme/theme";
import { formatDate } from "../utilities/activityDateInput";

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

type Props = {
  days: readonly CalendarDay<unknown>[];
  firstWeekday: number;
  selectedDate?: string;
  today: string;
  onSelect: (date: string) => void;
};

export function calendarActivityCount(count: number): string {
  return count === 1 ? "1 atividade" : `${count} atividades`;
}

export function CalendarMonthDays({
  days,
  firstWeekday,
  selectedDate,
  today,
  onSelect,
}: Props) {
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  // Mede o espaço já disponível dentro da área segura, sem reaplicar insets.
  const useList = width < weekdays.length * tokens.size.touch || fontScale > 1;
  const cells = [...Array.from({ length: firstWeekday }, () => null), ...days];
  const weeks = Array.from(
    { length: Math.ceil(cells.length / weekdays.length) },
    (_, row) =>
      Array.from(
        { length: weekdays.length },
        (_, column) => cells[row * weekdays.length + column],
      ),
  );

  function renderDay(day: CalendarDay<unknown>) {
    const selected = day.date === selectedDate;
    const isToday = day.date === today;
    const dateLabel = formatDate(day.date);
    const count = day.activities.length;
    const label = isToday ? `Hoje, ${dateLabel}` : dateLabel;

    return (
      <TouchableRipple
        key={day.date}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${calendarActivityCount(count)}`}
        accessibilityState={{ selected }}
        onPress={() => onSelect(day.date)}
        style={[
          styles.dayButton,
          useList ? styles.listDay : styles.gridDay,
          isToday && styles.today,
          selected && styles.selected,
        ]}
      >
        <View style={useList ? styles.listLabel : styles.gridLabel}>
          <Text
            variant="bodyLarge"
            style={selected ? styles.selectedLabel : undefined}
          >
            {useList ? label : Number(day.date.slice(-2))}
          </Text>
          {!useList && (
            <View
              style={[
                styles.dot,
                count > 0 && (selected ? styles.selectedDot : styles.activeDot),
              ]}
            />
          )}
        </View>
      </TouchableRipple>
    );
  }

  return (
    <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {useList ? (
        <View style={styles.dateList}>
          {days
            .filter(
              (day) =>
                day.date === today ||
                day.date === selectedDate ||
                day.activities.length > 0,
            )
            .map(renderDay)}
        </View>
      ) : (
        <>
          <View style={styles.week}>
            {weekdays.map((weekday) => (
              <Text key={weekday} variant="labelMedium" style={styles.weekday}>
                {weekday}
              </Text>
            ))}
          </View>
          {weeks.map((week, row) => (
            <View key={row} style={styles.week}>
              {week.map((day, column) =>
                day ? (
                  renderDay(day)
                ) : (
                  <View
                    key={column}
                    style={[styles.dayButton, styles.gridDay]}
                  />
                ),
              )}
            </View>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: "row" },
  weekday: {
    flex: 1,
    textAlign: "center",
    color: tokens.color.textSecondary,
    paddingBottom: tokens.space.sm,
  },
  dateList: { gap: tokens.space.xs },
  dayButton: {
    minHeight: tokens.size.touch,
    justifyContent: "center",
    borderRadius: tokens.radius.input,
    borderWidth: 1,
    borderColor: "transparent",
    overflow: "hidden",
  },
  gridDay: { flex: 1 },
  listDay: {
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.border,
  },
  listLabel: { padding: tokens.space.sm },
  gridLabel: { alignItems: "center", gap: tokens.space.xs },
  today: { borderColor: tokens.color.primary },
  selected: {
    backgroundColor: tokens.color.primary,
    borderColor: tokens.color.primary,
  },
  selectedLabel: { color: tokens.color.onPrimary },
  dot: {
    width: tokens.space.xs,
    height: tokens.space.xs,
    borderRadius: tokens.radius.badge,
  },
  selectedDot: { backgroundColor: tokens.color.onPrimary },
  activeDot: { backgroundColor: tokens.color.primary },
});
