import { randomUUID } from "expo-crypto";
import { createMMKV } from "react-native-mmkv";
import {
  normalizeOptionalText,
  normalizePlanActivityInput,
  readStoredActivity,
  requireActivityCategory,
  requireActivityDate,
  validateCalendarDate,
  type ActivityCategory,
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
import { emitRemindersChanged } from "../utilities/reminderEvents";
import { planRepository } from "./planRepository";
import { plotRepository } from "./plotRepository";
import {
  calculateLaunchCosts,
  calculateSupplyCost,
  snapshotUsedSupply,
  type UsedSupply,
} from "../domain/activityCost";
import { supplyRepository } from "./supplyRepository";
import { normalizeSupplyDecimal, type Supply } from "../domain/supply";

export type ImportPlotActivitiesCommand = Readonly<{
  id: string;
  plotId: string;
  planId: string;
  selection: readonly Readonly<{
    planActivityId: string;
    plannedDate: string;
  }>[];
}>;

type ImportReceipt = Readonly<{
  id: string;
  plotId: string;
  count: number;
  firstDate?: string;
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
  laborCost?: string;
  supplies?: readonly Readonly<{ supplyId: string; quantity: string }>[];
}> &
  (
    | Readonly<{ kind: "planned"; activityId: string }>
    | Readonly<{
        kind: "standalone";
        plotId: string;
        category: ActivityCategory;
      }>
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

function readActivity(value: unknown, version: number): PlotActivity {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.plotId) ||
    (value.status !== "open" &&
      value.status !== "completed" &&
      !(version >= 3 && value.status === "cancelled")) ||
    (version === 1 && value.origin === undefined)
  ) {
    throw new Error("Atividade do talhão armazenada inválida.");
  }
  if (
    value.cancelledDate !== undefined &&
    (version < 5 ||
      value.status !== "cancelled" ||
      typeof value.cancelledDate !== "string" ||
      validateCalendarDate(value.cancelledDate) !== value.cancelledDate)
  ) {
    throw new Error("Data de cancelamento inválida.");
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
    ...readStoredActivity(value, version < 3),
    id: value.id,
    plotId: value.plotId,
    status: value.status,
    ...(value.cancelledDate !== undefined && {
      cancelledDate: value.cancelledDate as string,
    }),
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
    (value.createdAt !== undefined &&
      (typeof value.createdAt !== "string" ||
        !Number.isFinite(Date.parse(value.createdAt)))) ||
    (value.notes !== undefined && typeof value.notes !== "string")
  ) {
    throw new Error("Lançamento armazenado inválido.");
  }
  let costs: ActivityLaunch["costs"];
  if (value.costs !== undefined) {
    const raw = value.costs;
    if (
      !isRecord(raw) ||
      !Array.isArray(raw.supplies) ||
      typeof raw.total !== "string" ||
      (raw.laborCost !== undefined && typeof raw.laborCost !== "string") ||
      raw.supplies.some(
        (item: unknown) =>
          !isRecord(item) ||
          [
            item.supplyId,
            item.name,
            item.unit,
            item.acquiredQuantity,
            item.acquiredCost,
            item.quantity,
            item.cost,
          ].some((field) => typeof field !== "string"),
      )
    ) {
      throw new Error("Custos armazenados inválidos.");
    }
    costs = calculateLaunchCosts(
      raw.laborCost as string | undefined,
      raw.supplies as UsedSupply[],
    );
    if (costs.total !== raw.total || costs.laborCost !== raw.laborCost)
      throw new Error("Custos armazenados inválidos.");
  }
  const revisions = value.revisions;
  if (revisions !== undefined && !Array.isArray(revisions))
    throw new Error("Revisões do lançamento inválidas.");
  const parsedRevisions = revisions?.map((revision: unknown) => {
    if (
      !isRecord(revision) ||
      typeof revision.savedAt !== "string" ||
      !Number.isFinite(Date.parse(revision.savedAt)) ||
      (revision.operationId !== undefined && !isId(revision.operationId)) ||
      revision.revisions !== undefined
    )
      throw new Error("Revisão do lançamento inválida.");
    const parsed = readLaunch({
      ...revision,
      id: value.id,
      activityId: value.activityId,
      kind: value.kind,
    });
    return {
      executionDate: parsed.executionDate,
      notes: parsed.notes,
      costs: parsed.costs,
      savedAt: revision.savedAt,
      ...(revision.category !== undefined && {
        category: requireActivityCategory(revision.category as string),
      }),
      ...(revision.operationId !== undefined && {
        operationId: revision.operationId as string,
      }),
    };
  });
  return {
    id: value.id,
    activityId: value.activityId,
    kind: value.kind,
    // Um ajuste no relógio do aparelho não deve invalidar lançamentos salvos.
    executionDate: validateExecutionDate(value.executionDate),
    createdAt: value.createdAt,
    notes: normalizeOptionalText(value.notes),
    ...(costs && { costs }),
    ...(parsedRevisions && { revisions: parsedRevisions }),
  };
}

