import { randomUUID } from "expo-crypto";
import { createMMKV } from "react-native-mmkv";
import {
  normalizeOptionalText,
  normalizePlanActivityInput,
  type PlanActivityInput,
} from "../domain/activity";
import {
  validateExecutionDate,
  type ActivityLaunch,
  type CalendarActivity,
  type PlotActivity,
} from "../domain/plotActivity";
import { localCalendarDay } from "../utilities/activityDateInput";
import { normalizeEmail } from "../utilities/email";
import { planRepository } from "./planRepository";
import { plotRepository } from "./plotRepository";

export type ImportPlotActivitiesCommand = Readonly<{
  id: string;
  plotId: string;
  planId: string;
  selection: readonly Readonly<{
    planActivityId: string;
    plannedStartDate?: string;
  }>[];
}>;

type ImportReceipt = Readonly<{
  id: string;
  plotId: string;
  count: number;
}>;

type Document = {
  activities: PlotActivity[];
  imports: ImportReceipt[];
  launches: ActivityLaunch[];
};

export class PlotActivityImportError extends Error {}
export class PlotActivitySaveError extends Error {}

type PlanActivityCommand = Readonly<{
  id: string;
  plotId: string;
  input: PlanActivityInput;
}>;

export type LaunchActivityCommand = Readonly<{
  id: string;
  executionDate: string;
  notes?: string;
}> &
  (
    | Readonly<{ kind: "planned"; activityId: string }>
    | Readonly<{ kind: "standalone"; plotId: string; name: string }>
  );

let storage: ReturnType<typeof createMMKV> | undefined;

function getStorage() {
  return (storage ??= createMMKV({ id: "cultiva-e-atividades-talhao" }));
}

