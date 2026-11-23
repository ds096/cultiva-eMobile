import {
  calculatePlannedEndDate,
  validatePlannedStartDate,
  type PlanActivityInput,
} from "./activity";

export type PlotActivity = PlanActivityInput &
  Readonly<{
    id: string;
    plotId: string;
    status: "open" | "completed";
    origin?: Readonly<{
      planId: string;
      planActivityId: string;
      importId: string;
    }>;
  }>;

export type ActivityLaunch = Readonly<{
  id: string;
  activityId: string;
  kind: "planned" | "standalone";
  executionDate: string;
  notes?: string;
}>;

export type CalendarActivity = PlotActivity & {
  standaloneExecutionDate?: string;
};

// Execução é um dia de calendário. O instante atual só define o dia local limite.
export function validateExecutionDate(
  value: string,
  localDay?: string,
): string {
  const date = validatePlannedStartDate(value);
  if (!date) throw new Error("Informe a data de execução.");
  if (localDay && date.slice(0, 10) > localDay) {
    throw new Error("A data de execução deve ser hoje ou anterior.");
  }
  return date;
}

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
