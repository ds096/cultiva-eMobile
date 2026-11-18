// Aceita estados parciais de digitação sem permitir uma terceira casa decimal.
export function isSupplyDecimalEditingValue(value: string): boolean {
  return /^\d*(?:[.,]\d{0,2})?$/.test(value);
}
