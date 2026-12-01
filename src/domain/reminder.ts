import type { PlotActivity } from "./plotActivity";

export type Reminder = {
  activityId: string;
  plannedDay: string;
  dueDay: string;
  date: Date;
  category: string;
  plotName: string;
};

// Dias de calendário são calculados em UTC; o disparo é construído na hora local.
export function buildReminders(
  activities: readonly (PlotActivity & { plotName: string })[],
  notifyAll: boolean,
  now: Date,
  days = 30,
): Reminder[] {
  const dayKey = (value: Date) =>
    `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  const today = dayKey(now);
  const dateDay = (day: string) => {
    const [year, month, date] = day.split("-").map(Number);
    const value = new Date(0);
    value.setUTCFullYear(year, month - 1, date);
    value.setUTCHours(0, 0, 0, 0);
    return value.getTime() / 86400000;
  };
  const result: Reminder[] = [];
  for (const activity of activities) {
    if (
      activity.status !== "open" ||
      !activity.plannedDate ||
      (!notifyAll && activity.notify !== true)
    )
      continue;
    const plannedDay = activity.plannedDate.slice(0, 10);
    const elapsed = dateDay(today) - dateDay(plannedDay);
    // Inclui o último ciclo vencido para permitir aviso ao ativar após as 8h.
    const firstOffset = elapsed < 0 ? 0 : Math.floor(elapsed / 4) * 4;
    for (let offset = firstOffset; ; offset += 4) {
      const candidate = dateDay(plannedDay) + offset;
      if (candidate >= dateDay(today) + days || candidate > dateDay("9999-12-31")) break;
      const day = new Date(candidate * 86400000)
        .toISOString()
        .slice(0, 10);
      const [year, month, date] = day.split("-").map(Number);
      const fireAt = new Date(0);
      fireAt.setFullYear(year, month - 1, date);
      fireAt.setHours(8, 0, 0, 0);
      result.push({
        activityId: activity.id,
        plannedDay,
        dueDay: day,
        date: fireAt,
        category: activity.category,
        plotName: activity.plotName,
      });
    }
  }
  return result;
}
