import { decimal, hundredths } from "./activityCost";
import type { HistoryEntry } from "./plotHistory";

export function buildPlotReport(entries: readonly HistoryEntry[]) {
  let revenue = BigInt(0);
  let expenses = BigInt(0);
  let hasRecordedAmounts = false;
  let missingCosts = 0;
  const byCategory = new Map<string, bigint>();

  // Usa o custo congelado no lançamento, sem consultar preços atuais de insumos.
  for (const entry of entries) {
    if (entry.kind === "revenue") {
      revenue += hundredths(entry.revenue.amount);
      hasRecordedAmounts = true;
      continue;
    }
    if (entry.status === "Cancelada") continue;
    const cost = entry.launch?.costs?.total;
    if (cost === undefined) {
      missingCosts++;
      continue;
    }
    const cents = hundredths(cost);
    expenses += cents;
    hasRecordedAmounts = true;
    if (cents > BigInt(0)) {
      const category = entry.activity.category;
      byCategory.set(category, (byCategory.get(category) ?? BigInt(0)) + cents);
    }
  }

  const categories = [...byCategory].map(([category, cents]) => ({
    category,
    cents,
  }));
  categories.sort((a, b) =>
    a.cents === b.cents
      ? a.category.localeCompare(b.category, "pt-BR")
      : a.cents > b.cents
        ? -1
        : 1,
  );
  return {
    revenue: decimal(revenue),
    expenses: decimal(expenses),
    balance: decimal(revenue - expenses),
    hasRecordedAmounts,
    missingCosts,
    expensesByCategory: categories.map(({ category, cents }) => ({
      category,
      cost: decimal(cents),
    })),
  };
}