function readReceipt(value: unknown): ImportReceipt {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.plotId) ||
    typeof value.count !== "number" ||
    !Number.isSafeInteger(value.count) ||
    value.count < 1 ||
    (value.firstDate !== undefined && typeof value.firstDate !== "string")
  ) {
    throw new Error("Registro de importação inválido.");
  }
  return {
    id: value.id,
    plotId: value.plotId,
    count: value.count,
    firstDate: validateCalendarDate(value.firstDate),
  };
}

function readDocument(key: string): Document {
  const raw = getStorage().getString(key);
  if (raw === undefined) return { activities: [], imports: [], launches: [] };

  const document: unknown = JSON.parse(raw);
  const version = isRecord(document) ? document.schemaVersion : undefined;
  if (
    !isRecord(document) ||
    (version !== 1 &&
      version !== 2 &&
      version !== 3 &&
      version !== 4 &&
      version !== 5 &&
      version !== 6) ||
    !Array.isArray(document.activities) ||
    !Array.isArray(document.imports) ||
    (version !== 1 && !Array.isArray(document.launches))
  ) {
    throw new Error("Documento de atividades dos talhões inválido.");
  }
  // A versão 1 só tinha importações. A próxima escrita persiste a versão nova.
  const activities = document.activities.map((value) =>
    readActivity(value, version),
  );
  const imports = document.imports.map(readReceipt);
  const launches =
    version !== 1 && Array.isArray(document.launches)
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
          Boolean(activity.origin || activity.plannedDate))
      );
    })
  ) {
    throw new Error("Vínculos de lançamentos inválidos.");
  }
  return { activities, imports, launches };
}

function saveDocument(key: string, document: Document): void {
  getStorage().set(key, JSON.stringify({ schemaVersion: 6, ...document }));
  emitRemindersChanged();
}

function requirePlot(profileEmail: string, plotId: string): void {
  if (!plotRepository.findById(profileEmail, plotId)) {
    throw new PlotActivitySaveError(
      "O talhão não está disponível neste perfil.",
    );
  }
}

