import { Stack } from "expo-router";
import { theme } from "../theme/theme";
import { ProfileProvider, useProfile } from "../context/ProfileContext";
import { ActivityIndicator, PaperProvider, Text } from "react-native-paper";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ReminderCoordinator } from "../components/ReminderCoordinator";

// Define a disponibilidade das telas a partir da seleção local de perfil.
function Navigation() {
  const { email, restorationStatus } = useProfile();

  if (restorationStatus !== "ready") {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: theme.colors.background }}
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            padding: 24,
            gap: 16,
          }}
        >
          {/* Cada situação possui uma mensagem explícita. */}
          {restorationStatus === "loading" ? (
            <>
              <ActivityIndicator accessibilityLabel="Restaurando perfil" />
              <Text>Restaurando o perfil salvo neste dispositivo…</Text>
            </>
          ) : (
            <>
              <Text accessibilityRole="alert">
                Não foi possível recuperar o perfil salvo. Tente novamente.
              </Text>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }
  return (
    <Stack>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Protected guard={!!email} redirectTo="/">
        <Stack.Screen name="(drawer)" options={{ headerShown: false }} />
        <Stack.Screen
          name="plot/[id]"
          options={{ title: "Histórico do talhão" }}
        />
        <Stack.Screen
          name="editLaunch/[id]"
          options={{ title: "Editar lançamento" }}
        />
        <Stack.Screen
          name="plotRevenue/[id]"
          options={{ title: "Lançar resultado" }}
        />
        <Stack.Screen
          name="plotReport/[id]"
          options={{ title: "Relatório do talhão" }}
        />
        <Stack.Screen name="plan/[id]" options={{ title: "Editar plano" }} />
        <Stack.Screen
          name="plotPlanning/[id]"
          options={{ title: "Planejamento do talhão" }}
        />
        <Stack.Screen
          name="importActivities"
          options={{ title: "Importar atividades" }}
        />
        <Stack.Screen name="createPlan" options={{ title: "Criar Plano" }} />
        <Stack.Screen name="activityForm" options={{ title: "Atividade" }} />
        <Stack.Screen name="createPlot" options={{ title: "Criar Talhão" }} />
        <Stack.Screen
          name="createSupply"
          options={{ title: "Cadastrar Insumo" }}
        />
      </Stack.Protected>
    </Stack>
  );
}

export default function Layout() {
  return (
    // Disponibiliza o tema personalizado aos componentes Paper descendentes.
    <PaperProvider theme={theme}>
      <ProfileProvider>
        <ReminderCoordinator />
        <Navigation />
      </ProfileProvider>
    </PaperProvider>
  );
}
