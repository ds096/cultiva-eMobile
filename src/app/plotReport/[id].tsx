import { Stack, useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import { PlotScreen } from "../../components/PlotScreen";
import { formatCost } from "../../domain/activityCost";
import { buildPlotReport } from "../../domain/plotReport";
import { listPlotHistory } from "../../repositories/plotHistoryRepository";
import { tokens } from "../../theme/theme";
import { usePlotData } from "../../utilities/usePlotData";

function readReport(email: string, id: string) {
  return buildPlotReport(listPlotHistory(email, id));
}

export default function PlotReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, load } = usePlotData(id, readReport);
  const report = data.status === "ready" ? data.value : undefined;
  return (
    <>
      <Stack.Screen
        options={{
          title:
            data.status === "ready"
              ? `Relatório: ${data.name}`
              : "Relatório do talhão",
        }}
      />
      <PlotScreen
        status={data.status}
        label="o relatório do talhão"
        onRetry={load}
      >
        {data.status === "ready" && report && (
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.section}>
              <Text variant="titleLarge" accessibilityRole="header">
                {data.name}
              </Text>
            </View>
            {report.hasRecordedAmounts ? (
              <>
                <View style={styles.card}>
                  <ReportAmount
                    label="Receitas registradas"
                    value={report.revenue}
                  />
                  <ReportAmount
                    label="Despesas registradas"
                    value={report.expenses}
                  />
                  <ReportAmount
                    label="Saldo registrado"
                    value={report.balance}
                  />
                </View>
                <View style={styles.section}>
                  <Text variant="titleMedium" accessibilityRole="header">
                    Despesas por categoria
                  </Text>
                  {report.expensesByCategory.length === 0 && (
                    <Text>Nenhuma atividade com despesa registrada.</Text>
                  )}
                  {report.expensesByCategory.map(({ category, cost }) => (
                    <View key={category} style={styles.card}>
                      <Text variant="labelLarge">{category}</Text>
                      <Text variant="titleMedium">{formatCost(cost)}</Text>
                    </View>
                  ))}
                </View>
              </>
            ) : (
              <Text>
                Ainda não há receitas ou custos registrados neste talhão.
              </Text>
            )}
          </ScrollView>
        )}
      </PlotScreen>
    </>
  );
}

function ReportAmount({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.amount}>
      <Text>{label}</Text>
      <Text variant="titleMedium">{formatCost(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: tokens.space.md, gap: tokens.space.md },
  section: { gap: tokens.space.sm },
  card: {
    padding: tokens.space.md,
    gap: tokens.space.sm,
    borderWidth: 1,
    borderColor: tokens.color.border,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.color.surface,
  },
  amount: { gap: tokens.space.xs },
});
