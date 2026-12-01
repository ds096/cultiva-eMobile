import * as Crypto from "expo-crypto";
import { createMMKV } from "react-native-mmkv";
import {
  normalizePlanActivityInput,
  readStoredActivity,
} from "../domain/activity";
import type { PlanActivity, PlanActivityInput } from "../domain/activity";
import { normalizePlanInput } from "../domain/plan";
import type { Plan, PlanInput } from "../domain/plan";
import { normalizeEmail } from "../utilities/email";

type Storage = ReturnType<typeof createMMKV>;
let storage: Storage | null = null;

function getStorage(): Storage {
  if (storage === null) {
    storage = createMMKV({ id: "cultiva-e-planos" });
  }
  return storage;
}

function profileKey(email: string): string {
  const normalized = normalizeEmail(email);
  if (!normalized) throw new Error("Selecione um perfil.");
  return `plans:${encodeURIComponent(normalized)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Valida toda a lista antes de permitir qualquer alteração no documento.
function readPlan(value: unknown, profileEmail: string, legacy: boolean): Plan {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !value.id.trim() ||
    value.profileEmail !== profileEmail ||
    typeof value.name !== "string" ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    (value.description !== undefined && typeof value.description !== "string")
  ) {
    throw new Error("Plano armazenado inválido.");
  }
  const input = normalizePlanInput({
    name: value.name,
    description: value.description,
  });
  if (!Array.isArray(value.activities)) {
    throw new Error("Lista de atividades inválida.");
  }
  // Valida cada identidade e reaplica as regras de domínio aos dados persistidos.
  const activities: PlanActivity[] = value.activities.map(
    (activity: unknown) => {
      if (
        !isRecord(activity) ||
        typeof activity.id !== "string" ||
        !activity.id.trim()
      ) {
        throw new Error("Atividade armazenada inválida.");
      }
      return {
        id: activity.id,
        ...readStoredActivity(activity, legacy),
      };
    },
  );
  // IDs repetidos no mesmo plano impediriam identificar a atividade corretamente.
  if (
    new Set(activities.map((activity) => activity.id)).size !==
    activities.length
  ) {
    throw new Error("IDs de atividades duplicados.");
  }
  return {
    id: value.id,
    profileEmail,
    createdAt: value.createdAt,
    ...input,
    activities,
  };
}

function save(profileEmail: string, plans: Plan[]): void {
  getStorage().set(
    profileKey(profileEmail),
    JSON.stringify({ schemaVersion: 3, plans }),
  );
}

function assertUnique(
  plans: Plan[],
  input: PlanInput,
  exceptId?: string,
): void {
  const name = input.name.trim().toLowerCase();
  const description = (input.description?.trim() ?? "").toLowerCase();
  if (
    plans.some(
      (plan) =>
        plan.id !== exceptId &&
        plan.name.trim().toLowerCase() === name &&
        (plan.description?.trim() ?? "").toLowerCase() === description,
    )
  ) {
    throw new Error("Já existe um plano com este nome e descrição.");
  }
}

export const planRepository = {
  validateExport(
    profileEmail: string,
    document: Record<string, unknown>,
  ): void {
    if (!Array.isArray(document.plans)) throw new Error("Planos inválidos.");
    const plans = document.plans.map((item) =>
      readPlan(
        item,
        normalizeEmail(profileEmail),
        document.schemaVersion !== 3,
      ),
    );
    if (new Set(plans.map((item) => item.id)).size !== plans.length)
      throw new Error("Planos duplicados.");
  },
  list(profileEmail: string): Plan[] {
    const email = normalizeEmail(profileEmail);
    const raw = getStorage().getString(profileKey(email));
    if (raw === undefined) return [];
    let document: unknown;
    try {
      document = JSON.parse(raw);
    } catch {
      throw new Error("JSON dos planos inválido.");
    }
    if (!isRecord(document)) throw new Error("Documento de planos inválido.");
    if (
      document.schemaVersion !== 1 &&
      document.schemaVersion !== 2 &&
      document.schemaVersion !== 3
    )
      throw new Error("Versão do documento não suportada.");
    if (!Array.isArray(document.plans))
      throw new Error("Lista de planos inválida.");
    const plans = document.plans.map((value: unknown) =>
      readPlan(value, email, document.schemaVersion !== 3),
    );
    // IDs duplicados tornariam edição e exclusão ambíguas.
    if (new Set(plans.map((plan) => plan.id)).size !== plans.length) {
      throw new Error("IDs de planos duplicados.");
    }
    // Só substitui o documento antigo após validar todos os planos e atividades.
    if (document.schemaVersion === 1) {
      try {
        save(email, plans);
      } catch {
        throw new Error("Não foi possível migrar as datas dos planos.");
      }
    }
    return plans;
  },

  getById(profileEmail: string, id: string): Plan | undefined {
    return planRepository.list(profileEmail).find((plan) => plan.id === id);
  },

  create(profileEmail: string, input: PlanInput): Plan {
    return planRepository.createWithActivities(profileEmail, input, []);
  },

  // Valida o conjunto antes de uma única escrita do documento do perfil.
  createWithActivities(
    profileEmail: string,
    input: PlanInput,
    activities: readonly PlanActivityInput[],
  ): Plan {
    const email = normalizeEmail(profileEmail);
    const normalized = normalizePlanInput(input);
    if (!Array.isArray(activities))
      throw new Error("Lista de atividades inválida.");
    const normalizedActivities = activities.map(normalizePlanActivityInput);
    const plans = planRepository.list(email);
    assertUnique(plans, normalized);
    const activityIds = new Set(
      plans.flatMap((plan) => plan.activities.map((activity) => activity.id)),
    );
    const newActivities: PlanActivity[] = normalizedActivities.map(
      (activity) => {
        const id = Crypto.randomUUID();
        if (activityIds.has(id)) throw new Error("ID de atividade duplicado.");
        activityIds.add(id);
        return { id, ...activity };
      },
    );
    const id = Crypto.randomUUID();
    if (plans.some((plan) => plan.id === id))
      throw new Error("ID de plano duplicado.");
    const plan: Plan = {
      id,
      profileEmail: email,
      createdAt: new Date().toISOString(),
      activities: newActivities,
      ...normalized,
    };
    save(email, [...plans, plan]);
    return plan;
  },

  update(profileEmail: string, id: string, input: PlanInput): Plan {
    const email = normalizeEmail(profileEmail);
    const normalized = normalizePlanInput(input);
    const plans = planRepository.list(email);
    const index = plans.findIndex((plan) => plan.id === id);
    if (index === -1) throw new Error("Plano não encontrado.");
    assertUnique(plans, normalized, id);
    // Mantém identidade, data de criação e atividades ao editar nome e descrição.
    const plan: Plan = { ...plans[index], ...normalized };
    plans[index] = plan;
    save(email, plans);
    return plan;
  },

  // Salva o plano e todas as atividades em uma única escrita, após validar o conjunto.
  updateWithActivities(
    profileEmail: string,
    id: string,
    input: PlanInput,
    activities: readonly (PlanActivityInput & { id?: string })[],
  ): Plan {
    const email = normalizeEmail(profileEmail);
    const normalized = normalizePlanInput(input);
    if (!Array.isArray(activities))
      throw new Error("Lista de atividades inválida.");
    const plans = planRepository.list(email);
    const index = plans.findIndex((plan) => plan.id === id);
    if (index === -1) throw new Error("Plano não encontrado.");
    assertUnique(plans, normalized, id);
    const original = plans[index];
    const knownIds = new Set(
      plans.flatMap((plan) => plan.activities.map((item) => item.id)),
    );
    const usedIds = new Set<string>();
    const updatedActivities = activities.map((item) => {
      const fields = normalizePlanActivityInput(item);
      if (item.id !== undefined) {
        const previous = original.activities.find(
          (activity) => activity.id === item.id,
        );
        if (!previous || usedIds.has(item.id))
          throw new Error("Atividade inválida ou duplicada.");
        usedIds.add(item.id);
        return { ...previous, ...fields, notify: fields.notify };
      }
      const newId = Crypto.randomUUID();
      if (knownIds.has(newId) || usedIds.has(newId))
        throw new Error("ID de atividade duplicado.");
      usedIds.add(newId);
      return { id: newId, ...fields };
    });
    const plan: Plan = {
      ...original,
      ...normalized,
      activities: updatedActivities,
    };
    plans[index] = plan;
    save(email, plans);
    return plan;
  },

  // Valida a entrada, associa um novo ID e salva a lista atualizada do perfil.
  addActivity(
    profileEmail: string,
    planId: string,
    input: PlanActivityInput,
  ): PlanActivity {
    const email = normalizeEmail(profileEmail);
    const normalized = normalizePlanActivityInput(input);
    const plans = planRepository.list(email);
    const index = plans.findIndex((plan) => plan.id === planId);
    if (index === -1) throw new Error("Plano não encontrado.");
    // Verifica a colisão contra as atividades de todos os planos deste perfil.
    const id = Crypto.randomUUID();
    if (
      plans.some((plan) =>
        plan.activities.some((activity) => activity.id === id),
      )
    ) {
      throw new Error("ID de atividade duplicado.");
    }
    const activity: PlanActivity = { id, ...normalized };
    plans[index] = {
      ...plans[index],
      activities: [...plans[index].activities, activity],
    };
    save(email, plans);
    return activity;
  },

  // Substitui os dados editáveis, preservando o ID da atividade encontrada.
  updateActivity(
    profileEmail: string,
    planId: string,
    activityId: string,
    input: PlanActivityInput,
  ): PlanActivity {
    const email = normalizeEmail(profileEmail);
    const normalized = normalizePlanActivityInput(input);
    const plans = planRepository.list(email);
    const index = plans.findIndex((plan) => plan.id === planId);
    if (index === -1) throw new Error("Plano não encontrado.");
    const activities = plans[index].activities;
    const previous = activities.find((activity) => activity.id === activityId);
    if (!previous) throw new Error("Atividade não encontrada.");
    const updated: PlanActivity = { ...previous, ...normalized };
    plans[index] = {
      ...plans[index],
      activities: activities.map((activity) =>
        activity.id === activityId ? updated : activity,
      ),
    };
    save(email, plans);
    return updated;
  },

  // Remove somente a atividade-modelo do plano e grava a lista restante.
  removeActivity(
    profileEmail: string,
    planId: string,
    activityId: string,
  ): void {
    const email = normalizeEmail(profileEmail);
    const plans = planRepository.list(email);
    const index = plans.findIndex((plan) => plan.id === planId);
    if (index === -1) throw new Error("Plano não encontrado.");
    const activities = plans[index].activities;
    if (!activities.some((activity) => activity.id === activityId))
      throw new Error("Atividade não encontrada.");
    plans[index] = {
      ...plans[index],
      activities: activities.filter((activity) => activity.id !== activityId),
    };
    save(email, plans);
  },

  remove(profileEmail: string, id: string): void {
    const email = normalizeEmail(profileEmail);
    const plans = planRepository.list(email);
    if (!plans.some((plan) => plan.id === id))
      throw new Error("Plano não encontrado.");
    save(
      email,
      plans.filter((plan) => plan.id !== id),
    );
  },
};
