import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { IconButton, Text } from "react-native-paper";
import { getCalendarMonth, shiftCalendarMonth } from "../domain/calendar";
import type { PlotActivity } from "../domain/plotActivity";
import { tokens } from "../theme/theme";
import { formatDate, localCalendarDay } from "../utilities/activityDateInput";
import { CalendarMonthDays, calendarActivityCount } from "./CalendarMonthDays";
import { FormButton } from "./FormControls";
import { PlotActivityCard } from "./PlotActivityCard";

const monthNames = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export type PlotCalendarData = {
  hasPlots: boolean;
  activities: (PlotActivity & { plotName: string })[];
};

type CalendarView = { month: string; selectedDate?: string };

function todayView(): CalendarView {
  const today = localCalendarDay(new Date());
  return { month: today.slice(0, 7), selectedDate: today };
}

export function PlotCalendar({ hasPlots, activities }: PlotCalendarData) {
  const [{ month, selectedDate }, setView] = useState(todayView);
  useFocusEffect(
    useCallback(() => {
      setView(todayView());
    }, []),
  );
  const today = localCalendarDay(new Date());
  const { days, firstWeekday, monthActivities, overdueActivities } = useMemo(
    () => getCalendarMonth(month, activities, today),
    [activities, month, today],
  );

  const previousMonth = shiftCalendarMonth(month, -1);
  const nextMonth = shiftCalendarMonth(month, 1);
  const monthTitle = `${monthNames[Number(month.slice(5)) - 1]} de ${month.slice(0, 4)}`;
  const selectedDay = days.find((day) => day.date === selectedDate);
  const activitySections = [
    { title: "Atividades do mês", items: monthActivities },
    { title: "Atrasadas de meses anteriores", items: overdueActivities },
  ];

  function showMonth(target?: string) {
    if (!target) return;
    const current = todayView();
    // Nos demais meses, o resumo do dia espera uma seleção.
    setView(target === current.month ? current : { month: target });
  }

  return (
    <>
      <View style={styles.section}>
        <View style={styles.monthNavigation}>
          <IconButton
            icon={({ color, size }) => (
              <MaterialDesignIcons name="chevron-left" color={color} size={size} />
            )}
            accessibilityLabel="Mês anterior"
            disabled={!previousMonth}
            onPress={() => showMonth(previousMonth)}
            style={styles.monthButton}
          />
          <Text
            variant="titleLarge"
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={styles.monthTitle}
          >
            {monthTitle}
          </Text>
          <IconButton
            icon={({ color, size }) => (
              <MaterialDesignIcons name="chevron-right" color={color} size={size} />
            )}
            accessibilityLabel="Mês seguinte"
            disabled={!nextMonth}
            onPress={() => showMonth(nextMonth)}
            style={styles.monthButton}
          />
        </View>
        <CalendarMonthDays
          days={days}
          firstWeekday={firstWeekday}
          today={today}
          selectedDate={selectedDate}
          onSelect={(date) => setView({ month, selectedDate: date })}
        />
        {!hasPlots && (
          <Text>Você ainda não possui talhões cadastrados.</Text>
        )}
      </View>

      {selectedDay && (
        <View style={styles.section}>
          {selectedDay.activities.length > 0 && (
            <Text
              variant="titleMedium"
              accessibilityRole="header"
              accessibilityLiveRegion="polite"
            >
              {`${formatDate(selectedDay.date)} - ${calendarActivityCount(selectedDay.activities.length)}`}
            </Text>
          )}
          {/* As ações ficam desabilitadas até seus fluxos existirem. */}
          <View style={styles.activityActions}>
            <FormButton
              label="Lançar atividade"
              compact
              disabled
              onPress={() => {}}
            />
            <FormButton
              label="Planejar atividade"
              compact
              disabled
              onPress={() => {}}
            />
          </View>
        </View>
      )}
      {activitySections
        .filter(({ items }) => items.length > 0)
        .map(({ title, items }) => (
          <View key={title} style={styles.section}>
            <Text variant="titleMedium" accessibilityRole="header">
              {title}
            </Text>
            {items.map((activity) => (
              <PlotActivityCard
                key={activity.id}
                activity={activity}
                plotName={activity.plotName}
                localDay={today}
              />
            ))}
          </View>
        ))}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: tokens.space.sm },
  monthNavigation: { flexDirection: "row", alignItems: "center" },
  monthButton: {
    width: tokens.size.touch,
    height: tokens.size.touch,
    margin: 0,
  },
  monthTitle: { flex: 1, textAlign: "center" },
  activityActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: tokens.space.xs,
  },
});
