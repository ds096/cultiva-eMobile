import { StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import type { Plan } from "../domain/plan";
import { tokens } from "../theme/theme";
import { FormButton } from "./FormControls";

type PlanCardProps = {
  plan: Plan;
  onPressDetails: (id: string) => void;
  onPressApply: (id: string) => void;
};

// Segue o mesmo padrão visual do card de talhão e identifica o plano na ação.
export function PlanCard({ plan, onPressDetails, onPressApply }: PlanCardProps) {
  const count = plan.activities.length;
  return (
    <View style={styles.card}>
      <Text variant="titleMedium">{plan.name}</Text>
      {plan.description ? <Text>{plan.description}</Text> : null}
      <Text>
        {count} {count === 1 ? "atividade" : "atividades"}
      </Text>
      <View style={styles.actions}>
        <FormButton
          label="Ver detalhes"
          variant="secondary"
          onPress={() => onPressDetails(plan.id)}
          accessibilityLabel={`Ver detalhes do plano ${plan.name}`}
        />
        <FormButton
          label="Aplicar ao Talhão"
          onPress={() => onPressApply(plan.id)}
          accessibilityLabel={`Aplicar o plano ${plan.name} ao talhão`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.primary,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
    gap: tokens.space.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: tokens.space.sm,
  },
});