export const plotActivityRepository = {
  // A leitura valida vínculos sem gravar ou migrar o documento.
  validateExport(profileEmail: string): void {
    readDocument(profileKey(profileEmail));
  },
  updateLaunch(
    profileEmail: string,
    command: {
      plotId: string;
      launchId: string;
      executionDate: string;
      laborCost?: string;
      supplies: readonly UsedSupply[];
      expected: ActivityLaunch;
      operationId: string;
      category: ActivityCategory;
      confirmedUnits?: Readonly<Record<string, string>>;
      expectedSupplies?: readonly Readonly<{
        id: string;
        supply: Supply | null;
      }>[];
    },
  ): ActivityLaunch {
    const key = profileKey(profileEmail);
    const document = readDocument(key);
    requirePlot(profileEmail, command.plotId);
    const index = document.launches.findIndex(
      (item) => item.id === command.launchId,
    );
    const previous = document.launches[index];
    const activity =
      previous &&
      document.activities.find((item) => item.id === previous.activityId);
    if (
      !previous ||
      !activity ||
      activity.plotId !== command.plotId ||
      activity.status !== "completed"
    )
      throw new PlotActivitySaveError(
        "O lançamento não está disponível neste talhão.",
      );
    if (!isId(command.operationId))
      throw new PlotActivitySaveError("Identifique a alteração.");
    // Uma tentativa repetida após perda de confirmação usa a mesma operação.
    if (
      previous.revisions?.some(
        (revision) => revision.operationId === command.operationId,
      )
    )
      return previous;
    if (JSON.stringify(previous) !== JSON.stringify(command.expected))
      throw new PlotActivitySaveError(
        "O lançamento foi alterado. Volte ao histórico e abra novamente.",
      );
    const category = requireActivityCategory(command.category);
    if (previous.kind === "planned" && category !== activity.category)
      throw new PlotActivitySaveError(
        "A categoria planejada não pode ser alterada no lançamento.",
      );
    const executionDate = validateExecutionDate(
      command.executionDate,
      localCalendarDay(new Date()),
    );
    // Reconsulta o cadastro ao salvar para evitar valores desatualizados.
    const available = command.supplies.length
      ? supplyRepository.list(profileEmail)
      : [];
    if (
      command.expectedSupplies?.some(
        ({ id, supply }) =>
          JSON.stringify(available.find((item) => item.id === id) ?? null) !==
          JSON.stringify(supply),
      )
    )
      throw new PlotActivitySaveError(
        "Um insumo foi alterado. Volte ao histórico e abra novamente para revisar os valores.",
      );
    const snapshots = command.supplies.map((item) => {
      const quantity = normalizeSupplyDecimal(item.quantity || "0", true);
      const original = previous.costs?.supplies.find(
        (supply) => supply.supplyId === item.supplyId,
      );
      const current = available.find((supply) => supply.id === item.supplyId);
      if (!original && current?.exhausted)
        throw new PlotActivitySaveError("Um insumo selecionado está esgotado.");
      if (
        original &&
        current &&
        original.unit !== current.unit &&
        command.confirmedUnits?.[item.supplyId] !== current.unit
      )
        throw new PlotActivitySaveError(
          `Confirme a quantidade de ${current.name} na unidade ${current.unit}.`,
        );
      const source = current ? snapshotUsedSupply(current, quantity) : original;
      if (!source)
        throw new PlotActivitySaveError("Um insumo não está disponível.");
      return {
        ...source,
        quantity,
        cost: calculateSupplyCost(
          source.acquiredQuantity,
          source.acquiredCost,
          quantity,
        ),
      };
    });
    const calculated = calculateLaunchCosts(command.laborCost, snapshots);
    const costs =
      !previous.costs &&
      command.laborCost === undefined &&
      snapshots.length === 0
        ? undefined
        : calculated;
    if (
      executionDate === previous.executionDate &&
      category === activity.category &&
      JSON.stringify(costs) === JSON.stringify(previous.costs)
    )
      return previous;
    const updated: ActivityLaunch = {
      ...previous,
      executionDate,
      costs,
      revisions: [
        ...(previous.revisions ?? []),
        {
          executionDate: previous.executionDate,
          category: activity.category,
          notes: previous.notes,
          costs: previous.costs,
          savedAt: new Date().toISOString(),
          operationId: command.operationId,
        },
      ],
    };
    document.launches[index] = updated;
    if (category !== activity.category) {
      const activityIndex = document.activities.findIndex(
        (item) => item.id === activity.id,
      );
      document.activities[activityIndex] = { ...activity, category };
    }
    saveDocument(key, document);
    return updated;
  },
  listByProfile(profileEmail: string): PlotActivity[] {
    return readDocument(profileKey(profileEmail)).activities;
  },

  list(profileEmail: string, plotId: string): PlotActivity[] {
    return plotActivityRepository
      .listByProfile(profileEmail)
      .filter((activity) => activity.plotId === plotId);
  },

  // Reúne dados do mesmo documento antes de projetar o histórico do talhão.
  listHistory(profileEmail: string, plotId: string) {
    const { activities, launches } = readDocument(profileKey(profileEmail));
    const byActivity = new Map(
      launches.map((launch) => [launch.activityId, launch]),
    );
    return activities
      .filter(
        (activity) => activity.plotId === plotId && activity.status !== "open",
      )
      .map((activity) => ({ activity, launch: byActivity.get(activity.id) }));
  },

  listForCalendar(profileEmail: string): CalendarActivity[] {
    const { activities, launches } = readDocument(profileKey(profileEmail));
    const standaloneLaunches = new Map(
      launches
        .filter(({ kind }) => kind === "standalone")
        .map((launch) => [launch.activityId, launch]),
    );
    return activities
      .filter(({ status }) => status !== "cancelled")
      .map((activity) => {
        const launch = standaloneLaunches.get(activity.id);
        return {
          ...activity,
          notes: launch?.notes ?? activity.notes,
          standaloneExecutionDate: launch?.executionDate,
        };
      });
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
      plannedDate: requireActivityDate(command.input.plannedDate),
      id: command.id,
      plotId: command.plotId,
      status: "open",
    };
    document.activities.push(activity);
    saveDocument(key, document);
    return activity;
  },

  cancel(profileEmail: string, activityId: string): void {
    const key = profileKey(profileEmail);
    const document = readDocument(key);
    const index = document.activities.findIndex(({ id }) => id === activityId);
    const activity = document.activities[index];
    if (!activity) {
      throw new PlotActivitySaveError(
        "A atividade não está disponível neste perfil.",
      );
    }
    requirePlot(profileEmail, activity.plotId);
    if (activity.status === "cancelled") return;
    if (activity.status === "completed") {
      throw new PlotActivitySaveError("Esta atividade já foi concluída.");
    }
    // Uma única escrita conserva identidade e origem e não cria lançamento.
    document.activities[index] = {
      ...activity,
      status: "cancelled",
      cancelledDate: validateCalendarDate(localCalendarDay(new Date())),
    };
    saveDocument(key, document);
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

    const now = new Date();
    const executionDate = validateExecutionDate(
      command.executionDate,
      localCalendarDay(now),
    );
    const notes = normalizeOptionalText(command.notes);
    let costs: ActivityLaunch["costs"];
    try {
      const choices = command.supplies ?? [];
      const available = choices.length
        ? supplyRepository.list(profileEmail)
        : [];
      const used = choices.map(({ supplyId, quantity }) => {
        const supply = available.find(
          (item) => item.id === supplyId && !item.exhausted,
        );
        if (!supply)
          throw new Error(
            "Um insumo selecionado não está disponível. Revise a seleção.",
          );
        return snapshotUsedSupply(supply, quantity);
      });
      costs = calculateLaunchCosts(command.laborCost, used);
    } catch (error) {
      throw new PlotActivitySaveError(
        error instanceof Error
          ? error.message
          : "Não foi possível calcular os custos.",
      );
    }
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
      if (activity.status === "cancelled") {
        throw new PlotActivitySaveError("Esta atividade foi cancelada.");
      }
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
        category: requireActivityCategory(command.category),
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
      createdAt: now.toISOString(),
      notes,
      costs,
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
      return {
        category: requireActivityCategory(model.category),
        notes: model.notes ?? model.description,
        ...(model.notify !== undefined && { notify: model.notify }),
        plannedDate: requireActivityDate(choice.plannedDate),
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
      firstDate: copies.map(({ plannedDate }) => plannedDate).sort()[0],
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
