import { calculatePlannedEndDate, type PlanActivityInput } from "./activity";

export type PlotActivity = PlanActivityInput &
  Readonly<{
    id: string;
    plotId: string;
    status: "open" | "completed";
    origin: Readonly<{
      planId: string;
      planActivityId: string;
      importId: string;
    }>;
  }>;

// Compara dias de calendário. A data final no dia de hoje ainda está no prazo.
export function getPlotActivityStatus(
  activity: PlotActivity,
  localDay: string,
): "Em aberto" | "Atrasada" | "Concluída" {
  if (activity.status === "completed") return "Concluída";
  const end = calculatePlannedEndDate(
    activity.plannedStartDate,
    activity.estimatedDurationDays,
  );
  return end !== undefined && end < localDay ? "Atrasada" : "Em aberto";
}
