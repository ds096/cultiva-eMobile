import { useCallback, useRef, useState } from "react";
import { FlatList, Modal, ScrollView, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button, Text } from "react-native-paper";
import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useProfile } from "../../context/ProfileContext";
import type { Supply } from "../../domain/supply";
import { supplyRepository } from "../../repositories/supplyRepository";
import { theme, tokens } from "../../theme/theme";
import { FormButton } from "../../components/FormControls";
import { SupplyCard } from "../../components/SupplyCard";

export default function SuppliesScreen() {
  const { email } = useProfile();
  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [selectedSupply, setSelectedSupply] = useState<Supply | null>(null);
  const [confirmationError, setConfirmationError] = useState("");
  const saving = useRef(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const loadSupplies = useCallback(() => {
    if (!email) {
      setSupplies([]);
      setStatus("ready");
      return;
    }
    setStatus("loading");
    try {
      setSupplies(supplyRepository.list(email));
      setStatus("ready");
    } catch {
      setSupplies([]);
      setStatus("error");
    }
  }, [email]);
  // Atualiza a lista após retornar do cadastro ou trocar de perfil.
  useFocusEffect(loadSupplies);

  // Só altera o card depois que o repositório confirma a gravação local.
  function closeConfirmation() {
    if (saving.current) return;
    setSelectedSupply(null);
    setConfirmationError("");
  }
  function confirmStatus() {
    if (saving.current || !selectedSupply || !email) return;
    saving.current = true;
    try {
      const updated = selectedSupply.exhausted
        ? supplyRepository.markAvailable(email, selectedSupply.id)
        : supplyRepository.markExhausted(email, selectedSupply.id);
      setSupplies((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );
      setSelectedSupply(null);
      setConfirmationError("");
    } catch {
      setConfirmationError(
        "Não foi possível atualizar a situação. Tente novamente.",
      );
    } finally {
      saving.current = false;
    }
  }

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <FlatList
        data={status === "ready" ? supplies : []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Button
            mode="contained"
            icon={({ size, color }) => <MaterialDesignIcons name="plus" size={size} color={color} />}
            onPress={() => router.push("/createSupply")}
            style={styles.createButton}
            contentStyle={styles.buttonContent}
          >
            Cadastrar Insumo
          </Button>
        }
        renderItem={({ item }) => (
          <SupplyCard
            supply={item}
            onPressEdit={(supply) => router.push({ pathname: "/createSupply", params: { id: supply.id } })}
            onPressStatus={(supply) => {
              setConfirmationError("");
              setSelectedSupply(supply);
            }}
          />
        )}
        ListEmptyComponent={
          status === "loading" ? (
            <Text variant="bodyLarge" accessibilityLiveRegion="polite">
              Carregando insumos...
            </Text>
          ) : status === "error" ? (
            <View style={styles.status}>
              <Text variant="bodyLarge" accessibilityRole="alert">
                Não foi possível carregar os insumos.
              </Text>
              <Button
                onPress={loadSupplies}
                contentStyle={styles.buttonContent}
              >
                Tentar novamente
              </Button>
            </View>
          ) : (
            <Text variant="bodyLarge">Você ainda não cadastrou insumos.</Text>
          )
        }
      />
      <Modal
        transparent
        visible={selectedSupply !== null}
        animationType="fade"
        onRequestClose={closeConfirmation}
      >
        <SafeAreaView
          edges={["top", "bottom", "left", "right"]}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard} accessibilityViewIsModal>
            <ScrollView
              contentContainerStyle={styles.modalContent}
              keyboardShouldPersistTaps="handled"
            >
              <Text variant="titleLarge" accessibilityRole="header">
                Marcar como{" "}
                {selectedSupply?.exhausted ? "disponível" : "esgotado"}?
              </Text>

              {confirmationError ? (
                <Text
                  variant="bodyMedium"
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  style={styles.error}
                >
                  {confirmationError}
                </Text>
              ) : null}
              <FormButton label={"Sim"} onPress={confirmStatus} />
              <FormButton
                label="Cancelar"
                variant="secondary"
                onPress={closeConfirmation}
              />
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  list: { padding: tokens.space.md, gap: tokens.space.md },
  createButton: { borderRadius: tokens.radius.card },
  buttonContent: { minHeight: tokens.size.button },
  status: { gap: tokens.space.sm },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    padding: tokens.space.md,
  },
  modalCard: {
    maxHeight: "85%",
    width: "100%",
    maxWidth: tokens.size.formWidth,
    alignSelf: "center",
    backgroundColor: tokens.color.surface,
    borderRadius: tokens.radius.card,
  },
  modalContent: { padding: tokens.space.md, gap: tokens.space.md },
  error: { color: tokens.color.error },
});
