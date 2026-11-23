import { validatePlannedStartDate } from "../domain/activity";

// A interface usa DD/MM/AAAA. O domínio valida o dia e grava meia-noite UTC.
export function toDomainDate(value: string): string | undefined {
  if (!value.trim()) return undefined;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) throw new Error("Informe uma data real no formato DD/MM/AAAA.");
  try {
    return validatePlannedStartDate(`${match[3]}-${match[2]}-${match[1]}`);
  } catch {
    throw new Error("Informe uma data real no formato DD/MM/AAAA.");
  }
}

export function formatDate(value: string): string {
  return value.slice(0, 10).split("-").reverse().join("/");
}

// O calendário recebe componentes locais para que o fuso não mude o dia.
export function dateFromDisplay(value: string): Date | undefined {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return undefined;
  const date = new Date(0);
  date.setFullYear(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  date.setHours(12, 0, 0, 0);
  return date;
}

export function localCalendarDay(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear()).padStart(4, "0");
  return `${year}-${month}-${day}`;
}

export function dateToDisplay(date: Date): string {
  return formatDate(localCalendarDay(date));
}
