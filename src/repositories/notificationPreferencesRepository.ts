import { createMMKV } from "react-native-mmkv";
import { normalizeEmail } from "../utilities/email";

export type NotificationPreferences = { enabled: boolean; notifyAll: boolean };
type Settings = NotificationPreferences & { handled: string[] };
let instance: ReturnType<typeof createMMKV> | undefined;
const storage = () =>
  (instance ??= createMMKV({ id: "cultiva-e-notificacoes" }));
const key = (email: string) =>
  `settings:${encodeURIComponent(normalizeEmail(email))}`;

function read(email: string): Settings {
  const raw = storage().getString(key(email));
  if (raw === undefined)
    return { enabled: false, notifyAll: true, handled: [] };
  const value: unknown = JSON.parse(raw);
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Configurações inválidas.");
  const settings = value as Record<string, unknown>;
  if (
    settings.schemaVersion !== 1 ||
    typeof settings.enabled !== "boolean" ||
    typeof settings.notifyAll !== "boolean" ||
    !Array.isArray(settings.handled) ||
    settings.handled.some((item) => typeof item !== "string")
  )
    throw new Error("Configurações inválidas.");
  return {
    enabled: settings.enabled,
    notifyAll: settings.notifyAll,
    handled: settings.handled,
  };
}
function write(email: string, value: Settings) {
  storage().set(key(email), JSON.stringify({ schemaVersion: 1, ...value }));
}
export const notificationPreferencesRepository = {
  get: read,
  update(email: string, changes: Partial<NotificationPreferences>) {
    const result = { ...read(email), ...changes };
    write(email, result);
    return result;
  },
  markHandled(email: string, id: string) {
    const settings = read(email);
    if (!settings.handled.includes(id)) {
      settings.handled.push(id);
      // Mantém somente as referências mais recentes, sem modificar atividades.
      settings.handled = settings.handled.slice(-10000);
      write(email, settings);
    }
  },
  unmarkHandled(email: string, id: string) {
    const settings = read(email);
    if (settings.handled.includes(id)) {
      settings.handled = settings.handled.filter((item) => item !== id);
      write(email, settings);
    }
  },
};
