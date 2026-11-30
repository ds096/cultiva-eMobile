import {
  validateCalendarDate,
  type ActivityCategory,
  type PlanActivity,
} from "./activity";
import type { LaunchCosts } from "./activityCost";

export type PlotActivity = PlanActivity &
  Readonly<{
    plotId: string;
    status: "open" | "completed" | "cancelled";
    cancelledDate?: string;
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
  createdAt?: string;
  notes?: string;
  costs?: LaunchCosts;
  revisions?: readonly LaunchRevision[];
}>;

export type LaunchRevision = Readonly<{
  category?: ActivityCategory;
  executionDate: string;
  notes?: string;
  costs?: LaunchCosts;
  savedAt: string;
  operationId?: string;
}>;

export type CalendarActivity = PlotActivity & {
  standaloneExecutionDate?: string;
};

// Execução é um dia de calendário. O instante atual só define o dia local limite.
export function validateExecutionDate(
  value: string,
  localDay?: string,
): string {
  const date = validateCalendarDate(value);
  if (!date) throw new Error("Informe a data de execução.");
  if (localDay && date.slice(0, 10) > localDay) {
    throw new Error("A data de execução deve ser hoje ou anterior.");
  }
  return date;
}

// A situação de atraso muda só na virada do dia local.
export function getPlotActivityStatus(
  activity: PlotActivity,
  localDay: string,
): "Em aberto" | "Atrasada" | "Concluída" | "Cancelada" {
  if (activity.status === "completed") return "Concluída";
  if (activity.status === "cancelled") return "Cancelada";
  const day = activity.plannedDate?.slice(0, 10);
  return day && day < localDay ? "Atrasada" : "Em aberto";
}

// Datas de calendário podem ser comparadas pelo dia; registros antigos sem data ficam ao final.
export function orderPlotActivities(
  activities: readonly PlotActivity[],
): PlotActivity[] {
  return [...activities].sort((a, b) => {
    const first = a.plannedDate?.slice(0, 10);
    const second = b.plannedDate?.slice(0, 10);
    if (!first && second) return 1;
    if (first && !second) return -1;
    return (
      (first ?? "").localeCompare(second ?? "") ||
      a.category.localeCompare(b.category, "pt-BR", { sensitivity: "base" }) ||
      a.id.localeCompare(b.id)
    );
  });
}
