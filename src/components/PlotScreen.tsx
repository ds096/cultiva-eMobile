import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { ActivityIndicator, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { tokens } from "../theme/theme";
import { FormButton } from "./FormControls";

export function PlotScreen({
  status,
  label,
  missingMessage = "Este talhão não está mais disponível.",
  onRetry,
  children,
}: {
  status: "loading" | "ready" | "missing" | "error";
  label: string;
  missingMessage?: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  // O cabeçalho nativo já consome o inset superior.
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      {status === "ready" ? (
        children
      ) : (
        <View style={styles.state}>
          {status === "loading" ? (
            <ActivityIndicator accessibilityLabel={`Carregando ${label}`} />
          ) : (
            <Text accessibilityRole="alert">
              {status === "missing"
                ? missingMessage
                : `Não foi possível carregar ${label}.`}
            </Text>
          )}
          {status === "error" && (
            <FormButton label="Tentar novamente" onPress={onRetry} />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.color.background },
  state: { padding: tokens.space.md, gap: tokens.space.md },
});
