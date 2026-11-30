import { StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import { calculateLaunchCosts, formatCost } from "../domain/activityCost";
import type { HistoryEntry } from "../domain/plotHistory";
import { tokens } from "../theme/theme";
import { formatDate } from "../utilities/activityDateInput";

// Exibe os dados do registro sem alterar o lançamento ou suas aquisições.
export function PlotHistoryDetails({ entry }: { entry: HistoryEntry }) {
  if (entry.kind === "revenue") {
    return (
      <View style={styles.content}>
        <Text variant="titleLarge" accessibilityRole="header">
          Receita
        </Text>
        <Text variant="headlineSmall">{formatCost(entry.revenue.amount)}</Text>
        <Text>Data da receita: {formatDate(entry.date)}</Text>
        {entry.revenue.description && (
          <Text>Descrição: {entry.revenue.description}</Text>
        )}
      </View>
    );
  }
  const { activity, launch, status, date } = entry;
  const cancelled = status === "Cancelada";
  const costs = launch?.costs;
  const supplyCost =
    costs && calculateLaunchCosts(undefined, costs.supplies).total;
  const dateLabel = cancelled ? "Data do cancelamento" : "Data da execução";
  return (
    <View style={styles.content}>
      <Text variant="titleLarge" accessibilityRole="header">
        {activity.category}
      </Text>
      <Text>Situação: {status}</Text>
      <Text>
        {dateLabel}: {date ? formatDate(date) : "Não informada"}
      </Text>
      {activity.plannedDate && (
        <Text>Data prevista: {formatDate(activity.plannedDate)}</Text>
      )}
      {activity.origin && <Text>Origem: Importada de um plano de manejo</Text>}
      {activity.name && activity.name !== activity.category && (
        <Text>Nome da atividade: {activity.name}</Text>
      )}
      {activity.estimatedDurationDays !== undefined && (
        <Text>
          Duração prevista: {activity.estimatedDurationDays}{" "}
          {activity.estimatedDurationDays === 1 ? "dia" : "dias"}
        </Text>
      )}
      {activity.notes && <Text>Observação da atividade: {activity.notes}</Text>}
      {activity.description && activity.description !== activity.notes && (
        <Text>Descrição da atividade: {activity.description}</Text>
      )}
      {launch?.notes && <Text>Observação do lançamento: {launch.notes}</Text>}
      {!cancelled && (
        <View style={styles.section}>
          <Text variant="titleMedium" accessibilityRole="header">
            Custos da atividade
          </Text>
          <Text>Custo total: {formatRecordedCost(costs?.total)}</Text>
          <Text>Mão de obra: {formatRecordedCost(costs?.laborCost)}</Text>
          <Text>Custo com insumos: {formatRecordedCost(supplyCost)}</Text>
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
                </View>
              ))}
            </>
          )}
        </View>
      )}
    </View>
  );
}

function formatRecordedCost(value?: string) {
  return formatCost(value ?? "0");
}

const styles = StyleSheet.create({
  content: { gap: tokens.space.md },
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
