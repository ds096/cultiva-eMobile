import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useState } from "react";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";
import { Text, TouchableRipple } from "react-native-paper";
import {
  calculateLaunchCosts,
  calculateSupplyCost,
  formatCost,
  snapshotUsedSupply,
  type UsedSupply,
} from "../domain/activityCost";
import type { Supply } from "../domain/supply";
import { tokens } from "../theme/theme";
import { formatDate } from "../utilities/activityDateInput";
import {
  completeMoneyDecimal,
  isSupplyDecimalEditingValue,
} from "../utilities/supplyDecimalInput";
import { FormButton, FormField } from "./FormControls";
import { FieldModal, FieldTrigger } from "./SelectField";

type Props = {
  labor: string;
  used: UsedSupply[];
  supplies: Supply[];
  confirmedUnits: Record<string, string>;
  disabled: boolean;
  onLaborChange: (value: string) => void;
  onUsedChange: (value: UsedSupply[]) => void;
  onConfirmUnit: (id: string, unit: string) => void;
};

// O valor apresentado usa o cadastro atual e mantém o registro antigo quando ausente.
export function currentUsedSupply(
  item: UsedSupply,
  supplies: readonly Supply[],
): UsedSupply {
  const current = supplies.find((supply) => supply.id === item.supplyId);
  if (current) return snapshotUsedSupply(current, item.quantity || "0");
  return {
    ...item,
    quantity: item.quantity || "0",
    cost: calculateSupplyCost(
      item.acquiredQuantity,
      item.acquiredCost,
      item.quantity || "0",
    ),
  };
}

