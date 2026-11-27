import type { ActivityLaunch, PlotActivity } from "./plotActivity";

export type HistoryEntry = Readonly<{
  activity: PlotActivity;
  launch?: ActivityLaunch;
  status: "Realizada" | "Realizada em atraso" | "Cancelada";
  date?: string;
}>;

// O atraso é calculado por dias de calendário, sem considerar o horário de gravação.
export function buildPlotHistory(
  entries: readonly Readonly<{
    activity: PlotActivity;
    launch?: ActivityLaunch;
  }>[],
): HistoryEntry[] {
  return entries
    .map(({ activity, launch }): HistoryEntry => {
      const cancelled = activity.status === "cancelled";
      const late =
        !cancelled &&
        launch?.kind === "planned" &&
        !!activity.plannedDate &&
        !!launch.executionDate &&
        launch.executionDate.slice(0, 10) > activity.plannedDate.slice(0, 10);
      return {
        activity,
        launch,
        status: cancelled
          ? "Cancelada"
          : late
            ? "Realizada em atraso"
            : "Realizada",
        date: cancelled ? activity.cancelledDate : launch?.executionDate,
      };
    })
    .sort((a, b) => {
      if (!a.date && b.date) return 1;
      if (a.date && !b.date) return -1;
      return (
        (b.date ?? "").localeCompare(a.date ?? "") ||
        a.activity.id.localeCompare(b.activity.id)
      );
    });
}
