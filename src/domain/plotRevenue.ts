import { validateCalendarDate } from "./activity";
import { normalizeSupplyDecimal } from "./supply";

export type PlotRevenueInput = Readonly<{
  amount: string;
  date: string;
  description?: string;
}>;

export type PlotRevenue = PlotRevenueInput &
  Readonly<{ id: string; plotId: string; createdAt: string }>;

export function normalizeRevenueAmount(value: string): string {
  const amount = normalizeSupplyDecimal(value, true);
  if (amount === "0") throw new Error("O valor deve ser maior que zero.");
  return amount;
}

// A data da receita representa o dia informado, separado do instante de gravação.
export function normalizeRevenueDate(value: string, localDay?: string): string {
  const date = validateCalendarDate(value);
  if (!date) throw new Error("Informe a data da receita.");
  if (localDay && date.slice(0, 10) > localDay) {
    throw new Error("A data da receita deve ser hoje ou anterior.");
  }
  return date;
}