export function LaunchCostsEditor({
  labor,
  used,
  supplies,
  confirmedUnits,
  disabled,
  onLaborChange,
  onUsedChange,
  onConfirmUnit,
}: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const selectable = [
    ...used,
    ...supplies
      .filter(
        (supply) =>
          !supply.exhausted &&
          !used.some((item) => item.supplyId === supply.id),
      )
      .map((supply) => snapshotUsedSupply(supply, "0")),
  ];
  let total: string | undefined;
  try {
    total = calculateLaunchCosts(
      labor,
      used.map((item) => currentUsedSupply(item, supplies)),
    ).total;
  } catch {
    // O total fica indisponível enquanto uma quantidade está incompleta.
  }

  return (
    <View style={styles.costs}>
      <Text variant="titleMedium" accessibilityRole="header">
        Custos da atividade
      </Text>
      <FormField
        id="edit-launch-labor"
        label="Mão de obra (R$)"
        value={labor}
        keyboardType="decimal-pad"
        editable={!disabled}
        onBlur={() => onLaborChange(completeMoneyDecimal(labor))}
        onChangeText={(value) => {
          if (isSupplyDecimalEditingValue(value)) onLaborChange(value);
        }}
      />
      <FieldTrigger
        label="Insumos utilizados"
        placeholder="Selecionar insumos"
        value={
          used.length
            ? `${used.length} ${used.length === 1 ? "insumo selecionado" : "insumos selecionados"}`
            : undefined
        }
        icon="chevron-down"
        expanded={open}
        disabled={disabled || !selectable.length}
        onPress={() => {
          Keyboard.dismiss();
          setDraft(used.map((item) => item.supplyId));
          setOpen(true);
        }}
      />
      {!selectable.length && <Text>Nenhum insumo disponível.</Text>}
      {open && (
        <FieldModal onClose={() => setOpen(false)}>
          <Text variant="titleLarge" accessibilityRole="header">
            Selecionar insumos
          </Text>
          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalOptions}
          >
            {selectable.map((item) => {
              const supply = supplies.find(
                (entry) => entry.id === item.supplyId,
              );
              const selected = draft.includes(item.supplyId);
              const label = supply
                ? `${supply.name} — ${supply.quantity.replace(".", ",")} ${supply.unit} — ${formatCost(supply.totalCost)} — ${supply.purchaseDate ? `Compra: ${formatDate(supply.purchaseDate)}` : "Data de compra não informada"}${supply.exhausted ? " — Esgotado" : ""}`
                : `${item.name} — Cadastro não encontrado`;
              return (
                <TouchableRipple
                  key={item.supplyId}
                  accessibilityRole="checkbox"
                  accessibilityLabel={label}
                  accessibilityState={{ checked: selected }}
                  onPress={() =>
                    setDraft((ids) =>
                      selected
                        ? ids.filter((id) => id !== item.supplyId)
                        : [...ids, item.supplyId],
                    )
                  }
                  style={[styles.option, selected && styles.optionSelected]}
                >
                  <View style={styles.optionContent}>
                    <Text style={styles.optionLabel}>{label}</Text>
                    <MaterialDesignIcons
                      name={
                        selected ? "checkbox-marked" : "checkbox-blank-outline"
                      }
                      size={24}
                      color={tokens.color.primary}
                      accessible={false}
                    />
                  </View>
                </TouchableRipple>
              );
            })}
          </ScrollView>
          <View style={styles.modalActions}>
            <View style={styles.modalAction}>
              <FormButton
                label="Cancelar"
                variant="secondary"
                onPress={() => setOpen(false)}
              />
            </View>
            <View style={styles.modalAction}>
              <FormButton
                label="Confirmar"
                onPress={() => {
                  onUsedChange(
                    selectable.filter((item) => draft.includes(item.supplyId)),
                  );
                  setOpen(false);
                }}
              />
            </View>
          </View>
        </FieldModal>
      )}
      {used.map((item) => {
        const supply = supplies.find((entry) => entry.id === item.supplyId);
        const changedUnit = supply && supply.unit !== item.unit;
        const unit = supply?.unit ?? item.unit;
        const confirmed =
          !changedUnit || confirmedUnits[item.supplyId] === unit;
        return (
          <View key={item.supplyId} style={styles.supply}>
            <Text variant="titleMedium">{supply?.name ?? item.name}</Text>
            <Text style={styles.secondary}>
              {supply
                ? `Aquisição: ${supply.quantity.replace(".", ",")} ${unit} · ${formatCost(supply.totalCost)} · ${supply.purchaseDate ? `Compra: ${formatDate(supply.purchaseDate)}` : "Data de compra não informada"}${supply.exhausted ? " · Esgotado" : ""}`
                : "Cadastro não encontrado. Serão usados os dados do lançamento."}
            </Text>
            <FormField
              id={`edit-used-${item.supplyId}`}
              label={`Quantidade utilizada (${unit})`}
              value={item.quantity}
              keyboardType="decimal-pad"
              editable={!disabled}
              onChangeText={(value) => {
                if (isSupplyDecimalEditingValue(value))
                  onUsedChange(
                    used.map((entry) =>
                      entry.supplyId === item.supplyId
                        ? { ...entry, quantity: value }
                        : entry,
                    ),
                  );
              }}
            />
            {changedUnit && !confirmed && (
              <>
                <Text accessibilityRole="alert">
                  A unidade mudou de {item.unit} para {unit}. Revise e confirme
                  a quantidade.
                </Text>
                <FormButton
                  label={`Confirmar quantidade em ${unit}`}
                  variant="secondary"
                  disabled={disabled}
                  onPress={() => onConfirmUnit(item.supplyId, unit)}
                />
              </>
            )}
            {changedUnit && confirmed && (
              <Text>Quantidade confirmada em {unit}.</Text>
            )}
          </View>
        );
      })}
      <View style={styles.total}>
        <Text variant="labelLarge">Custo total da atividade</Text>
        <Text variant="titleLarge">
          {total === undefined ? "—" : formatCost(total)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  costs: {
    gap: tokens.space.md,
    backgroundColor: tokens.color.surface,
    borderWidth: 1,
    borderColor: tokens.color.controlBorder,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
  },
  secondary: { color: tokens.color.textSecondary },
  modalScroll: { flexShrink: 1, flexGrow: 0 },
  modalOptions: { gap: tokens.space.sm },
  option: {
    borderWidth: 1,
    borderColor: tokens.color.border,
    borderRadius: tokens.radius.input,
  },
  optionSelected: {
    borderColor: tokens.color.controlBorder,
    backgroundColor: tokens.color.surfaceMuted,
  },
  optionContent: {
    minHeight: tokens.size.touch,
    padding: tokens.space.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
  },
  optionLabel: { flex: 1 },
  modalActions: { flexDirection: "row", gap: tokens.space.sm },
  modalAction: { flex: 1, minWidth: 0 },
  supply: {
    gap: tokens.space.sm,
    padding: tokens.space.md,
    borderWidth: 1,
    borderColor: tokens.color.controlBorder,
    borderRadius: tokens.radius.card,
  },
  total: {
    gap: tokens.space.xs,
    padding: tokens.space.md,
    backgroundColor: tokens.color.surfaceMuted,
    borderRadius: tokens.radius.input,
  },
});
