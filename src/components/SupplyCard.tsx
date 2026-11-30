import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import type { Supply } from "../domain/supply";
import { tokens } from "../theme/theme";
import { EditIconButton } from "./FormControls";

// Preserva a precisão dos valores armazenados como texto ao exibi-los.
function displayDecimal(value: string, currency = false): string {
  const [integer, fraction = ""] = value.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return currency
    ? `R$ ${grouped},${fraction.padEnd(2, "0")}`
    : `${grouped}${fraction ? `,${fraction}` : ""}`;
}

type SupplyCardProps = {
  supply: Supply;
  onPressStatus: (supply: Supply) => void;
  onPressEdit: (supply: Supply) => void;
};

export function SupplyCard({
  supply,
  onPressStatus,
  onPressEdit,
}: SupplyCardProps) {
  const current = supply.exhausted ? "Esgotado" : "Disponível";
  const next = supply.exhausted ? "disponível" : "esgotado";
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text variant="titleMedium" style={styles.title}>
          {supply.name}
        </Text>
        <EditIconButton
          label={`Editar insumo ${supply.name}`}
          onPress={() => onPressEdit(supply)}
        />
      </View>
      <Text variant="bodyLarge">
        Quantidade: {displayDecimal(supply.quantity)} {supply.unit}
      </Text>
      <Text variant="bodyLarge">
        Custo total: {displayDecimal(supply.totalCost, true)}
      </Text>
      <Pressable
        onPress={() => onPressStatus(supply)}
        accessibilityRole="button"
        accessibilityLabel={`Situação: ${current}. Marcar ${supply.name} como ${next}`}
        accessibilityHint={`Abre a confirmação para marcar o insumo como ${next}.`}
        style={styles.statusTouch}
      >
        <View
          style={[
            styles.badge,
            supply.exhausted ? styles.exhaustedBadge : styles.availableBadge,
          ]}
        >
          <Text
            variant="bodyMedium"
            style={
              supply.exhausted ? styles.exhaustedText : styles.availableText
            }
          >
            Situação: {current}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start" },
  title: { flex: 1 },
  card: {
    backgroundColor: tokens.color.surface,
    borderColor: tokens.color.border,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
    gap: tokens.space.sm,
  },
  statusTouch: {
    alignSelf: "flex-start",
    minHeight: tokens.size.touch,
    justifyContent: "center",
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: tokens.space.sm,
    paddingVertical: tokens.space.xs,
    borderRadius: tokens.radius.badge,
  },
  availableBadge: { backgroundColor: tokens.color.successBg },
  availableText: { color: tokens.color.primary },
  exhaustedBadge: { backgroundColor: tokens.color.surfaceMuted },
  exhaustedText: { color: tokens.color.textSecondary },
});
