// Lista oficial: as const preserva cada nome como um valor literal do tipo.
export const ACTIVITY_CATEGORIES = [
  "Adubação e correção do solo",
  "Poda e manejo das plantas",
  "Controle de pragas e doenças",
  "Irrigação",
  "Plantio e replantio",
  "Colheita e pós-colheita",
  "Monitoramento e análises",
  "Outros",
] as const;

// Deriva os valores aceitos da própria lista, evitando mantê-los em dois lugares.
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

// A data do modelo pode ser preenchida mais tarde, durante a importação.
export type PlanActivityInput = Readonly<{
  category: ActivityCategory;
  plannedDate?: string;
  notes?: string;
  notify?: boolean;
}>;

type LegacyActivityFields = Readonly<{
  name?: string;
  description?: string;
  plannedStartDate?: string;
  estimatedDurationDays?: number;
}>;

export type PlanActivity = PlanActivityInput &
  LegacyActivityFields &
  Readonly<{ id: string }>;

// Apenas ausência e texto vazio viram undefined; outros tipos geram erro.
export function normalizeOptionalText(value?: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string")
    throw new Error("Texto da atividade inválido.");
  return value.trim() || undefined;
}

// Compara sem diferenciar maiúsculas e retorna o nome oficial da lista.
export function normalizeActivityCategory(
  category?: string,
): ActivityCategory | undefined {
  const normalized = normalizeOptionalText(category);
  if (normalized === undefined) return undefined;
  const match = ACTIVITY_CATEGORIES.find(
    (item) => item.toLowerCase() === normalized.toLowerCase(),
  );
  if (!match) throw new Error("Categoria da atividade inválida.");
  return match;
}

// Aceita o formato antigo e o UTC canônico, preservando o dia de calendário.
export function validateCalendarDate(value?: string): string | undefined {
  const date = normalizeOptionalText(value);
  if (date === undefined) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00\.000Z)?$/.exec(date);
  if (!match) throw new Error("Informe uma data válida no formato AAAA-MM-DD.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Fevereiro tem 29 dias em anos bissextos, respeitando a regra dos séculos.
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (
    year === 0 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > days[month - 1]
  ) {
    throw new Error("Informe uma data válida no formato AAAA-MM-DD.");
  }
  return `${match[1]}-${match[2]}-${match[3]}T00:00:00.000Z`;
}

export function requireActivityDate(value?: string): string {
  const date = validateCalendarDate(value);
  if (!date) throw new Error("Selecione a data da atividade.");
  return date;
}

export function requireActivityCategory(value?: string): ActivityCategory {
  const category = normalizeActivityCategory(value);
  if (!category) throw new Error("Selecione a categoria.");
  return category;
}

export function normalizePlanActivityInput(
  input: PlanActivityInput,
): PlanActivityInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("Atividade inválida.");
  }
  // O campo ausente permanece ausente em atividades anteriores.
  if (input.notify !== undefined && typeof input.notify !== "boolean") {
    throw new Error("Preferência de notificação inválida.");
  }
  return {
    category: requireActivityCategory(input.category),
    ...(input.notify !== undefined && { notify: input.notify }),
    plannedDate: validateCalendarDate(input.plannedDate),
    notes: normalizeOptionalText(input.notes),
  };
}

// Mantém os campos antigos na próxima escrita e projeta a data inicial como
// data única. Atividades antigas sem categoria entram em Outros.
export function readStoredActivity(
  value: Record<string, unknown>,
  legacy: boolean,
): PlanActivityInput & LegacyActivityFields {
  const {
    name,
    description,
    category,
    plannedStartDate,
    plannedDate,
    estimatedDurationDays,
    notes,
    notify,
  } = value;
  if (
    (legacy &&
      (typeof name !== "string" ||
        !name.trim() ||
        typeof notify !== "boolean")) ||
    (name !== undefined && typeof name !== "string") ||
    (description !== undefined && typeof description !== "string") ||
    (category !== undefined && typeof category !== "string") ||
    (plannedStartDate !== undefined && typeof plannedStartDate !== "string") ||
    (plannedDate !== undefined && typeof plannedDate !== "string") ||
    (estimatedDurationDays !== undefined &&
      (typeof estimatedDurationDays !== "number" ||
        !Number.isSafeInteger(estimatedDurationDays) ||
        estimatedDurationDays <= 0)) ||
    (notes !== undefined && typeof notes !== "string") ||
    (notify !== undefined && typeof notify !== "boolean")
  ) {
    throw new Error("Atividade armazenada inválida.");
  }
  const oldDate = validateCalendarDate(plannedStartDate);
  return {
    ...(name !== undefined && { name }),
    ...(description !== undefined && { description }),
    ...(plannedStartDate !== undefined && { plannedStartDate }),
    ...(estimatedDurationDays !== undefined && { estimatedDurationDays }),
    ...(notify !== undefined && { notify }),
    category: legacy
      ? (normalizeActivityCategory(category) ?? "Outros")
      : requireActivityCategory(category),
    plannedDate:
      validateCalendarDate(plannedDate) ?? (legacy ? oldDate : undefined),
    notes,
  };
}
