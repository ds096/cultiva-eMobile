import { getPlotActivityStatus, type CalendarActivity } from "./plotActivity";

export type CalendarDay<T> = {
  date: string;
  activities: T[];
  pendingCount: number;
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

export const CALENDAR_MONTH_NAMES = [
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

export function getMonthDays(month: string) {
  const first = firstDayOfMonth(month);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return {
    firstWeekday: first.getUTCDay(),
    dates: Array.from(
      { length: last.getUTCDate() },
      (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`,
    ),
  };
}

function activityDay(activity: CalendarActivity) {
  return (activity.standaloneExecutionDate ?? activity.plannedDate)?.slice(
    0,
    10,
  );
}

export function getCalendarMonth<T extends CalendarActivity>(
  month: string,
  activities: readonly T[],
  localDay: string,
  selectedDate?: string,
) {
  const { firstWeekday, dates } = getMonthDays(month);
  const byDay = new Map<string, T[]>();
  const pending: { activity: T; date: string }[] = [];
  const completed: { activity: T; date: string }[] = [];

  for (const activity of activities) {
    if (activity.status === "cancelled") continue;
    const date = activityDay(activity);
    if (!date) continue;
    const inMonth = date.startsWith(month + "-");
    if (inMonth) {
      const entries = byDay.get(date) ?? [];
      entries.push(activity);
      byDay.set(date, entries);
    }
    if (activity.status === "completed") {
      if (inMonth) completed.push({ activity, date });
    } else if (
      inMonth ||
      getPlotActivityStatus(activity, localDay) === "Atrasada"
    ) {
      // Atrasos aparecem em qualquer mês, mas só marcam a própria data.
      pending.push({ activity, date });
    }
  }

  function order(entries: typeof pending) {
    return entries
      .sort(
        (a, b) =>
          Number(b.date === selectedDate) - Number(a.date === selectedDate) ||
          a.date.localeCompare(b.date) ||
          a.activity.id.localeCompare(b.activity.id),
      )
      .map(({ activity }) => activity);
  }

  const days = dates.map((date) => {
    const entries = byDay.get(date) ?? [];
    return {
      date,
      activities: entries,
      pendingCount: entries.filter(({ status }) => status === "open").length,
    };
  });

  return {
    firstWeekday,
    days,
    pendingActivities: order(pending),
    completedActivities: order(completed),
  };
}
