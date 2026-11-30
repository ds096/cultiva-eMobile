import {
  normalizeSupplyDecimal,
  SUPPLY_UNITS,
  type Supply,
  type SupplyUnit,
} from "./supply";

export type UsedSupply = Readonly<{
  supplyId: string;
  name: string;
  unit: SupplyUnit;
  acquiredQuantity: string;
  acquiredCost: string;
  quantity: string;
  cost: string;
}>;

export type LaunchCosts = Readonly<{
  laborCost?: string;
  supplies: readonly UsedSupply[];
  total: string;
}>;

// Valores são inteiros de centésimos: evita erros de ponto flutuante.
export function hundredths(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt((fraction + "00").slice(0, 2));
}

export function decimal(cents: bigint): string {
  if (cents < BigInt(0)) return `-${decimal(-cents)}`;
  return `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, "0")}`;
}

export function calculateSupplyCost(
  acquiredQuantity: string,
  acquiredCost: string,
  quantity: string,
): string {
  const divisor = hundredths(normalizeSupplyDecimal(acquiredQuantity, false));
  const numerator =
    hundredths(normalizeSupplyDecimal(acquiredCost, true)) *
    hundredths(normalizeSupplyDecimal(quantity, true));
  // Arredonda meio centavo para cima sem converter para number.
  return decimal((numerator * BigInt(2) + divisor) / (divisor * BigInt(2)));
}

export function snapshotUsedSupply(
  supply: Supply,
  quantity: string,
): UsedSupply {
  const normalized = normalizeSupplyDecimal(quantity, true);
  return {
    supplyId: supply.id,
    name: supply.name,
    unit: supply.unit,
    acquiredQuantity: supply.quantity,
    acquiredCost: supply.totalCost,
    quantity: normalized,
    cost: calculateSupplyCost(supply.quantity, supply.totalCost, normalized),
  };
}

export function calculateLaunchCosts(
  laborCost: string | undefined,
  supplies: readonly UsedSupply[],
): LaunchCosts {
  const labor =
    laborCost === undefined || laborCost === ""
      ? undefined
      : normalizeSupplyDecimal(laborCost, true);
  const ids = new Set<string>();
  let total = labor === undefined ? BigInt(0) : hundredths(labor);
  for (const item of supplies) {
    if (
      !item.supplyId ||
      ids.has(item.supplyId) ||
      !item.name?.trim() ||
      !SUPPLY_UNITS.includes(item.unit) ||
      calculateSupplyCost(
        item.acquiredQuantity,
        item.acquiredCost,
        item.quantity,
      ) !== item.cost
    ) {
      throw new Error("Insumo utilizado inválido.");
    }
    ids.add(item.supplyId);
    total += hundredths(item.cost);
  }
  return {
    ...(labor !== undefined && { laborCost: labor }),
    supplies: [...supplies],
    total: decimal(total),
  };
}

export function formatCost(value: string): string {
  if (value.startsWith("-")) return `-${formatCost(value.slice(1))}`;
  const [whole, fraction = ""] = value.split(".");
  return `R$ ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${(fraction + "00").slice(0, 2)}`;
}
