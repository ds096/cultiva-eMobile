import { useCallback, useState } from "react";
import { AppState, Linking, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import * as Notifications from "expo-notifications";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { randomUUID } from "expo-crypto";
import { Switch, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { FormButton } from "../../components/FormControls";
import { useProfile } from "../../context/ProfileContext";
import { exportProfile } from "../../repositories/exportRepository";
import {
  notificationPreferencesRepository,
  type NotificationPreferences,
} from "../../repositories/notificationPreferencesRepository";
import {
  getReminderStatus,
  onReminderStatus,
  refreshReminders,
  requestReminderPermission,
} from "../../services/reminderService";
import { tokens } from "../../theme/theme";

export default function SettingsScreen() {
  const { email, clearProfile } = useProfile();
  const [preferences, setPreferences] = useState<NotificationPreferences>({
    enabled: false,
    notifyAll: true,
  });
  const [permission, setPermission] = useState<
    "loading" | "granted" | "denied" | "undetermined"
  >("loading");
  const [feedback, setFeedback] = useState("");
  const [reminderError, setReminderError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!email) return;
    try {
      setPreferences(notificationPreferencesRepository.get(email));
      setReminderError(getReminderStatus());
      void Notifications.getPermissionsAsync()
        .then((value) => {
          setPermission(
            value.granted
              ? "granted"
              : value.status === "undetermined"
                ? "undetermined"
                : "denied",
          );
          if (value.granted) {
            setFeedback((previous) =>
              previous === "Permita notificações nas configurações do aparelho para ativar os lembretes."
                ? ""
                : previous,
            );
          }
        })
        .catch(() => {
          setPermission("denied");
          setFeedback(
            "Não foi possível consultar a permissão de notificações.",
          );
        });
    } catch {
      setFeedback("Não foi possível carregar as configurações.");
    }
  }, [email]);
  useFocusEffect(
    useCallback(() => {
      load();
      const unsubscribe = onReminderStatus(() =>
        setReminderError(getReminderStatus()),
      );
      const appState = AppState.addEventListener("change", (state) => {
        if (state === "active") load();
      });
      return () => {
        unsubscribe();
        appState.remove();
      };
    }, [load]),
  );

  async function toggleNotifications(enabled: boolean) {
    if (!email || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      if (enabled) {
        const result = await requestReminderPermission();
        setPermission(result.granted ? "granted" : "denied");
        if (!result.granted) {
          setFeedback(
            "Permita notificações nas configurações do aparelho para ativar os lembretes.",
          );
          return;
        }
      }
      setPreferences(
        notificationPreferencesRepository.update(email, { enabled }),
      );
      await refreshReminders(email);
    } catch {
      setFeedback(
        "Não foi possível atualizar as notificações. Tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function toggleAll(notifyAll: boolean) {
    if (!email || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      setPreferences(
        notificationPreferencesRepository.update(email, { notifyAll }),
      );
      await refreshReminders(email);
    } catch {
      setFeedback("Não foi possível atualizar a preferência. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  async function exportData() {
    if (!email || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const data = exportProfile(email);
      if (!(await Sharing.isAvailableAsync()))
        throw new Error("Compartilhamento indisponível.");
      const file = new File(Paths.cache, `cultiva-e-${randomUUID()}.json`);
      await file.write(JSON.stringify(data, null, 2));
      // O sistema recebe o arquivo temporário; o produtor escolhe o destino.
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/json",
        dialogTitle: "Exportar registros",
      });
    } catch {
      setFeedback("Não foi possível exportar os registros. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  async function exitProfile() {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      await clearProfile();
    } catch {
      setFeedback("Não foi possível sair do perfil. Tente novamente.");
      setBusy(false);
    }
  }
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {feedback ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {feedback}
          </Text>
        ) : null}
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">
            Perfil
          </Text>
          <Text>{email}</Text>
        </View>
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">
            Notificações
          </Text>
          <View style={styles.row}>
            <View style={styles.label}>
              <Text variant="labelLarge">Ativar notificações</Text>
            </View>
            <Switch
              accessibilityLabel="Ativar notificações"
              value={preferences.enabled}
              disabled={busy || permission === "loading"}
              onValueChange={toggleNotifications}
            />
          </View>
          <View style={styles.row}>
            <View style={styles.label}>
              <Text variant="labelLarge">Notificar todas</Text>
              <Text>Desligado, avisa apenas as atividades marcadas.</Text>
            </View>
            <Switch
              accessibilityLabel="Notificar todas"
              value={preferences.notifyAll}
              disabled={busy}
              onValueChange={toggleAll}
            />
          </View>
          {preferences.enabled && permission === "denied" && (
            <Text accessibilityRole="alert">
              As notificações estão bloqueadas no aparelho.
            </Text>
          )}
          {preferences.enabled && permission === "undetermined" && (
            <FormButton
              label="Permitir notificações"
              variant="secondary"
              disabled={busy}
              onPress={() => {
                void toggleNotifications(true);
              }}
            />
          )}
          {permission === "denied" && (
            <FormButton
              label="Abrir configurações do aparelho"
              variant="secondary"
              onPress={() => {
                void Linking.openSettings().catch(() =>
                  setFeedback(
                    "Não foi possível abrir as configurações do aparelho.",
                  ),
                );
              }}
            />
          )}
          {reminderError ? (
            <>
              <Text accessibilityRole="alert" style={styles.error}>
                {reminderError}
              </Text>
              <FormButton
                label="Tentar atualizar lembretes"
                variant="secondary"
                onPress={() => {
                  if (email) void refreshReminders(email);
                }}
              />
            </>
          ) : null}
        </View>
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">
            Dados locais
          </Text>
          <FormButton
            label="Exportar dados"
            variant="secondary"
            disabled={busy}
            onPress={exportData}
          />
        </View>
        <FormButton
          label="Sair do perfil"
          variant="secondary"
          disabled={busy}
          onPress={exitProfile}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.color.background },
  content: { padding: tokens.space.md, gap: tokens.space.md },
  section: {
    padding: tokens.space.md,
    gap: tokens.space.md,
    backgroundColor: tokens.color.surface,
    borderWidth: 1,
    borderColor: tokens.color.border,
    borderRadius: tokens.radius.card,
  },
  row: { flexDirection: "row", alignItems: "center", gap: tokens.space.sm },
  label: { flex: 1, gap: tokens.space.xs },
  error: { color: tokens.color.error },
});
