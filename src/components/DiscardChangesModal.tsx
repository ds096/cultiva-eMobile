import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { CardActions, FormButton } from "./FormControls";
import { tokens } from "../theme/theme";

type Props = {
  visible: boolean;
  title?: string;
  continueLabel?: string;
  confirmLabel?: string;
  message?: string;
  onContinue: () => void;
  onDiscard: () => void;
};

// A mesma confirmação protege os rascunhos e mantém as ações acessíveis em telas pequenas.
export function DiscardChangesModal({
  visible,
  title = "Descartar alterações?",
  continueLabel = "Continuar editando",
  confirmLabel = "Descartar",
  message = "Existem informações não salvas. Deseja descartá-las?",
  onContinue,
  onDiscard,
}: Props) {
  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      onRequestClose={onContinue}
    >
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        style={styles.backdrop}
      >
        <View style={styles.card} accessibilityViewIsModal>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <Text variant="titleLarge" accessibilityRole="header">
              {title}
            </Text>
            {message && <Text variant="bodyLarge">{message}</Text>}
            <CardActions>
              <FormButton
                label={confirmLabel}
                variant="remove"
                onPress={onDiscard}
              />
              <FormButton label={continueLabel} onPress={onContinue} />
            </CardActions>
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: tokens.space.md,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  card: {
    width: "100%",
    maxWidth: tokens.size.formWidth,
    maxHeight: "85%",
    alignSelf: "center",
    backgroundColor: tokens.color.surface,
    borderRadius: tokens.radius.card,
  },
  content: { padding: tokens.space.md, gap: tokens.space.md },
});
