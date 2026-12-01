import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { buildReminders } from "../domain/reminder";
import { getCurrentRevision } from "../domain/plot";
import { plotActivityRepository } from "../repositories/plotActivityRepository";
import { notificationPreferencesRepository } from "../repositories/notificationPreferencesRepository";
import { plotRepository } from "../repositories/plotRepository";
import { profileRepository } from "../repositories/profileRepository";
import { formatDate, localCalendarDay } from "../utilities/activityDateInput";

const channelId = "atividades-planejadas";
const namespace = "cultiva-reminder";
// O enum é reexportado pelo pacote Expo; o resolver do ESLint não identifica esse reexport.
// eslint-disable-next-line import/namespace
const channelImportance = Notifications.AndroidImportance.DEFAULT;
let activeEmail: string | null = null;
let queue = Promise.resolve();
let status = "";
const listeners = new Set<() => void>();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function setStatus(value: string) {
  status = value;
  for (const listener of listeners) listener();
}
export function getReminderStatus() {
  return status;
}
export function onReminderStatus(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function requestReminderPermission() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: "Atividades planejadas",
      importance: channelImportance,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  return current.granted ? current : Notifications.requestPermissionsAsync();
}

// A fila serial impede que mudanças rápidas de perfil deixem agendamentos antigos.
export function refreshReminders(email: string | null = activeEmail) {
  activeEmail = email;
  queue = queue
    .catch(() => undefined)
    .then(async () => {
      const selected = activeEmail;
      try {
        await reconcile(selected);
        setStatus("");
      } catch (error) {
        setStatus(
          error instanceof Error &&
            error.message === "Permissão de notificações bloqueada."
            ? "As notificações estão bloqueadas nas configurações do aparelho."
            : "Não foi possível atualizar os lembretes. Abra Configurações para tentar novamente.",
        );
      }
    });
  return queue;
}

export function stopReminders() {
  activeEmail = null;
  queue = queue.catch(() => undefined).then(() => reconcile(null));
  return queue;
}

async function reconcile(email: string | null) {
  // Uma permissão concluída após a saída não pode reagendar o perfil antigo.
  if (email && profileRepository.get() !== email) email = null;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const owned = scheduled.filter(
    (item) => item.content.data?.kind === namespace,
  );
  const now = new Date();
  const preferences = email
    ? notificationPreferencesRepository.get(email)
    : undefined;
  const permission =
    email && preferences?.enabled
      ? await Notifications.getPermissionsAsync()
      : { granted: false };
  const enabled = Boolean(email && preferences?.enabled && permission.granted);
  if (email && preferences?.enabled && !permission.granted) {
    setStatus(
      "As notificações estão bloqueadas nas configurações do aparelho.",
    );
  }
  const desired = new Map<
    string,
    { date: Date; title: string; body: string; data: Record<string, string> }
  >();
  if (email && enabled && preferences) {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(channelId, {
        name: "Atividades planejadas",
        importance: channelImportance,
      });
    }
    const names = new Map(
      plotRepository
        .list(email)
        .map((plot) => [plot.id, getCurrentRevision(plot).data.name]),
    );
    const activities = plotActivityRepository
      .listForCalendar(email)
      .flatMap((activity) => {
        const plotName = names.get(activity.plotId);
        return plotName ? [{ ...activity, plotName }] : [];
      });
    for (const reminder of buildReminders(
      activities,
      preferences.notifyAll,
      now,
    )) {
      const id = [
        namespace,
        email,
        reminder.activityId,
        reminder.plannedDay,
        reminder.dueDay,
      ]
        .map(encodeURIComponent)
        .join(":");
      const past = reminder.date.getTime() <= now.getTime();
      if (
        past &&
        preferences.handled.includes(id) &&
        !owned.some((item) => item.identifier === id)
      )
        continue;
      const due =
        reminder.dueDay === reminder.plannedDay &&
        localCalendarDay(now) <= reminder.plannedDay;
      const title = due ? "Atividade planejada" : "Atividade atrasada";
      const body = due
        ? `${reminder.category} no talhão ${reminder.plotName} está prevista para hoje.`
        : `${reminder.category} no talhão ${reminder.plotName} está atrasada desde ${formatDate(reminder.plannedDay)}.`;
      desired.set(id, {
        date: reminder.date,
        title,
        body,
        data: {
          kind: namespace,
          email,
          activityId: reminder.activityId,
          plannedDay: reminder.plannedDay,
          dueDay: reminder.dueDay,
          offset: String(reminder.date.getTimezoneOffset()),
        },
      });
    }
  }
  for (const item of owned) {
    const wanted = desired.get(item.identifier);
    const same =
      wanted &&
      item.content.title === wanted.title &&
      item.content.body === wanted.body &&
      Object.entries(wanted.data).every(
        ([key, value]) => item.content.data?.[key] === value,
      );
    if (same) {
      desired.delete(item.identifier);
      continue;
    }
    await Notifications.cancelScheduledNotificationAsync(item.identifier);
    const data = item.content.data;
    if (
      data &&
      typeof data.email === "string" &&
      typeof data.dueDay === "string" &&
      new Date(`${data.dueDay}T08:00:00`).getTime() > now.getTime()
    ) {
      notificationPreferencesRepository.unmarkHandled(
        data.email,
        item.identifier,
      );
    }
  }
  if (!email || !enabled) {
    if (email && preferences?.enabled && !permission.granted)
      throw new Error("Permissão de notificações bloqueada.");
    return;
  }
  for (const [identifier, item] of desired) {
    // Marcamos cada ocorrência para não repeti-la ao reabrir após a entrega.
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: item.title,
        body: item.body,
        data: item.data,
        sound: "default",
      },
      trigger:
        item.date.getTime() <= now.getTime()
          ? Platform.OS === "android"
            ? { channelId }
            : null
          : {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: item.date,
              channelId,
            },
    });
    notificationPreferencesRepository.markHandled(email, identifier);
  }
}
