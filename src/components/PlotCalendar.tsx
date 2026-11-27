import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { IconButton, Text } from "react-native-paper";
import {
  CALENDAR_MONTH_NAMES,
  getCalendarMonth,
  shiftCalendarMonth,
} from "../domain/calendar";
import type { CalendarActivity } from "../domain/plotActivity";
import { tokens } from "../theme/theme";
import { localCalendarDay } from "../utilities/activityDateInput";
import { useLocalCalendarDay } from "../utilities/useLocalCalendarDay";
import { CalendarMonthDays } from "./CalendarMonthDays";
import { CardActions, FormButton } from "./FormControls";
import { PlotActivityCard } from "./PlotActivityCard";

export type PlotCalendarData = {
  hasPlots: boolean;
  activities: (CalendarActivity & { plotName: string })[];
};

type CalendarView = { month: string; selectedDate?: string };

function todayView(): CalendarView {
  const today = localCalendarDay(new Date());
  return { month: today.slice(0, 7), selectedDate: today };
}

type Props = PlotCalendarData & {
  savedDate?: string;
  savedId?: string;
  onPlan: (date?: string) => void;
  onLaunch: (date?: string) => void;
  onLaunchPlanned: (activityId: string) => void;
};

export function PlotCalendar({
  hasPlots,
  activities,
  savedDate,
  savedId,
  onPlan,
  onLaunch,
  onLaunchPlanned,
}: Props) {
  const [{ month, selectedDate }, setView] = useState(todayView);
  const focusedSave = useRef<string | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      // Aplica o dia do salvamento uma vez. Voltar ou cancelar preserva a seleção.
      if (savedId && savedDate && focusedSave.current !== savedId) {
        focusedSave.current = savedId;
        setView({ month: savedDate.slice(0, 7), selectedDate: savedDate });
      }
    }, [savedDate, savedId]),
  );
  const today = useLocalCalendarDay();
  const { days, firstWeekday, selectedActivities, monthActivities, overdueActivities } =
    useMemo(() => getCalendarMonth(month, activities, today, selectedDate), [
      activities, month, today, selectedDate,
    ]);

  const previousMonth = shiftCalendarMonth(month, -1);
  const nextMonth = shiftCalendarMonth(month, 1);
  const monthTitle = `${CALENDAR_MONTH_NAMES[Number(month.slice(5)) - 1]} de ${month.slice(0, 4)}`;
  const activitySections = [
    { title: "Outras do mês", items: monthActivities },
    { title: "Atrasadas de outros meses", items: overdueActivities },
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
              <MaterialDesignIcons
                name="chevron-left"
                color={color}
                size={size}
              />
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
              <MaterialDesignIcons
                name="chevron-right"
                color={color}
                size={size}
              />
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
          <Text style={styles.empty}>
            Você ainda não possui talhões cadastrados.
          </Text>
        )}
      </View>

      <View style={styles.section}>
        <CardActions>
          <FormButton
            label="Lançar atividade"
            disabled={!hasPlots}
            onPress={() => onLaunch(selectedDate)}
          />
          <FormButton
            label="Planejar atividade"
            variant="secondary"
            disabled={!hasPlots}
            onPress={() => onPlan(selectedDate)}
          />
        </CardActions>
      </View>
      {hasPlots &&
        !selectedActivities.length &&
        !monthActivities.length &&
        !overdueActivities.length && (
          <Text>Nenhuma atividade pendente neste mês ou atrasada de outros meses.</Text>
        )}
      {hasPlots && selectedActivities.length > 0 && (
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">Atividades do dia</Text>
          {selectedActivities.map((activity) => (
            <PlotActivityCard
              key={activity.id}
              activity={activity}
              plotName={activity.plotName}
              localDay={today}
              statusOnRight
              onPress={() => onLaunchPlanned(activity.id)}
            />
          ))}
        </View>
      )}
      {hasPlots && activitySections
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
                statusOnRight
                onPress={
                  activity.status === "open"
                    ? () => onLaunchPlanned(activity.id)
                    : undefined
                }
              />
            ))}
          </View>
        ))}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: tokens.space.sm },
  empty: { textAlign: "center" },
  monthNavigation: { flexDirection: "row", alignItems: "center" },
  monthButton: {
    width: tokens.size.touch,
    height: tokens.size.touch,
    margin: 0,
  },
  monthTitle: { flex: 1, textAlign: "center" },
});
