import { calculatePlannedEndDate } from "./activity";
import { getPlotActivityStatus, type CalendarActivity } from "./plotActivity";

export type CalendarDay<T> = {
  date: string;
  activities: T[];
};

function firstDayOfMonth(month: string): Date {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(0);
  // setUTCFullYear preserva os anos de 0001 a 0099 e evita dias de 23 ou 25 horas.
  date.setUTCFullYear(year, monthNumber - 1, 1);
  return date;
}

export function shiftCalendarMonth(
  month: string,
  offset: -1 | 1,
): string | undefined {
  const date = firstDayOfMonth(month);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999 ? date.toISOString().slice(0, 7) : undefined;
}

export function getCalendarMonth<T extends CalendarActivity>(
  month: string,
  activities: readonly T[],
  localDay: string,
): {
  firstWeekday: number;
  days: CalendarDay<T>[];
  monthActivities: T[];
  overdueActivities: T[];
} {
  const first = firstDayOfMonth(month);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const firstDay = `${month}-01`;
  const lastDay = last.toISOString().slice(0, 10);

  const overdueActivities: T[] = [];
  // Só os períodos que cruzam o mês entram na grade. Atrasos anteriores entram na lista.
  const periods = activities.flatMap((activity) => {
    if (activity.standaloneExecutionDate) {
      const date = activity.standaloneExecutionDate.slice(0, 10);
      return date >= firstDay && date <= lastDay
        ? [{ activity, start: date, end: date }]
        : [];
    }
    const start = activity.plannedStartDate?.slice(0, 10);
    if (!start || start > lastDay) return [];
    const end =
      calculatePlannedEndDate(start, activity.estimatedDurationDays) ?? start;
    if (end >= firstDay) return [{ activity, start, end }];
    if (getPlotActivityStatus(activity, localDay) === "Atrasada") {
      overdueActivities.push(activity);
    }
    return [];
  });

  const days = Array.from({ length: last.getUTCDate() }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, "0")}`;
    return {
      date,
      activities: periods
        .filter(({ start, end }) => start <= date && date <= end)
        .map(({ activity }) => activity),
    };
  });

  return {
    firstWeekday: first.getUTCDay(),
    days,
    // Cada atividade aparece uma vez na lista, mesmo que ocupe vários dias.
    monthActivities: periods.map(({ activity }) => activity),
    overdueActivities,
  };
}
