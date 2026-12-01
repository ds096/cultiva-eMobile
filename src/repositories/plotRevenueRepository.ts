import { createMMKV } from "react-native-mmkv";
import {
  normalizeRevenueAmount,
  normalizeRevenueDate,
  type PlotRevenue,
  type PlotRevenueInput,
} from "../domain/plotRevenue";
import { localCalendarDay } from "../utilities/activityDateInput";
import { normalizeEmail, validateEmail } from "../utilities/email";
import { plotRepository } from "./plotRepository";

type Command = PlotRevenueInput & Readonly<{ id: string; plotId: string }>;

export class PlotRevenueSaveError extends Error {}

let storage: ReturnType<typeof createMMKV> | undefined;

function getStorage() {
  return (storage ??= createMMKV({ id: "cultiva-e-receitas-talhao" }));
}

function profileKey(email: string) {
  if (!validateEmail(email)) throw new Error("Perfil inválido.");
  return `revenues:${encodeURIComponent(email)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function readRevenue(value: unknown): PlotRevenue {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.plotId) ||
    typeof value.amount !== "string" ||
    normalizeRevenueAmount(value.amount) !== value.amount ||
    typeof value.date !== "string" ||
    normalizeRevenueDate(value.date) !== value.date ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    (value.description !== undefined && typeof value.description !== "string")
  ) {
    throw new Error("Receita armazenada inválida.");
  }
  return {
    id: value.id,
    plotId: value.plotId,
    amount: value.amount,
    date: value.date,
    createdAt: value.createdAt,
    description: value.description,
  };
}

function readDocument(key: string): PlotRevenue[] {
  const raw = getStorage().getString(key);
  if (raw === undefined) return [];
  const document: unknown = JSON.parse(raw);
  if (
    !isRecord(document) ||
    document.schemaVersion !== 1 ||
    !Array.isArray(document.revenues)
  ) {
    throw new Error("Documento de receitas inválido ou versão não suportada.");
  }
  const revenues = document.revenues.map(readRevenue);
  if (new Set(revenues.map(({ id }) => id)).size !== revenues.length) {
    throw new Error("Identificadores de receita duplicados.");
  }
  return revenues;
}

export const plotRevenueRepository = {
  validateExport(profileEmail: string): void {
    readDocument(profileKey(normalizeEmail(profileEmail)));
  },
  list(profileEmail: string, plotId: string): PlotRevenue[] {
    return readDocument(profileKey(normalizeEmail(profileEmail))).filter(
      (revenue) => revenue.plotId === plotId,
    );
  },

  create(profileEmail: string, command: Command): PlotRevenue {
    const email = normalizeEmail(profileEmail);
    const key = profileKey(email);
    if (!isId(command.id) || !plotRepository.findById(email, command.plotId)) {
      throw new PlotRevenueSaveError(
        "Este talhão não está disponível neste perfil.",
      );
    }
    const amount = normalizeRevenueAmount(command.amount);
    const date = normalizeRevenueDate(command.date);
    const description = command.description?.trim() || undefined;
    const revenues = readDocument(key);
    const previous = revenues.find(({ id }) => id === command.id);
    // Uma confirmação perdida pode ser repetida com o mesmo comando.
    if (previous) {
      if (
        previous.plotId === command.plotId &&
        previous.amount === amount &&
        previous.date === date &&
        previous.description === description
      ) {
        return previous;
      }
      throw new PlotRevenueSaveError(
        "O identificador da receita já está em uso.",
      );
    }
    const now = new Date();
    if (date.slice(0, 10) > localCalendarDay(now)) {
      throw new PlotRevenueSaveError(
        "A data da receita deve ser hoje ou anterior.",
      );
    }
    const revenue = {
      id: command.id,
      plotId: command.plotId,
      amount,
      date,
      description,
      createdAt: now.toISOString(),
    };
    // Uma escrita síncrona guarda o registro inteiro antes de devolver a confirmação.
    getStorage().set(
      key,
      JSON.stringify({ schemaVersion: 1, revenues: [...revenues, revenue] }),
    );
    return revenue;
  },
};
