import { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { PlanForm } from "../../components/PlanForm";
import { FormButton } from "../../components/FormControls";
import { useProfile } from "../../context/ProfileContext";
import type { Plan } from "../../domain/plan";
import { planRepository } from "../../repositories/planRepository";
import { theme, tokens } from "../../theme/theme";

type State =
  | { status: "loading" | "error" | "missing" }
  | { status: "ready"; plan: Plan; key: string };

export default function EditPlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { email } = useProfile();
  const key = `${email ?? ""}:${id ?? ""}`;
  const [state, setState] = useState<State>({ status: "loading" });
  const load = useCallback(() => {
    if (!email || !id) {
      setState({ status: "missing" });
      return;
    }
    try {
      const plan = planRepository.getById(email, id);
      setState(plan ? { status: "ready", plan, key } : { status: "missing" });
    } catch {
      setState({ status: "error" });
    }
  }, [email, id, key]);
  useEffect(() => {
    let active = true;
    // A leitura pode atualizar o formato legado e ocorre após a renderização.
    Promise.resolve().then(() => {
      if (active) load();
    });
    return () => {
      active = false;
    };
  }, [load]);
  if (state.status === "ready" && state.key === key)
    return <PlanForm key={key} initialPlan={state.plan} />;
  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={{
        flex: 1,
        backgroundColor: theme.colors.background,
        padding: tokens.space.md,
        gap: tokens.space.md,
      }}
    >
      {state.status === "error" ? (
        <>
          <Text accessibilityRole="alert">
            Não foi possível carregar o plano.
          </Text>
          <FormButton label="Tentar novamente" onPress={load} />
        </>
      ) : state.status === "missing" ? (
        <Text accessibilityRole="alert">
          Este plano não está mais disponível.
        </Text>
      ) : (
        <ActivityIndicator accessibilityLabel="Carregando plano" />
      )}
    </SafeAreaView>
  );
}
