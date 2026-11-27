import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import { calculateLaunchCosts, formatCost } from "../domain/activityCost";
import type { HistoryEntry } from "../domain/plotHistory";
import { tokens } from "../theme/theme";
import { formatDate } from "../utilities/activityDateInput";
import { FormButton } from "./FormControls";
import { FieldModal } from "./SelectField";

// Exibe os dados do registro sem alterar o lançamento ou suas aquisições.
export function PlotHistoryDetailsModal({
  entry,
  onClose,
}: {
  entry: HistoryEntry;
  onClose: () => void;
}) {
  const { activity, launch, status, date } = entry;
  const cancelled = status === "Cancelada";
  const costs = launch?.costs;
  const supplyCost = calculateLaunchCosts(
    undefined,
    costs?.supplies ?? [],
  ).total;
  return (
    <FieldModal onClose={onClose}>
      <Text variant="titleLarge" accessibilityRole="header">
        Detalhes da atividade
      </Text>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text variant="titleMedium">{activity.category}</Text>
        <Text>Situação: {status}</Text>
        {date && (
          <Text>
            {cancelled ? "Data do cancelamento" : "Data da execução"}:{" "}
            {formatDate(date)}
          </Text>
        )}
        {activity.plannedDate && (
          <Text>Data prevista: {formatDate(activity.plannedDate)}</Text>
        )}
        {activity.notes && (
          <Text>Observação da atividade: {activity.notes}</Text>
        )}
        {activity.description && activity.description !== activity.notes && (
          <Text>Descrição da atividade: {activity.description}</Text>
        )}
        {launch?.notes && <Text>Observação do lançamento: {launch.notes}</Text>}
        {!cancelled && (
          <View style={styles.section}>
            <Text variant="titleMedium">Custos da atividade</Text>
            <Text>Custo total: {formatCost(costs?.total ?? "0")}</Text>
            <Text>Mão de obra: {formatCost(costs?.laborCost ?? "0")}</Text>
            <Text>Custo com insumos: {formatCost(supplyCost)}</Text>
            {!costs && <Text>Custos não informados; considerados zero.</Text>}
            {costs && costs.supplies.length > 0 && (
              <>
                <Text variant="labelLarge">Insumos utilizados</Text>
                {costs.supplies.map((supply) => (
                  <View key={supply.supplyId} style={styles.supply}>
                    <Text variant="labelLarge">{supply.name}</Text>
                    <Text>
                      Quantidade utilizada: {supply.quantity.replace(".", ",")}{" "}
                      {supply.unit}
                    </Text>
                    <Text>Custo utilizado: {formatCost(supply.cost)}</Text>
                    <Text>
                      Quantidade adquirida:{" "}
                      {supply.acquiredQuantity.replace(".", ",")} {supply.unit}
                    </Text>
                    <Text>
                      Custo da aquisição: {formatCost(supply.acquiredCost)}
                    </Text>
                  </View>
                ))}
              </>
            )}
          </View>
        )}
      </ScrollView>
      <FormButton label="Fechar" onPress={onClose} />
    </FieldModal>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1, flexGrow: 0 },
  content: { gap: tokens.space.md, paddingBottom: tokens.space.sm },
  section: {
    gap: tokens.space.sm,
    borderTopWidth: 1,
    borderTopColor: tokens.color.border,
    paddingTop: tokens.space.md,
  },
  supply: {
    gap: tokens.space.xs,
    padding: tokens.space.sm,
    borderWidth: 1,
    borderColor: tokens.color.border,
    borderRadius: tokens.radius.input,
  },
});
