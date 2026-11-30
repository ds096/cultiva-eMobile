import { StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import type { Plan } from "../domain/plan";
import { tokens } from "../theme/theme";
import { EditIconButton, FormButton } from "./FormControls";

type PlanCardProps = {
  plan: Plan;
  onPressDetails: (id: string) => void;
  onPressApply: (id: string) => void;
};

// Segue o mesmo padrão visual do card de talhão e identifica o plano na ação.
export function PlanCard({
  plan,
  onPressDetails,
  onPressApply,
}: PlanCardProps) {
  const count = plan.activities.length;
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text variant="titleMedium" style={styles.title}>
          {plan.name}
        </Text>
        <EditIconButton
          label={`Editar plano ${plan.name}`}
          onPress={() => onPressDetails(plan.id)}
        />
      </View>
      <Text variant="bodyLarge">
        <Text variant="labelLarge">Descrição: </Text>
        {plan.description || "Não informada"}
      </Text>
      <Text variant="bodyLarge">
        <Text variant="labelLarge">Atividades: </Text>
        {count}
      </Text>

      <View style={styles.actions}>
        <FormButton
          label="Aplicar ao Talhão"
          variant="card"
          onPress={() => onPressApply(plan.id)}
          accessibilityLabel={`Aplicar o plano ${plan.name} ao talhão`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start" },
  title: { flex: 1 },
  actions: { marginTop: tokens.space.xs },
  card: {
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.primary,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
    gap: tokens.space.sm,
  },
});