function profileKey(email: string): string {
  const normalized = normalizeEmail(email);
  if (!normalized) throw new Error("Selecione um perfil.");
  return `plot-activities:${encodeURIComponent(normalized)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function readActivity(value: unknown, requireOrigin: boolean): PlotActivity {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.plotId) ||
    (value.status !== "open" && value.status !== "completed") ||
    (requireOrigin && value.origin === undefined)
  ) {
    throw new Error("Atividade do talhão armazenada inválida.");
  }
  let origin: PlotActivity["origin"];
  if (value.origin !== undefined) {
    const raw = value.origin;
    if (
      !isRecord(raw) ||
      !isId(raw.planId) ||
      !isId(raw.planActivityId) ||
      !isId(raw.importId)
    ) {
      throw new Error("Origem de atividade do talhão inválida.");
    }
    origin = {
      planId: raw.planId,
      planActivityId: raw.planActivityId,
      importId: raw.importId,
    };
  }
  return {
    ...normalizePlanActivityInput(value as unknown as PlanActivityInput),
    id: value.id,
    plotId: value.plotId,
    status: value.status,
    ...(origin && { origin }),
  };
}

function readLaunch(value: unknown): ActivityLaunch {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.activityId) ||
    (value.kind !== "planned" && value.kind !== "standalone") ||
    typeof value.executionDate !== "string" ||
    (value.notes !== undefined && typeof value.notes !== "string")
  ) {
    throw new Error("Lançamento armazenado inválido.");
  }
  return {
    id: value.id,
    activityId: value.activityId,
    kind: value.kind,
    // Um ajuste no relógio do aparelho não deve invalidar lançamentos salvos.
    executionDate: validateExecutionDate(value.executionDate),
    notes: normalizeOptionalText(value.notes),
  };
}

function readReceipt(value: unknown): ImportReceipt {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.plotId) ||
    typeof value.count !== "number" ||
    !Number.isSafeInteger(value.count) ||
    value.count < 1
  ) {
    throw new Error("Registro de importação inválido.");
  }
  return { id: value.id, plotId: value.plotId, count: value.count };
}

function readDocument(key: string): Document {
  const raw = getStorage().getString(key);
  if (raw === undefined) return { activities: [], imports: [], launches: [] };

  const document: unknown = JSON.parse(raw);
  if (
    !isRecord(document) ||
    (document.schemaVersion !== 1 && document.schemaVersion !== 2) ||
    !Array.isArray(document.activities) ||
    !Array.isArray(document.imports) ||
    (document.schemaVersion === 2 && !Array.isArray(document.launches))
  ) {
    throw new Error("Documento de atividades dos talhões inválido.");
  }
  // A versão 1 só tinha importações. A próxima escrita persiste a versão nova.
  const legacy = document.schemaVersion === 1;
  const activities = document.activities.map((value) =>
    readActivity(value, legacy),
  );
  const imports = document.imports.map(readReceipt);
  const launches =
    !legacy && Array.isArray(document.launches)
      ? document.launches.map(readLaunch)
      : [];
  const receipts = new Map(imports.map((receipt) => [receipt.id, receipt]));
  const byId = new Map(activities.map((activity) => [activity.id, activity]));
  const launchByActivity = new Map(
    launches.map((launch) => [launch.activityId, launch]),
  );
  if (
    receipts.size !== imports.length ||
    byId.size !== activities.length ||
    activities.some((activity) =>
      activity.origin
        ? receipts.get(activity.origin.importId)?.plotId !== activity.plotId
        : activity.status === "completed" && !launchByActivity.has(activity.id),
    )
  ) {
    throw new Error("Identidades de atividades ou importações inválidas.");
  }
  if (
    launchByActivity.size !== launches.length ||
    new Set(launches.map(({ id }) => id)).size !== launches.length ||
    launches.some((launch) => {
      const activity = byId.get(launch.activityId);
      return (
        activity?.status !== "completed" ||
        (launch.kind === "standalone" &&
          Boolean(activity.origin || activity.plannedStartDate))
      );
    })
  ) {
    throw new Error("Vínculos de lançamentos inválidos.");
  }
  return { activities, imports, launches };
}

function saveDocument(key: string, document: Document): void {
  getStorage().set(key, JSON.stringify({ schemaVersion: 2, ...document }));
}

function requirePlot(profileEmail: string, plotId: string): void {
  if (!plotRepository.findById(profileEmail, plotId)) {
    throw new PlotActivitySaveError(
      "O talhão não está disponível neste perfil.",
    );
  }
}

export const plotActivityRepository = {
  listByProfile(profileEmail: string): PlotActivity[] {
    return readDocument(profileKey(profileEmail)).activities;
  },

  list(profileEmail: string, plotId: string): PlotActivity[] {
    return plotActivityRepository
      .listByProfile(profileEmail)
      .filter((activity) => activity.plotId === plotId);
  },

  listForCalendar(profileEmail: string): CalendarActivity[] {
    const { activities, launches } = readDocument(profileKey(profileEmail));
    const standaloneDates = new Map(
      launches
        .filter(({ kind }) => kind === "standalone")
        .map(({ activityId, executionDate }) => [activityId, executionDate]),
    );
    return activities.map((activity) => ({
      ...activity,
      standaloneExecutionDate: standaloneDates.get(activity.id),
    }));
  },

  createPlanned(
    profileEmail: string,
    command: PlanActivityCommand,
  ): PlotActivity {
    const key = profileKey(profileEmail);
    const document = readDocument(key);
    if (!isId(command.id)) throw new Error("Identifique o planejamento.");
    const previous = document.activities.find(({ id }) => id === command.id);
    if (previous) {
      if (
        previous.plotId === command.plotId &&
        !previous.origin &&
        !document.launches.some(
          ({ activityId, kind }) =>
            activityId === previous.id && kind === "standalone",
        )
      )
        return previous;
      throw new PlotActivitySaveError(
        "O identificador do planejamento já está em uso.",
      );
    }
    requirePlot(profileEmail, command.plotId);
    const activity: PlotActivity = {
      ...normalizePlanActivityInput(command.input),
      id: command.id,
      plotId: command.plotId,
      status: "open",
    };
    document.activities.push(activity);
    saveDocument(key, document);
    return activity;
  },

  launch(profileEmail: string, command: LaunchActivityCommand): ActivityLaunch {
    const key = profileKey(profileEmail);
    const document = readDocument(key);
    if (!isId(command.id)) throw new Error("Identifique o lançamento.");
    const previous = document.launches.find(({ id }) => id === command.id);
    if (previous) {
      const matchesTarget =
        command.kind === "planned"
          ? previous.activityId === command.activityId
          : document.activities.some(
              ({ id, plotId }) =>
                id === previous.activityId && plotId === command.plotId,
            );
      if (previous.kind === command.kind && matchesTarget) return previous;
      throw new PlotActivitySaveError(
        "O identificador do lançamento já está em uso.",
      );
    }

    const executionDate = validateExecutionDate(
      command.executionDate,
      localCalendarDay(new Date()),
    );
    const notes = normalizeOptionalText(command.notes);
    let activityId: string;
    if (command.kind === "planned") {
      const index = document.activities.findIndex(
        ({ id }) => id === command.activityId,
      );
      const activity = document.activities[index];
      if (!activity)
        throw new PlotActivitySaveError(
          "A atividade não está disponível neste perfil.",
        );
      requirePlot(profileEmail, activity.plotId);
      if (activity.status === "completed") {
        throw new PlotActivitySaveError("Esta atividade já foi concluída.");
      }
      activityId = activity.id;
      document.activities[index] = { ...activity, status: "completed" };
    } else {
      requirePlot(profileEmail, command.plotId);
      activityId = randomUUID();
      if (document.activities.some(({ id }) => id === activityId)) {
        throw new Error("ID de atividade duplicado.");
      }
      document.activities.push({
        ...normalizePlanActivityInput({ name: command.name, notify: false }),
        id: activityId,
        plotId: command.plotId,
        status: "completed",
      });
    }
    const launch = {
      id: command.id,
      activityId,
      kind: command.kind,
      executionDate,
      notes,
    };
    // O MMKV recebe atividade e execução juntas para evitar conclusões parciais.
    document.launches.push(launch);
    saveDocument(key, document);
    return launch;
  },

  importFromPlan(
    profileEmail: string,
    command: ImportPlotActivitiesCommand,
  ): ImportReceipt {
    const key = profileKey(profileEmail);
    const { activities, imports, launches } = readDocument(key);
    if (!isId(command.id)) throw new Error("Identifique a importação.");

    // Uma tentativa já gravada é respondida mesmo que o modelo tenha mudado.
    const previous = imports.find((receipt) => receipt.id === command.id);
    if (previous) return previous;

    if (!plotRepository.findById(profileEmail, command.plotId)) {
      throw new PlotActivityImportError(
        "O talhão não está mais disponível. Atualize a seleção.",
      );
    }
    const plan = planRepository.getById(profileEmail, command.planId);
    if (!plan) {
      throw new PlotActivityImportError(
        "O plano não está mais disponível. Atualize a seleção.",
      );
    }
    if (command.selection.length === 0) {
      throw new PlotActivityImportError("Selecione pelo menos uma atividade.");
    }
    const models = new Map(plan.activities.map((model) => [model.id, model]));
    const selectedIds = new Set<string>();
    const allocatedIds = new Set(activities.map((activity) => activity.id));

    const copies: PlotActivity[] = command.selection.map((choice) => {
      const model = models.get(choice.planActivityId);
      if (!model || selectedIds.has(model.id)) {
        throw new PlotActivityImportError(
          "A seleção de atividades mudou. Atualize a seleção.",
        );
      }
      selectedIds.add(model.id);
      const id = randomUUID();
      if (allocatedIds.has(id)) throw new Error("ID de atividade duplicado.");
      allocatedIds.add(id);
      // Uma data ausente na seleção limpa a data sem alterar o modelo.
      return {
        ...normalizePlanActivityInput({
          ...model,
          plannedStartDate: choice.plannedStartDate,
        }),
        id,
        plotId: command.plotId,
        status: "open",
        origin: {
          planId: plan.id,
          planActivityId: model.id,
          importId: command.id,
        },
      };
    });
    const receipt = {
      id: command.id,
      plotId: command.plotId,
      count: copies.length,
    };

    // A gravação síncrona reúne recibo e cópias no mesmo documento.
    saveDocument(key, {
      activities: [...activities, ...copies],
      imports: [...imports, receipt],
      launches,
    });
    return receipt;
  },
};
