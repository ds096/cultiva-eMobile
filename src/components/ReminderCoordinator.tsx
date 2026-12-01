import { router, useRootNavigationState } from "expo-router";
import * as Notifications from "expo-notifications";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useProfile } from "../context/ProfileContext";
import { refreshReminders } from "../services/reminderService";
import { onRemindersChanged } from "../utilities/reminderEvents";
import { validateCalendarDate } from "../domain/activity";

export function ReminderCoordinator() {
  const { email, restorationStatus } = useProfile();
  const navigation = useRootNavigationState();
  const lastHandled = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Uma falha de restauração não deve ser interpretada como saída do perfil.
    if (restorationStatus !== "ready") return;
    void refreshReminders(email);
    const unsubscribe = onRemindersChanged(() => {
      void refreshReminders(email);
    });
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshReminders(email);
    });
    return () => {
      unsubscribe();
      subscription.remove();
    };
  }, [email, restorationStatus]);

  useEffect(() => {
    if (!navigation?.key) return;
    function open(response: Notifications.NotificationResponse | null) {
      if (!response) return;
      const request = response.notification.request;
      const data = request.content.data;
      if (
        lastHandled.current === request.identifier ||
        data?.kind !== "cultiva-reminder"
      )
        return;
      lastHandled.current = request.identifier;
      void Notifications.clearLastNotificationResponseAsync();
      if (!email || data.email !== email || typeof data.plannedDay !== "string")
        return;
      try {
        const date = validateCalendarDate(data.plannedDay)?.slice(0, 10);
        if (!date) return;
        router.navigate({
          pathname: "/calendar",
          params: { savedDate: date, savedId: request.identifier },
        });
      } catch {
        // Um parâmetro inválido não interfere na navegação atual.
      }
    }
    const subscription =
      Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync()
      .then(open)
      .catch(() => undefined);
    return () => subscription.remove();
  }, [email, navigation?.key]);
  return null;
}
