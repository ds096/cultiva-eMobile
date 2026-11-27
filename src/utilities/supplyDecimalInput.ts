// Aceita estados parciais de digitação sem permitir uma terceira casa decimal.
export function isSupplyDecimalEditingValue(value: string): boolean {
  return /^\d*(?:[.,]\d{0,2})?$/.test(value);
}

// Completa centavos ao sair do campo sem transformar ausência em zero.
export function completeMoneyDecimal(value: string): string {
  if (!value || value === "," || value === ".") return value;
  const [integer, fraction = ""] = value.split(/[.,]/);
  return `${integer || "0"},${fraction.padEnd(2, "0")}`;
}
