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

// Digitação representa centavos e mantém toda a precisão em texto.
export function formatMoneyTyping(value: string, previous: string): string {
  let digits = value.replace(/\D/g, "");
  const previousDigits = previous.replace(/\D/g, "");
  if (value.length < previous.length && digits === previousDigits) {
    digits = digits.slice(0, -1);
  }
  if (!digits) return "";
  digits = digits.replace(/^0+(?=\d)/, "");
  const padded = digits.padStart(3, "0");
  const integer = padded.slice(0, -2).replace(/^0+(?=\d)/, "");
  return `${integer},${padded.slice(-2)}`;
}
