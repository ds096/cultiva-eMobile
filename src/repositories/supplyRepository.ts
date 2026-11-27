import * as Crypto from "expo-crypto";
import { createMMKV } from "react-native-mmkv";
import { normalizeStoredSupplyInput, normalizeSupplyInput } from "../domain/supply";
import type { Supply, SupplyInput } from "../domain/supply";
import { normalizeEmail } from "../utilities/email";

type Storage = ReturnType<typeof createMMKV>;
let storage: Storage | null = null;

// Cria o armazenamento apenas no primeiro acesso e mantém chave isolada por perfil.
function getStorage(): Storage {
  if (storage === null) storage = createMMKV({ id: "cultiva-e-insumos" });
  return storage;
}
function profileKey(email: string): string {
  const normalized = normalizeEmail(email);
  if (!normalized) throw new Error("Selecione um perfil.");
  return `supplies:${encodeURIComponent(normalized)}`;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Dados existentes são validados integralmente; falhas nunca viram lista vazia.
function readSupply(value: unknown, email: string): Supply {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !value.id.trim() ||
    value.profileEmail !== email ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    typeof value.exhausted !== "boolean"
  ) {
    throw new Error("Insumo armazenado inválido.");
  }
  const input = normalizeStoredSupplyInput(value as unknown as Supply);
  if (
    input.name !== value.name ||
    input.quantity !== value.quantity ||
    input.totalCost !== value.totalCost ||
    input.notes !== value.notes ||
    input.purchaseDate !== value.purchaseDate
  ) {
    throw new Error("Insumo armazenado não está no formato esperado.");
  }
  return {
    ...input,
    id: value.id,
    profileEmail: email,
    createdAt: value.createdAt,
    exhausted: value.exhausted,
  };
}

function save(email: string, supplies: Supply[]): void {
  try {
    getStorage().set(
      profileKey(email),
      JSON.stringify({ schemaVersion: 3, supplies }),
    );
  } catch {
    throw new Error("Não foi possível salvar os insumos.");
  }
}

// Altera somente a situação, mantendo os dados da aquisição e do histórico.
function setExhausted(
  profileEmail: string,
  id: string,
  exhausted: boolean,
): Supply {
  const email = normalizeEmail(profileEmail);
  const supplies = supplyRepository.list(email);
  const index = supplies.findIndex((supply) => supply.id === id);
  if (index === -1) throw new Error("Insumo não encontrado.");
  if (supplies[index].exhausted === exhausted) return supplies[index];
  const updated: Supply = { ...supplies[index], exhausted };
  supplies[index] = updated;
  save(email, supplies);
  return updated;
}

export const supplyRepository = {
  list(profileEmail: string): Supply[] {
    const email = normalizeEmail(profileEmail);
    let raw: string | undefined;
    try {
      raw = getStorage().getString(profileKey(email));
    } catch {
      throw new Error("Não foi possível ler os insumos.");
    }
    if (raw === undefined) return [];
    let document: unknown;
    try {
      document = JSON.parse(raw);
    } catch {
      throw new Error("JSON dos insumos inválido.");
    }
    if (
      !isRecord(document) ||
      (document.schemaVersion !== 1 && document.schemaVersion !== 2 && document.schemaVersion !== 3) ||
      !Array.isArray(document.supplies)
    ) {
      throw new Error("Documento de insumos inválido ou versão não suportada.");
    }
    const supplies = document.supplies.map((value: unknown) =>
      readSupply(value, email),
    );
    if (new Set(supplies.map((supply) => supply.id)).size !== supplies.length) {
      throw new Error("IDs de insumos duplicados.");
    }
    // Migra somente depois de validar todo o documento; falhas de escrita são explícitas.
    if (document.schemaVersion !== 3) {
      try {
        save(email, supplies);
      } catch {
        throw new Error("Não foi possível migrar os insumos.");
      }
    }
    return supplies;
  },

  getById(profileEmail: string, id: string): Supply | undefined {
    return supplyRepository
      .list(profileEmail)
      .find((supply) => supply.id === id);
  },

  create(profileEmail: string, input: SupplyInput): Supply {
    const email = normalizeEmail(profileEmail);
    const normalized = normalizeSupplyInput(input);
    const supplies = supplyRepository.list(email);
    const id = Crypto.randomUUID();
    if (supplies.some((supply) => supply.id === id))
      throw new Error("ID de insumo duplicado.");
    const supply: Supply = {
      ...normalized,
      id,
      profileEmail: email,
      createdAt: new Date().toISOString(),
      exhausted: false,
    };
    save(email, [...supplies, supply]);
    return supply;
  },

  markExhausted(profileEmail: string, id: string): Supply {
    return setExhausted(profileEmail, id, true);
  },

  markAvailable(profileEmail: string, id: string): Supply {
    return setExhausted(profileEmail, id, false);
  },
};
