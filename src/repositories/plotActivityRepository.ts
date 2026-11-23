import { randomUUID } from "expo-crypto";
import { createMMKV } from "react-native-mmkv";
import {
  normalizePlanActivityInput,
  type PlanActivityInput,
} from "../domain/activity";
import type { PlotActivity } from "../domain/plotActivity";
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
};

export class PlotActivityImportError extends Error {}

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

function readActivity(value: unknown): PlotActivity {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.plotId) ||
    (value.status !== "open" && value.status !== "completed") ||
    !isRecord(value.origin) ||
    !isId(value.origin.planId) ||
    !isId(value.origin.planActivityId) ||
    !isId(value.origin.importId)
  ) {
    throw new Error("Atividade do talhão armazenada inválida.");
  }
  return {
    ...normalizePlanActivityInput(value as unknown as PlanActivityInput),
    id: value.id,
    plotId: value.plotId,
    status: value.status,
    origin: {
      planId: value.origin.planId,
      planActivityId: value.origin.planActivityId,
      importId: value.origin.importId,
    },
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
  if (raw === undefined) return { activities: [], imports: [] };

  const document: unknown = JSON.parse(raw);
  if (
    !isRecord(document) ||
    document.schemaVersion !== 1 ||
    !Array.isArray(document.activities) ||
    !Array.isArray(document.imports)
  ) {
    throw new Error("Documento de atividades dos talhões inválido.");
  }
  const activities = document.activities.map(readActivity);
  const imports = document.imports.map(readReceipt);
  const receipts = new Map(imports.map((receipt) => [receipt.id, receipt]));
  if (
    receipts.size !== imports.length ||
    new Set(activities.map((activity) => activity.id)).size !==
      activities.length ||
    activities.some(
      (activity) =>
        receipts.get(activity.origin.importId)?.plotId !== activity.plotId,
    )
  ) {
    throw new Error("Identidades de atividades ou importações inválidas.");
  }
  return { activities, imports };
}

export const plotActivityRepository = {
  listByProfile(profileEmail: string): PlotActivity[] {
    return readDocument(profileKey(profileEmail)).activities;
  },

  list(profileEmail: string, plotId: string): PlotActivity[] {
    return plotActivityRepository.listByProfile(profileEmail).filter(
      (activity) => activity.plotId === plotId,
    );
  },

  importFromPlan(
    profileEmail: string,
    command: ImportPlotActivitiesCommand,
  ): ImportReceipt {
    const key = profileKey(profileEmail);
    const { activities, imports } = readDocument(key);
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
    getStorage().set(
      key,
      JSON.stringify({
        schemaVersion: 1,
        activities: [...activities, ...copies],
        imports: [...imports, receipt],
      }),
    );
    return receipt;
  },
};
