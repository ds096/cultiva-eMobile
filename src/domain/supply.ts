import { validateCalendarDate } from "./activity";

// Cada unidade representa o valor cadastrado; não há conversão automática.
export const SUPPLY_UNITS = ["kg", "g", "L", "mL", "un."] as const;
export type SupplyUnit = (typeof SUPPLY_UNITS)[number];

export type SupplyInput = Readonly<{
  name: string;
  quantity: string;
  unit: SupplyUnit;
  totalCost: string;
  notes?: string;
  purchaseDate: string;
}>;

type StoredSupplyInput = Omit<SupplyInput, "purchaseDate"> &
  Readonly<{ purchaseDate?: string }>;

export type Supply = StoredSupplyInput &
  Readonly<{
    id: string;
    profileEmail: string;
    createdAt: string;
    exhausted: boolean;
    revisions?: readonly SupplyRevision[];
  }>;

export type SupplyRevision = StoredSupplyInput &
  Readonly<{ exhausted: boolean; savedAt: string }>;

// Normaliza como texto para não perder precisão usando ponto flutuante.
export function normalizeSupplyDecimal(
  value: string,
  allowZero: boolean,
): string {
  if (typeof value !== "string")
    throw new Error("Informe um valor decimal válido.");
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match)
    throw new Error(
      "Informe um valor com até duas casas decimais, sem separador de milhares.",
    );
  const integer = match[1].replace(/^0+(?=\d)/, "");
  const fraction = (match[2] || "").replace(/0+$/, "");
  const normalized = fraction ? `${integer}.${fraction}` : integer;
  if (!allowZero && normalized === "0")
    throw new Error("A quantidade deve ser maior que zero.");
  return normalized;
}

// Verifica campos obrigatórios antes de qualquer escrita no armazenamento.
export function normalizeStoredSupplyInput(
  input: StoredSupplyInput,
): StoredSupplyInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("Insumo inválido.");
  }
  if (typeof input.name !== "string" || !input.name.trim()) {
    throw new Error("Informe o nome do insumo.");
  }
  if (!SUPPLY_UNITS.some((unit) => unit === input.unit)) {
    throw new Error("Informe uma unidade de medida válida.");
  }
  if (input.notes !== undefined && typeof input.notes !== "string") {
    throw new Error("Observação do insumo inválida.");
  }
  const notes = input.notes?.trim();
  const purchaseDate = validateCalendarDate(input.purchaseDate);
  return {
    name: input.name.trim(),
    quantity: normalizeSupplyDecimal(input.quantity, false),
    unit: input.unit,
    totalCost: normalizeSupplyDecimal(input.totalCost, true),
    ...(notes ? { notes } : {}),
    ...(purchaseDate ? { purchaseDate } : {}),
  };
}

// Novos cadastros exigem a data; registros antigos podem não possuí-la.
export function normalizeSupplyInput(input: SupplyInput): SupplyInput {
  const normalized = normalizeStoredSupplyInput(input);
  if (!normalized.purchaseDate) throw new Error("Selecione a data da compra.");
  return { ...normalized, purchaseDate: normalized.purchaseDate };
}
