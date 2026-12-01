import { createMMKV } from "react-native-mmkv";
import { normalizeEmail, validateEmail } from "../utilities/email";
import { plotRepository } from "./plotRepository";
import { planRepository } from "./planRepository";
import { supplyRepository } from "./supplyRepository";
import { plotActivityRepository } from "./plotActivityRepository";
import { plotRevenueRepository } from "./plotRevenueRepository";

// A leitura bruta preserva revisões e recibos sem disparar migrações dos repositórios.
const sources = [
  {
    name: "talhoes",
    storage: "cultiva-e-talhoes",
    prefix: "plots:",
    array: "plots",
    versions: [1],
  },
  {
    name: "planos",
    storage: "cultiva-e-planos",
    prefix: "plans:",
    array: "plans",
    versions: [1, 2, 3],
  },
  {
    name: "atividades",
    storage: "cultiva-e-atividades-talhao",
    prefix: "plot-activities:",
    array: "activities",
    versions: [1, 2, 3, 4, 5, 6],
  },
  {
    name: "insumos",
    storage: "cultiva-e-insumos",
    prefix: "supplies:",
    array: "supplies",
    versions: [1, 2, 3, 4],
  },
  {
    name: "receitas",
    storage: "cultiva-e-receitas-talhao",
    prefix: "revenues:",
    array: "revenues",
    versions: [1],
  },
] as const;

export function exportProfile(email: string) {
  const normalized = normalizeEmail(email);
  if (!validateEmail(normalized))
    throw new Error("Selecione um perfil válido.");
  const documents: Record<string, unknown> = {};
  for (const source of sources) {
    const raw = createMMKV({ id: source.storage }).getString(
      source.prefix + encodeURIComponent(normalized),
    );
    if (raw === undefined) {
      documents[source.name] = null;
      continue;
    }
    const document: unknown = JSON.parse(raw);
    if (
      typeof document !== "object" ||
      document === null ||
      Array.isArray(document)
    )
      throw new Error("Há dados locais em formato inválido.");
    const record = document as Record<string, unknown>;
    if (
      typeof record.schemaVersion !== "number" ||
      !(source.versions as readonly number[]).includes(record.schemaVersion) ||
      !Array.isArray(record[source.array])
    )
      throw new Error("Há dados locais em formato não suportado.");
    for (const item of record[source.array] as unknown[]) {
      if (typeof item !== "object" || item === null || Array.isArray(item))
        throw new Error("Há registros locais inválidos.");
      const entry = item as Record<string, unknown>;
      if (entry.profileEmail !== undefined && entry.profileEmail !== normalized)
        throw new Error("Há registros de outro perfil no armazenamento.");
    }
    if (
      source.name === "atividades" &&
      (!Array.isArray(record.imports) ||
        (record.schemaVersion !== 1 && !Array.isArray(record.launches)))
    )
      throw new Error("Há dados de atividades inválidos.");
    if (source.name === "talhoes")
      plotRepository.validateExport(normalized, record);
    if (source.name === "planos")
      planRepository.validateExport(normalized, record);
    if (source.name === "insumos")
      supplyRepository.validateExport(normalized, record);
    if (source.name === "atividades")
      plotActivityRepository.validateExport(normalized);
    if (source.name === "receitas")
      plotRevenueRepository.validateExport(normalized);
    documents[source.name] = document;
  }
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    profileEmail: normalized,
    documents,
  };
}
