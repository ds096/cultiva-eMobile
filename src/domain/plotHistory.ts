import type { ActivityLaunch, PlotActivity } from "./plotActivity";
import type { PlotRevenue } from "./plotRevenue";

export type ActivityHistoryEntry = Readonly<{
  kind: "activity";
  id: string;
  activity: PlotActivity;
  launch?: ActivityLaunch;
  status: "Realizada" | "Realizada em atraso" | "Cancelada";
  date?: string;
}>;

type RevenueHistoryEntry = Readonly<{
  kind: "revenue";
  id: string;
  date: string;
  revenue: PlotRevenue;
}>;

export type HistoryEntry = ActivityHistoryEntry | RevenueHistoryEntry;

// O atraso é calculado por dias de calendário, sem considerar o horário de gravação.
export function buildPlotHistory(
  entries: readonly Readonly<{
    activity: PlotActivity;
    launch?: ActivityLaunch;
  }>[],
  revenues: readonly PlotRevenue[] = [],
): HistoryEntry[] {
  const activities = entries.map(
    ({ activity, launch }): ActivityHistoryEntry => {
      const cancelled = activity.status === "cancelled";
      const late =
        !cancelled &&
        launch?.kind === "planned" &&
        !!activity.plannedDate &&
        !!launch.executionDate &&
        launch.executionDate.slice(0, 10) > activity.plannedDate.slice(0, 10);
      return {
        kind: "activity",
        id: activity.id,
        activity,
        launch,
        status: cancelled
          ? "Cancelada"
          : late
            ? "Realizada em atraso"
            : "Realizada",
        date: cancelled ? activity.cancelledDate : launch?.executionDate,
      };
    },
  );
  const receipts = revenues.map((revenue): RevenueHistoryEntry => ({
    kind: "revenue",
    id: revenue.id,
    date: revenue.date,
    revenue,
  }));
  return [...activities, ...receipts].sort(
    (a, b) =>
      (b.date?.slice(0, 10) ?? "").localeCompare(a.date?.slice(0, 10) ?? "") ||
      a.id.localeCompare(b.id) ||
      a.kind.localeCompare(b.kind),
  );
}
